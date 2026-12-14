/*
 * world/route.js
 * --------------
 * The route in the 3D world:
 *   RoutePath   the route line in world metres, with lane information
 *   buildRouteMesh  the route's own road surface (shown before the map has
 *               loaded), the glowing stripe in your lane and the chequered
 *               finish line
 *
 * Lanes: for every route segment we look up the real road (by OSM node ids
 * from OSRM, or by geometry when those are missing) and drive in its
 * rightmost lane: half the road width minus half a lane, right of the
 * centre line. A narrow two-way road with one shared lane gives 0: the middle.
 */

import { NAV, WORLD } from '../config.js';
import { FloatList, MAT, polylineNormals, ribbon } from './mesh.js';

const DEFAULT_WIDTH = WORLD.defaultLaneWidth * 2;

// Width of the route stripe in your lane (metres).
const STRIPE_WIDTH = 0.5;

export class RoutePath {
  /**
   * @param prepared  prepared route (routing.js): pts, cum, length, nodes?
   * @param proj      world projection (mesh.js makeProjection)
   */
  constructor(prepared, proj) {
    this.prepared = prepared;
    this.length = prepared.length;
    this.cum = prepared.cum;
    const n = prepared.pts.length;
    this.xs = new Float64Array(n);
    this.ys = new Float64Array(n);
    prepared.pts.forEach((p, i) => {
      const q = proj.fromLatLon(p.lat, p.lon);
      this.xs[i] = q.x;
      this.ys[i] = q.y;
    });
    // Per segment: road width and lane width once known (NaN = unknown).
    this.width = new Float32Array(Math.max(1, n - 1)).fill(NaN);
    this.laneW = new Float32Array(Math.max(1, n - 1)).fill(NaN);
    // Per segment: lanes in the route's direction (0 = unknown).
    this.ours = new Uint8Array(Math.max(1, n - 1));
    this.matched = 0;
    // Node pair -> segment indices, for matching OSM roads.
    this.pairs = new Map();
    const nodes = prepared.nodes;
    if (nodes && nodes.length === n) {
      for (let i = 0; i < n - 1; i++) {
        const k = pairKey(nodes[i], nodes[i + 1]);
        if (!this.pairs.has(k)) this.pairs.set(k, []);
        this.pairs.get(k).push(i);
      }
    }
    this.changed = true;
  }

  /** Segment index at a distance along the route. */
  segmentAt(along) {
    const cum = this.cum;
    let lo = 0;
    let hi = cum.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (cum[mid] <= along) lo = mid;
      else hi = mid;
    }
    return lo;
  }

  pointAt(along) {
    const s = Math.max(0, Math.min(this.length, along));
    const i = this.segmentAt(s);
    const j = Math.min(i + 1, this.xs.length - 1);
    const len = this.cum[j] - this.cum[i];
    const t = len > 0 ? (s - this.cum[i]) / len : 0;
    return { x: this.xs[i] + (this.xs[j] - this.xs[i]) * t, y: this.ys[i] + (this.ys[j] - this.ys[i]) * t };
  }

  /** Direction of travel in degrees (0 = north), averaged over a few metres. */
  headingAt(along) {
    const a = this.pointAt(along - 3);
    const b = this.pointAt(along + 9);
    if (Math.hypot(b.x - a.x, b.y - a.y) < 0.5) {
      const i = this.segmentAt(along);
      const j = Math.min(i + 1, this.xs.length - 1);
      return (Math.atan2(this.xs[j] - this.xs[i], this.ys[j] - this.ys[i]) * 180) / Math.PI;
    }
    return (Math.atan2(b.x - a.x, b.y - a.y) * 180) / Math.PI;
  }

  /**
   * Metres right of the route line to the centre of the car's lane: the
   * rightmost, or before a junction where only some lanes go the route's
   * way, the rightmost of those (routing.js laneAt). Only when the map says
   * how many lanes go this way here, so the car never ends up on the
   * other side of the road.
   */
  laneOffsetAt(along) {
    const i = this.segmentAt(along);
    const base = laneOffset(this.width[i], this.laneW[i]);
    const k = this.prepared.laneAt ? this.prepared.laneAt(along) : 0;
    const ours = this.ours[i];
    if (!k || ours < 2) return base;
    const w = this.width[i];
    const lw = Math.min(this.laneW[i], w);
    return base - Math.min(k, ours - 1) * lw;
  }

  /**
   * Learns road widths from a tile's lane list: [nodeA, nodeB, width,
   * laneWidth, ...] (from mesh.js). Returns true if anything changed.
   */
  matchLanes(lanes) {
    if (!this.pairs.size || !lanes) return false;
    let changed = false;
    const nodes = this.prepared.nodes;
    for (let i = 0; i < lanes.length; i += 6) {
      const segs = this.pairs.get(pairKey(lanes[i], lanes[i + 1]));
      if (!segs) continue;
      for (const s of segs) {
        // The way's lanes in the direction the route drives it.
        const ours = nodes[s] === lanes[i] ? lanes[i + 4] : lanes[i + 5];
        if (this.width[s] !== lanes[i + 2] || this.ours[s] !== ours) {
          if (Number.isNaN(this.width[s])) this.matched++;
          this.width[s] = lanes[i + 2];
          this.laneW[s] = lanes[i + 3];
          this.ours[s] = ours;
          changed = true;
        }
      }
    }
    if (changed) this.changed = true;
    return changed;
  }

  /**
   * Fallback for routes without node ids: match segments to road centre
   * lines [x0, y0, x1, y1, width, laneWidth, ...] in world metres by
   * position and direction.
   */
  matchCentrelines(lines) {
    if (this.pairs.size || !lines) return false;
    let changed = false;
    const n = this.xs.length - 1;
    for (let s = 0; s < n; s++) {
      if (!Number.isNaN(this.width[s])) continue;
      const mx = (this.xs[s] + this.xs[s + 1]) / 2;
      const my = (this.ys[s] + this.ys[s + 1]) / 2;
      const dx = this.xs[s + 1] - this.xs[s];
      const dy = this.ys[s + 1] - this.ys[s];
      const dl = Math.hypot(dx, dy);
      if (dl < 0.5) continue;
      for (let k = 0; k < lines.length; k += 6) {
        const ax = lines[k];
        const ay = lines[k + 1];
        const bx = lines[k + 2];
        const by = lines[k + 3];
        const lx = bx - ax;
        const ly = by - ay;
        const ll = Math.hypot(lx, ly);
        if (ll < 0.5) continue;
        if (Math.abs((dx * lx + dy * ly) / (dl * ll)) < 0.95) continue; // not parallel
        const t = Math.max(0, Math.min(1, ((mx - ax) * lx + (my - ay) * ly) / (ll * ll)));
        if (Math.hypot(ax + lx * t - mx, ay + ly * t - my) > 1.5) continue;
        this.width[s] = lines[k + 4];
        this.laneW[s] = lines[k + 5];
        this.matched++;
        changed = true;
        break;
      }
    }
    if (changed) this.changed = true;
    return changed;
  }
}

export function pairKey(a, b) {
  return a < b ? `${a}_${b}` : `${b}_${a}`;
}

/** Centre of the rightmost lane, metres right of the road's centre line. */
export function laneOffset(width, laneW) {
  const w = Number.isNaN(width) ? DEFAULT_WIDTH : width;
  const lw = Number.isNaN(laneW) ? WORLD.defaultLaneWidth : Math.min(laneW, w);
  return Math.max(0, w / 2 - lw / 2);
}

/**
 * Meshes for the route: { key, origin, roads, overlay, markings } where
 * roads is the plain road surface (roads layout, mesh.js), overlay the stripe in your lane (drawn
 * half transparent) and markings the chequered finish line.
 */
export function buildRouteMesh(path, { stripe = true, goal = true } = {}) {
  const n = path.xs.length;
  const ox = path.xs[0];
  const oy = path.ys[0];
  const xs = Array.from(path.xs, (v) => v - ox);
  const ys = Array.from(path.ys, (v) => v - oy);
  const normals = polylineNormals(xs, ys);

  // Road surface, in runs of equal width.
  const roads = new FloatList(8192);
  let start = 0;
  const widthOf = (s) => (Number.isNaN(path.width[s]) ? DEFAULT_WIDTH : path.width[s]);
  for (let s = 1; s <= n - 1; s++) {
    if (s === n - 1 || widthOf(s) !== widthOf(start)) {
      const end = s === n - 1 ? n - 1 : s;
      const rx = xs.slice(start, end + 1);
      const ry = ys.slice(start, end + 1);
      // Distance along the route, for the speed bands.
      const cum = Array.from(path.cum.slice(start, end + 1));
      ribbon(roads, rx, ry, widthOf(start), MAT.road, { cum });
      start = s;
    }
  }

  // Stripe along the centre of your lane: the route's points, plus points
  // where it moves into a turn lane and back, so it does that over the same
  // few metres as the car (routing.js laneAt).
  const overlay = new FloatList(8192);
  if (stripe) {
    const samples = [];
    for (let i = 0; i < n; i++) samples.push({ a: path.cum[i], x: xs[i], y: ys[i], nx: normals.nx[i], ny: normals.ny[i], i });
    for (const t of path.prepared.laneTargets || []) {
      const shift = Math.min(NAV.turnLaneShift, t.to - t.from);
      for (const a of [t.from, t.from + shift / 2, t.from + shift, t.to + NAV.turnLaneBack / 2, t.to + NAV.turnLaneBack]) {
        if (a <= 0 || a >= path.length) continue;
        const p = path.pointAt(a);
        const s = path.segmentAt(a);
        const dx = path.xs[s + 1] - path.xs[s];
        const dy = path.ys[s + 1] - path.ys[s];
        const len = Math.hypot(dx, dy) || 1;
        samples.push({ a, x: p.x - ox, y: p.y - oy, nx: dy / len, ny: -dx / len, i: -1 });
      }
    }
    samples.sort((p, q) => p.a - q.a);
    const sx = [];
    const sy = [];
    for (const p of samples) {
      // At a route point: the average of the segments before and after it.
      const off = p.i >= 0 ? (path.laneOffsetAt(Math.max(0, p.a - 0.01)) + path.laneOffsetAt(Math.min(path.length, p.a + 0.01))) / 2 : path.laneOffsetAt(p.a);
      sx.push(p.x + p.nx * off);
      sy.push(p.y + p.ny * off);
    }
    ribbon(overlay, sx, sy, STRIPE_WIDTH, MAT.route, { caps: false });
  }

  // Chequered finish line across the road at the end.
  const markings = new FloatList(1024);
  if (goal && n >= 2) {
    const ex = xs[n - 1];
    const ey = ys[n - 1];
    const dx = xs[n - 1] - xs[n - 2];
    const dy = ys[n - 1] - ys[n - 2];
    const dl = Math.hypot(dx, dy) || 1;
    const fx = dx / dl;
    const fy = dy / dl;
    const rx = fy;
    const ry = -fx;
    const W = widthOf(n - 2) + 0.6;
    const cols = Math.max(4, Math.round(W));
    const size = W / cols;
    for (let row = 0; row < 2; row++) {
      for (let c = 0; c < cols; c++) {
        const mat = (row + c) % 2 ? MAT.goalDark : MAT.goalLight;
        const a = -W / 2 + c * size;
        const b = a + size;
        const f0 = -row * size - 1;
        const f1 = f0 - size;
        const P = (lat, fwd) => [ex + rx * lat + fx * fwd, ey + ry * lat + fy * fwd];
        const p00 = P(a, f1);
        const p10 = P(b, f1);
        const p11 = P(b, f0);
        const p01 = P(a, f0);
        markings.push3(p00[0], p00[1], mat);
        markings.push3(p10[0], p10[1], mat);
        markings.push3(p11[0], p11[1], mat);
        markings.push3(p00[0], p00[1], mat);
        markings.push3(p11[0], p11[1], mat);
        markings.push3(p01[0], p01[1], mat);
      }
    }
  }

  return {
    key: 'route',
    origin: [ox, oy],
    roads: roads.done(),
    overlay: overlay.done(),
    markings: markings.done(),
  };
}
