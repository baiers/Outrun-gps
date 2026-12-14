/*
 * routing.js
 * ----------
 * Everything about the route:
 *
 *   fetchRoute()       asks the routing server for a car route (OSRM API).
 *   normalizeOsrm()    converts the server answer into our own small format,
 *                      which is what we store in localStorage.
 *   prepareRoute()     precomputes what the app needs while driving:
 *                      distance along the route for every point, where each
 *                      turn is, and the road curves for the 3D view.
 *   RouteTracker       snaps each GPS fix onto the route ("you are 1.2 km
 *                      along the route, 8 m from the line").
 *   ProgressSmoother   turns 1-per-second GPS fixes into smooth 30/60 fps
 *                      movement by predicting between fixes.
 *
 * Swapping routing provider later means writing another fetch + normalise
 * pair that produces the same normalised route format.
 */

import { API, NAV, ROAD } from './config.js';
import { curvesFromBearings } from './road.js';
import { isTurn } from './instructions.js';
import { trace } from './recorder.js';
import {
  approach,
  bearing,
  clamp,
  closestOnSegment,
  createRateLimiter,
  fetchJson,
  haversine,
  makeLocalProjection,
  wrapDeg,
} from './utils.js';

// ===========================================================================
// Fetching
// ===========================================================================

const limiter = createRateLimiter(API.routingMinIntervalMs);

/** Builds the OSRM request URL. heading (deg) helps avoid routes that start with a U-turn. */
export function buildRouteUrl(from, to, heading = null) {
  const coords = `${from.lon.toFixed(6)},${from.lat.toFixed(6)};${to.lon.toFixed(6)},${to.lat.toFixed(6)}`;
  const params = new URLSearchParams({
    overview: 'full',
    geometries: 'geojson',
    steps: 'true',
    alternatives: 'false',
    // OSM node ids along the route: used to look up the real road's width
    // and lanes in the map data (js/world).
    annotations: 'nodes',
  });
  if (Number.isFinite(heading)) params.set('bearings', `${Math.round((heading + 360) % 360)},60;`);
  return `${API.routingBase}/route/v1/driving/${coords}?${params}`;
}

/**
 * Fetches a route. Resolves to a normalised route, or throws an Error whose
 * `kind` is 'offline', 'timeout', 'http', 'parse' or 'noroute'.
 */
export async function fetchRoute(from, to, { heading = null, signal } = {}) {
  await limiter.wait();
  const started = Date.now();
  const where = { from: [from.lat, from.lon], to: [to.lat, to.lon], heading };
  let json;
  try {
    json = await fetchJson(buildRouteUrl(from, to, heading), { timeoutMs: API.timeoutMs, signal });
  } catch (err) {
    trace.add('osrm', { ...where, ms: Date.now() - started, error: String(err && err.message) });
    throw err;
  }
  trace.add('osrm', { ...where, ms: Date.now() - started, json });
  if (json.code !== 'Ok' || !json.routes || !json.routes.length) {
    const e = new Error(json.message || json.code || 'No route');
    e.kind = 'noroute';
    throw e;
  }
  return normalizeOsrm(json);
}

const round6 = (v) => Math.round(v * 1e6) / 1e6;

/**
 * Converts an OSRM response into { distance, duration, geometry, steps }.
 * Multi-leg routes (with via points) are joined into one list of steps.
 */
export function normalizeOsrm(json) {
  const r = json.routes[0];
  const steps = [];
  r.legs.forEach((leg, li) => {
    leg.steps.forEach((s) => {
      const isLastLeg = li === r.legs.length - 1;
      // Drop the "arrive" at a via point; turn the next "depart" into a plain step.
      if (s.maneuver.type === 'arrive' && !isLastLeg) return;
      let type = s.maneuver.type;
      if (type === 'depart' && li > 0) type = 'continue';
      steps.push({
        type,
        modifier: s.maneuver.modifier || null,
        exit: Number.isFinite(s.maneuver.exit) ? s.maneuver.exit : null,
        name: s.name || '',
        ref: s.ref || '',
        destinations: s.destinations || '',
        distance: s.distance,
        duration: s.duration,
        location: [round6(s.maneuver.location[0]), round6(s.maneuver.location[1])],
      });
    });
  });
  const geometry = r.geometry.coordinates.map(([lon, lat]) => [round6(lon), round6(lat)]);
  return {
    version: 1,
    provider: 'osrm',
    distance: r.distance,
    duration: r.duration,
    geometry,
    nodes: routeNodes(r, geometry.length),
    steps,
    lanes: routeLanes(r),
  };
}

/**
 * The junctions where the lanes split up (OSM turn:lanes), in route order:
 * [{ at: [lon, lat], from: [lon, lat] of the junction before, or null,
 * valid: [1/0 per lane, left to right: does it go the route's way] }].
 * Only junctions where some lanes go the route's way and some do not.
 */
function routeLanes(r) {
  const out = [];
  let prev = null;
  for (const leg of r.legs) {
    for (const s of leg.steps) {
      for (const it of s.intersections || []) {
        const lanes = it.lanes;
        if (Array.isArray(lanes) && lanes.length >= 2 && lanes.some((l) => l.valid) && lanes.some((l) => !l.valid)) {
          out.push({
            at: [round6(it.location[0]), round6(it.location[1])],
            from: prev ? [round6(prev[0]), round6(prev[1])] : null,
            valid: lanes.map((l) => (l.valid ? 1 : 0)),
          });
        }
        prev = it.location;
      }
    }
  }
  return out;
}

/**
 * OSM node id for every point of the route line, or null when OSRM did not
 * send them (or they do not line up with the line).
 */
function routeNodes(r, count) {
  const nodes = [];
  for (const leg of r.legs || []) {
    const ids = leg.annotation && leg.annotation.nodes;
    if (!Array.isArray(ids)) return null;
    // Legs share their meeting point; skip it the second time.
    const start = nodes.length && nodes[nodes.length - 1] === ids[0] ? 1 : 0;
    for (let i = start; i < ids.length; i++) nodes.push(ids[i]);
  }
  return nodes.length === count ? nodes : null;
}

// ===========================================================================
// Preparing a route for driving
// ===========================================================================

/**
 * Precomputes everything needed while driving. Returns a "prepared route":
 *   pts        [{lat, lon}]  route line points
 *   cum        Float64Array  distance along the route at each point (m)
 *   segBearing Float64Array  bearing of the line from point i to i+1
 *   length     total length (m)
 *   stepAlong  Float64Array  distance along the route of each step's manoeuvre
 *   stepDurationAfter        seconds of driving after each step starts
 *   curves     Float32Array  3D road curve per 2 m segment
 */
export function prepareRoute(route) {
  const pts = route.geometry.map(([lon, lat]) => ({ lat, lon }));
  if (pts.length < 2) throw new Error('Route has too few points');
  const n = pts.length;
  const cum = new Float64Array(n);
  const segBearing = new Float64Array(n);
  for (let i = 1; i < n; i++) {
    cum[i] = cum[i - 1] + haversine(pts[i - 1], pts[i]);
    segBearing[i - 1] = bearing(pts[i - 1], pts[i]);
  }
  segBearing[n - 1] = segBearing[n - 2];
  // Zero-length segments get the previous bearing so curves stay smooth.
  for (let i = 1; i < n - 1; i++) {
    if (cum[i + 1] - cum[i] < 0.01) segBearing[i] = segBearing[i - 1];
  }
  const length = cum[n - 1];

  // Where along the route each manoeuvre happens.
  const steps = route.steps;
  const stepAlong = new Float64Array(steps.length);
  let from = 0;
  for (let s = 0; s < steps.length; s++) {
    const loc = { lon: steps[s].location[0], lat: steps[s].location[1] };
    let best = from;
    let bestD = Infinity;
    for (let i = from; i < n; i++) {
      const d = haversine(loc, pts[i]);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
      if (d < 0.5) break; // exact match: OSRM manoeuvres sit on route points
    }
    stepAlong[s] = cum[best];
    from = best;
  }
  if (steps.length) {
    stepAlong[0] = 0;
    stepAlong[steps.length - 1] = length;
  }

  // Seconds of driving from the start of each step to the destination.
  const stepDurationAfter = new Float64Array(steps.length + 1);
  for (let s = steps.length - 1; s >= 0; s--) {
    stepDurationAfter[s] = stepDurationAfter[s + 1] + (steps[s].duration || 0);
  }

  // Road curves: sample the bearing every 2 m and let road.js turn that into curves.
  const segM = ROAD.segmentMetres;
  const count = Math.max(1, Math.ceil(length / segM));
  const bearings = new Float64Array(count);
  let k = 0;
  for (let j = 0; j < count; j++) {
    const along = (j + 0.5) * segM;
    while (k < n - 2 && cum[k + 1] < along) k++;
    bearings[j] = segBearing[k];
  }
  const curves = curvesFromBearings(bearings);

  // Turn lanes: how many lanes from the right the car should be in, and
  // where (NAV.turnLaneBefore). The rightmost lane that goes the route's way.
  const nearestAlong = (lonlat, start) => {
    const loc = { lon: lonlat[0], lat: lonlat[1] };
    let best = start;
    let bestD = Infinity;
    for (let i = start; i < n; i++) {
      const d = haversine(loc, pts[i]);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
      if (d < 0.5) break;
    }
    return { i: best, d: bestD };
  };
  const laneTargets = [];
  let laneFrom = 0;
  for (const l of route.lanes || []) {
    const at = nearestAlong(l.at, laneFrom);
    if (at.d > 15) continue;
    const before = l.from ? nearestAlong(l.from, laneFrom) : null;
    const start = Math.max(before && before.i <= at.i && before.d < 15 ? cum[before.i] : 0, cum[at.i] - NAV.turnLaneBefore);
    const k = l.valid.length - 1 - l.valid.lastIndexOf(1);
    if (k > 0 && cum[at.i] > start) laneTargets.push({ from: start, to: cum[at.i], k, lanes: l.valid.length });
    laneFrom = at.i;
  }

  // Turn positions (for demo mode slowing down before turns).
  const turnAlong = [];
  for (let s = 1; s < steps.length; s++) if (isTurn(steps[s])) turnAlong.push(stepAlong[s]);

  const prepared = {
    route,
    pts,
    // OSM node id per point (null for routes saved before v1.1).
    nodes: Array.isArray(route.nodes) && route.nodes.length === n ? route.nodes : null,
    cum,
    segBearing,
    length,
    steps,
    stepAlong,
    stepDurationAfter,
    curves,
    turnAlong,
    /** Lat/lon and bearing at a distance along the route. */
    pointAt(along) {
      const a = clamp(along, 0, length);
      let lo = 0;
      let hi = n - 1;
      while (hi - lo > 1) {
        const mid = (lo + hi) >> 1;
        if (cum[mid] <= a) lo = mid;
        else hi = mid;
      }
      const segLen = cum[hi] - cum[lo];
      const t = segLen > 0 ? (a - cum[lo]) / segLen : 0;
      return {
        lat: pts[lo].lat + (pts[hi].lat - pts[lo].lat) * t,
        lon: pts[lo].lon + (pts[hi].lon - pts[lo].lon) * t,
        bearing: segBearing[lo],
      };
    },
    /** Distance along the route of the next real turn after `along`. */
    nextTurnAlong(along) {
      for (const t of turnAlong) if (t > along) return t;
      return Infinity;
    },
    laneTargets,
    /**
     * Lanes from the right the car should be in at `along` (0 = the
     * rightmost), moving over gradually: NAV.turnLaneShift metres into the
     * turn lane, NAV.turnLaneBack metres after the junction back again.
     */
    laneAt(along) {
      let k = 0;
      for (const t of laneTargets) {
        if (along < t.from || along > t.to + NAV.turnLaneBack) continue;
        const shift = Math.min(NAV.turnLaneShift, t.to - t.from);
        const into = Math.min(1, (along - t.from) / shift);
        const back = along > t.to ? 1 - (along - t.to) / NAV.turnLaneBack : 1;
        k = Math.max(k, t.k * Math.min(into, back));
      }
      return k;
    },
  };
  return prepared;
}

/** Index of the vertex at or before `along` (binary search). */
function vertexAt(cum, along) {
  let lo = 0;
  let hi = cum.length - 1;
  if (along <= 0) return 0;
  if (along >= cum[hi]) return hi - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (cum[mid] <= along) lo = mid;
    else hi = mid;
  }
  return lo;
}

// ===========================================================================
// Where are we on the route?
// ===========================================================================

/**
 * The next manoeuvre after `along`.
 * Returns { index, step, distance } where distance is metres to go.
 */
export function nextManeuver(prep, along) {
  const { steps, stepAlong } = prep;
  for (let s = 1; s < steps.length; s++) {
    if (stepAlong[s] > along + 1) return { index: s, step: steps[s], distance: stepAlong[s] - along };
  }
  const last = steps.length - 1;
  return { index: last, step: steps[last], distance: Math.max(0, prep.length - along) };
}

/** Metres and seconds left to the destination. */
export function remaining(prep, along) {
  const { steps, stepAlong, stepDurationAfter } = prep;
  const metres = Math.max(0, prep.length - along);
  // Find the step we are in.
  let s = 0;
  while (s < steps.length - 1 && stepAlong[s + 1] <= along) s++;
  const stepLen = (s < steps.length - 1 ? stepAlong[s + 1] : prep.length) - stepAlong[s];
  const leftInStep = stepLen > 0 ? clamp((stepAlong[s] + stepLen - along) / stepLen, 0, 1) : 0;
  const seconds = leftInStep * (steps[s].duration || 0) + stepDurationAfter[s + 1];
  return { metres, seconds };
}

/**
 * Snaps GPS fixes onto the route. Looks near the last known position first,
 * so a road that passes close to itself (a loop, a bridge over the route)
 * does not make us jump.
 */
export class RouteTracker {
  constructor(prep) {
    this.prep = prep;
    this.along = 0;
    this.initialized = false;
    this.offDistance = 0;
  }

  /** Searches route segments [i0, i1) and returns the best match. */
  search(fix, i0, i1) {
    const { pts, cum, segBearing } = this.prep;
    const proj = makeLocalProjection(fix);
    const p = { x: 0, y: 0 };
    const useHeading = Number.isFinite(fix.heading) && fix.speed > 3;
    let best = { score: Infinity, dist: Infinity, along: this.along };
    let a = proj.toXY(pts[i0].lat, pts[i0].lon);
    for (let i = i0; i < i1; i++) {
      const b = proj.toXY(pts[i + 1].lat, pts[i + 1].lon);
      const { t, dist } = closestOnSegment(p, a, b);
      let score = dist;
      if (useHeading && Math.abs(wrapDeg(segBearing[i] - fix.heading)) > 100) score += 60;
      if (score < best.score) {
        best = { score, dist, along: cum[i] + (cum[i + 1] - cum[i]) * t };
      }
      a = b;
    }
    return best;
  }

  update(fix) {
    const { cum } = this.prep;
    const last = cum.length - 1;
    let best;
    if (!this.initialized) {
      best = this.search(fix, 0, last);
      this.initialized = true;
    } else {
      const ahead = Math.max(250, (fix.speed || 0) * 12 + 100);
      const i0 = vertexAt(cum, this.along - 60);
      const i1 = Math.min(last, vertexAt(cum, this.along + ahead) + 1);
      best = this.search(fix, i0, Math.max(i0 + 1, i1));
      // Far from where we expected: maybe the GPS was lost for a while.
      if (best.dist > 60) {
        const global = this.search(fix, 0, last);
        if (global.dist < best.dist - 20) best = global;
      }
    }
    this.along = best.along;
    this.offDistance = best.dist;
    return { along: this.along, offDistance: best.dist };
  }
}

/**
 * Smooth movement between GPS fixes. GPS gives a position once a second;
 * the screen needs one 30 to 60 times a second. We predict where the car is
 * now from the last fix and its speed, and ease towards that prediction.
 * While GPS is lost we keep coasting for NAV.coastMs, then slow to a stop.
 */
/**
 * The speed to show so the car on screen closes a gap of `error` metres to
 * where the GPS says we are (positive: the GPS is ahead), driving at
 * `fixSpeed` m/s. Never negative: the car on screen does not reverse.
 */
export function followSpeed(fixSpeed, error) {
  const dead = fixSpeed < 1 ? NAV.followDeadZoneStill : NAV.followDeadZone;
  const gap = Math.sign(error) * Math.max(0, Math.abs(error) - dead);
  return Math.max(0, fixSpeed + gap * NAV.followGain);
}

export class ProgressSmoother {
  constructor() {
    this.position = 0; // metres, what the screen shows
    this.speed = 0; // m/s, what the screen shows
    this.fixAlong = null;
    this.fixSpeed = 0;
    this.fixTime = null; // no fix yet
    this.fresh = true;
    this.lead = 0; // seconds the GPS is late, shown that much further on (NAV.leadMax)
    this.catchUpTo = null; // a corner says the car is really here: get there fast
  }

  /** `along` may be null when we only know the speed (free driving). */
  onFix(along, speed, time) {
    if (this.fixAlong == null && along != null) this.position = along;
    if (this.fresh) {
      this.speed = speed; // already driving when the route starts: no ramp-up
      this.fresh = false;
    }
    this.fixAlong = along;
    this.fixSpeed = speed;
    this.fixTime = time;
  }

  /** Stop following a route but keep rolling (navigation ended or off route). */
  detach() {
    this.fixAlong = null;
  }

  /** Jumps straight to a position (new route, resume). */
  reset(along = 0) {
    this.position = along;
    this.fixAlong = null;
    this.speed = 0;
    this.fresh = true;
    this.catchUpTo = null;
  }

  /** Where the GPS says the car is now, `extra` seconds of lead added. */
  predicted(now, extra = this.lead) {
    if (this.fixAlong == null) return null;
    const age = this.fixTime == null ? 0 : Math.max(0, (now - this.fixTime) / 1000);
    return this.fixAlong + this.fixSpeed * Math.min(age + extra, NAV.coastMs / 1000);
  }

  /**
   * The car is really at `along` at least (a corner, cornersync.js): the
   * shown position catches up quickly, never back.
   */
  atLeast(along) {
    if (along > this.position + 0.5) this.catchUpTo = Math.max(this.catchUpTo ?? -Infinity, along);
  }

  /**
   * The car was really at `along` just now: learn how many seconds late the
   * GPS is (a share of the measurement, NAV.leadLearn). Only at a steady
   * speed, and a measurement no GPS could explain (more than leadMax late,
   * or early) is left out. Returns the lead.
   */
  learnLead(along, now) {
    const plain = this.predicted(now, 0);
    if (plain == null || !(this.fixSpeed >= NAV.leadLearnSpeed)) return this.lead;
    const late = (along - plain) / this.fixSpeed;
    if (late < -0.5 || late > NAV.leadMax + 0.5) return this.lead;
    const lead = this.lead + (late - this.lead) * NAV.leadLearn;
    this.lead = Math.max(0, Math.min(NAV.leadMax, lead));
    return this.lead;
  }

  step(dt, now) {
    const age = this.fixTime == null ? 0 : Math.max(0, (now - this.fixTime) / 1000);
    const coast = NAV.coastMs / 1000;
    let fixSpeed = this.fixTime == null ? 0 : this.fixSpeed;
    if (age > coast) fixSpeed *= Math.max(0, 1 - (age - coast) / 5);

    let wanted = fixSpeed;
    if (this.fixAlong != null) {
      const predicted = this.predicted(now);
      const error = predicted - this.position;
      if (Math.abs(error) > NAV.followJump) {
        // Reroute or GPS catching up: no point in racing there.
        this.position = predicted;
        this.speed = fixSpeed;
        return this.position;
      }
      wanted = followSpeed(fixSpeed, error);
    }
    this.speed = approach(this.speed, wanted, NAV.followSpeedLag, dt);
    this.position += this.speed * dt;
    if (this.catchUpTo != null) {
      const gap = this.catchUpTo - this.position;
      if (gap > 0.3) this.position += gap * (1 - Math.exp(-NAV.syncRate * dt));
      else this.catchUpTo = null;
    }
    return this.position;
  }
}
