/*
 * world/world.js
 * --------------
 * Keeps the right map tiles on the GPU while you drive.
 *
 * Every ~0.7 s it works out which tiles are needed: along the route from a
 * little behind the car to WORLD.aheadMetres ahead, or a circle around the
 * car without a route. Missing tiles are asked from the worker (nearest
 * first); tiles that fell behind are dropped from the GPU.
 *
 * While navigating it also has the worker download the map for the next
 * WORLD.prefetchMetres of the route to the phone in the background
 * (prefetch), so it is there even without coverage further on.
 *
 * It also owns the route in world coordinates (route.js), learns the real
 * road widths along the route from the tiles that arrive (so the car can
 * drive in the right lane), and keeps a small index of roads for snapping
 * the car to a road when there is no route.
 */

import { WORLD } from '../config.js';
import { haversine, log } from '../utils.js';
import { trace } from '../recorder.js';
import { makeProjection } from './mesh.js';
import { RoadIndex } from './pose.js';
import { RoutePath, buildRouteMesh } from './route.js';
import { distanceToTile, parseKey, tileOf, tileKey, tilesAlongRoute, tilesAround } from './tiles.js';

export class WorldManager {
  /** @param gl  a WorldGL renderer */
  constructor(gl) {
    this.gl = gl;
    this.proj = null;
    this.origin = null;
    this.loaded = new Map(); // key -> { lanes, centrelines }
    this.want = [];
    this.keep = new Set();
    this.path = null;
    this.prepared = null;
    this.routeBuiltAt = 0;
    this.roads = new RoadIndex();
    this.state = 'ok'; // worker status: ok | loading | error | offline
    this.waiting = 0;
    this.lastUpdate = 0;
    // Background download of the route ahead (see setPrefetch).
    this.prefetchOn = false;
    this.prefetchRoute = null;
    this.prefetchFrom = 0;
    this.prefetchLeft = 0;
    this.prefetchTotal = 0;
    this.worker = null;
    try {
      this.worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
      this.worker.onmessage = (e) => this.onMessage(e.data);
      this.worker.onerror = (e) => log.warn('World worker error', e.message || e);
    } catch (err) {
      log.warn('No world worker', err);
    }
    gl.onRestored = () => this.reload();
  }

  /**
   * Sets the centre of the world frame. Ignored when close to the current
   * one; a big jump (over 40 km) starts a fresh world.
   */
  setOrigin(lat, lon) {
    if (this.origin && haversine(this.origin, { lat, lon }) < 40000) return false;
    this.origin = { lat, lon };
    this.proj = makeProjection(lat, lon);
    this.post({ type: 'origin', lat, lon });
    this.reload();
    if (this.prepared) this.setRoute(this.prepared);
    return true;
  }

  /** Loads the bundled demo world into the worker. */
  seed(url) {
    this.post({ type: 'seed', url });
  }

  clearCache() {
    this.post({ type: 'clear' });
  }

  /** Drops everything on the GPU and asks for it again (context restored, new origin). */
  reload() {
    this.gl.clearTiles();
    this.loaded.clear();
    this.roads.clear();
    this.post({ type: 'reset' });
    this.lastUpdate = 0;
    if (this.path) {
      this.path = new RoutePath(this.prepared, this.proj);
      this.buildRoute();
    }
  }

  /** The route to drive (a prepared route from routing.js), or null. */
  setRoute(prepared) {
    this.prepared = prepared || null;
    if (!prepared || !this.proj) {
      this.path = null;
      this.gl.setRoute(null);
      return;
    }
    this.path = new RoutePath(prepared, this.proj);
    for (const t of this.loaded.values()) {
      if (!this.path.matchLanes(t.lanes)) this.path.matchCentrelines(t.centrelines);
    }
    this.buildRoute();
    this.lastUpdate = 0;
  }

  /**
   * Turns the background download of the route ahead on (while navigating)
   * or off. The worker keeps what it has stored; off only stops the queue.
   */
  setPrefetch(on) {
    this.prefetchOn = !!on;
    this.prefetchRoute = null;
    if (!on) this.post({ type: 'prefetch', keys: [] });
  }

  /** Queues the tiles along the next WORLD.prefetchMetres of the route. */
  updatePrefetch(along) {
    const moved = along - this.prefetchFrom;
    if (this.prefetchRoute === this.prepared && moved >= 0 && moved < WORLD.prefetchStepMetres) return;
    this.prefetchRoute = this.prepared;
    this.prefetchFrom = along;
    const keys = tilesAlongRoute(this.prepared, along, along + WORLD.prefetchMetres)
      .slice(0, WORLD.prefetchMaxTiles)
      .map((t) => t.key);
    this.post({ type: 'prefetch', keys });
  }

  buildRoute() {
    if (!this.path) return;
    this.gl.setRoute(buildRouteMesh(this.path));
    this.path.changed = false;
    this.routeBuiltAt = performance.now();
  }

  /**
   * Call every frame. `focus` = { lat, lon, along } where along is the
   * distance driven on the route (or null).
   */
  update(now, focus, online) {
    if (!this.proj || !focus) return;
    if (this.path && this.path.changed && now - this.routeBuiltAt > 1500) this.buildRoute();
    if (now - this.lastUpdate < 700) return;
    this.lastUpdate = now;

    let needed;
    let keep;
    if (this.prepared && Number.isFinite(focus.along)) {
      const a = focus.along;
      if (this.prefetchOn) this.updatePrefetch(a);
      keep = tilesAlongRoute(this.prepared, a - WORLD.behindMetres - 300, a + WORLD.aheadMetres + 800);
      // Download order: the tile under the car first, then the ones ahead;
      // tiles behind count three times their distance.
      const rank = new Map();
      const put = (t, r) => {
        if (!rank.has(t.key) || r < rank.get(t.key).r) rank.set(t.key, { t, r });
      };
      for (const t of tilesAlongRoute(this.prepared, a - WORLD.behindMetres, a + WORLD.aheadMetres)) {
        put(t, t.along >= a ? t.along - a : (a - t.along) * 3);
      }
      // Also the tiles right around the car (in case it left the route).
      for (const t of tilesAround(focus.lat, focus.lon, 200)) {
        put(t, distanceToTile(focus.lat, focus.lon, t.ty, t.tx) * 2);
        keep.push(t);
      }
      needed = [...rank.values()].sort((x, y) => x.r - y.r).map((x) => x.t);
    } else {
      needed = tilesAround(focus.lat, focus.lon, WORLD.freeRadiusMetres)
        .map((t) => ({ ...t, d: distanceToTile(focus.lat, focus.lon, t.ty, t.tx) }))
        .sort((a, b) => a.d - b.d);
      keep = tilesAround(focus.lat, focus.lon, WORLD.freeRadiusMetres + 400);
    }
    // Budget: never more than maxTiles on the GPU.
    needed = needed.slice(0, WORLD.maxTiles);
    this.keep = new Set([...keep.map((t) => t.key), ...needed.map((t) => t.key)]);

    for (const key of [...this.loaded.keys()]) {
      if (!this.keep.has(key)) this.drop(key);
    }
    if (this.loaded.size > WORLD.maxTiles) {
      // Too many: drop the farthest.
      const far = [...this.loaded.keys()]
        .map((key) => ({ key, d: distanceToTile(focus.lat, focus.lon, parseKey(key).ty, parseKey(key).tx) }))
        .sort((a, b) => b.d - a.d);
      for (let i = 0; i < this.loaded.size - WORLD.maxTiles; i++) this.drop(far[i].key);
    }

    const want = needed.filter((t) => !this.loaded.has(t.key)).map((t) => t.key);
    const sig = want.join(',') + online;
    if (sig !== this.wantSig) {
      this.wantSig = sig;
      this.post({ type: 'want', keys: want, online });
    }
    this.want = want;
  }

  drop(key) {
    this.gl.removeTile(key);
    this.loaded.delete(key);
    this.roads.remove(key);
  }

  onMessage(m) {
    if (m.type === 'tile') {
      const mesh = m.mesh;
      if (!this.keep.has(mesh.key)) return; // no longer needed
      this.gl.addTile(mesh);
      this.loaded.set(mesh.key, { lanes: mesh.lanes, centrelines: mesh.centrelines });
      this.roads.add(mesh.key, mesh.centrelines);
      trace.add('tile', mesh.key);
      if (this.path && !this.path.matchLanes(mesh.lanes)) this.path.matchCentrelines(mesh.centrelines);
      // The tile is here: make sure it is not asked for again.
      this.wantSig = '';
    } else if (m.type === 'status') {
      if (m.state !== this.state || m.waiting !== this.waiting) trace.add('wstat', m.state, m.waiting);
      this.state = m.state;
      this.waiting = m.waiting;
    } else if (m.type === 'prefetch') {
      this.prefetchLeft = m.left;
      this.prefetchTotal = m.total;
    } else if (m.type === 'net') {
      trace.add('net', m.ms, m.ahead ? 1 : 0, m.error || '', m.server ?? 0, m.tiles ?? 0, m.detail || '');
      // The last download for the map around the car (not the prefetch).
      if (!m.ahead || m.error) this.net = { ms: m.ms, error: m.error, ahead: m.ahead };
    }
  }

  /** True when the tile under this point is on the GPU. */
  hasTileAt(lat, lon) {
    const t = tileOf(lat, lon);
    return this.loaded.has(tileKey(t.ty, t.tx));
  }

  post(msg) {
    if (this.worker) this.worker.postMessage(msg);
  }
}
