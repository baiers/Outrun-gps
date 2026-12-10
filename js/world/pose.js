/*
 * world/pose.js
 * -------------
 * Where the car is in the 3D world and where the chase camera sits.
 *
 * On a route the car is placed on the route line at the distance driven
 * (routing.js predicts that between GPS fixes) and moved sideways into the
 * rightmost lane. Its heading is the direction of the route a few metres
 * around the car, eased over a fraction of a second, so a 90 degree corner
 * becomes a smooth turn and the camera swings round after the car.
 *
 * Without a route the car follows the GPS position and heading, and snaps
 * into the right lane of the nearest road that runs the same way.
 */

import { CAMERA, CAR_MOTION, NAV } from '../config.js';
import { approach, wrapDeg } from '../utils.js';
import { laneOffset } from './route.js';

export class CarPose {
  constructor() {
    this.reset();
  }

  reset() {
    this.x = 0;
    this.y = 0;
    this.heading = 0; // degrees, 0 = north, 90 = east
    this.offset = 0; // metres right of the road centre line
    this.ready = false;
    // Where the car is along its road and how fast it moves there, so
    // free driving carries on smoothly from wherever the car is.
    this.cx = null;
    this.cy = null;
    this.v = 0;
    this.lastAlong = null;
    // On a route: the corner coming up (see cornerForce), else null.
    this.cornerAhead = null;
    // Free driving: the points the (snapped) GPS position has passed
    // through, ahead of the car. The car drives along them.
    this.trail = [];
    this.rawX = null;
    this.rawY = null;
  }

  /** Puts the car on the route. */
  onRoute(path, along, dt) {
    const target = path.headingAt(along);
    const offset = path.laneOffsetAt(along);
    if (!this.ready) {
      this.heading = target;
      this.offset = offset;
      this.ready = true;
    } else {
      this.heading = easeAngle(this.heading, target, dt);
      // Lane changes take a second or two.
      this.offset = approach(this.offset, offset, 1.6, dt);
    }
    const p = path.pointAt(along);
    const r = rightOf(this.heading);
    this.x = p.x + r.x * this.offset;
    this.y = p.y + r.y * this.offset;
    this.v = this.lastAlong != null && dt > 0 ? Math.max(0, (along - this.lastAlong) / dt) : this.v;
    this.lastAlong = along;
    this.cx = p.x;
    this.cy = p.y;
    this.trail = [];
    // The route says where the road turns: CarMotion leans into a corner
    // a moment before the car gets there, so it drifts round it.
    this.cornerAhead = cornerForce(path, along, this.v);
  }

  /**
   * Free driving. `x, y` the predicted GPS position (world metres), heading
   * in degrees or null when unknown, `roads` an optional RoadIndex to snap
   * to, `speed` the GPS speed in m/s.
   *
   * The car drives along the trail the GPS position leaves on the road
   * (snapped to the map, so it follows the road round corners), at a
   * smoothed speed. The trail only ever grows forwards, so GPS noise that
   * puts a fix a few metres back does not make the car reverse or jerk,
   * and a standing car does not creep. Only a really big jump is jumped.
   */
  free(x, y, heading, dt, roads = null, speed = 0) {
    let hx = x;
    let hy = y;
    let target = Number.isFinite(heading) ? heading : this.heading;
    let offset = 0;
    const snap = roads ? roads.nearest(x, y, target) : null;
    if (snap) {
      hx = snap.x;
      hy = snap.y;
      target = snap.heading;
      offset = laneOffset(snap.width, snap.laneW);
    } else {
      // Raw GPS (no map here): smooth it before it becomes the trail.
      this.rawX = this.rawX == null ? hx : approach(this.rawX, hx, FREE_RAW_RATE, dt);
      this.rawY = this.rawY == null ? hy : approach(this.rawY, hy, FREE_RAW_RATE, dt);
      hx = this.rawX;
      hy = this.rawY;
    }
    if (snap) {
      this.rawX = null;
      this.rawY = null;
    }
    this.lastAlong = null;
    this.cornerAhead = null; // no route: no idea where the road goes

    const jump = this.cx == null || Math.hypot(hx - this.cx, hy - this.cy) > NAV.followJump;
    if (!this.ready || jump) {
      if (!this.ready) {
        this.heading = target;
        this.offset = offset;
      }
      this.cx = hx;
      this.cy = hy;
      this.v = speed;
      this.trail = [];
      this.ready = true;
    } else {
      // The trail grows when the GPS position has moved on along its road;
      // not while the GPS says we stand still (noise would creep us on).
      // Only along the road: a point off to the side (the GPS now snaps to
      // the road next to the one we were put on) is not driven to across;
      // the car eases over sideways instead, below.
      const tail = this.trail.length ? this.trail[this.trail.length - 1] : { x: this.cx, y: this.cy };
      const f = forwardOf(target);
      const tx = hx - tail.x;
      const ty = hy - tail.y;
      const moved = tx * f.x + ty * f.y;
      const alongRoad = moved > Math.hypot(tx, ty) * FREE_TRAIL_MAX_COS;
      if (moved > FREE_TRAIL_STEP && alongRoad && speed >= 1) this.extendTrail(hx, hy);

      // Speed: keep a short, steady distance behind the head of the trail.
      // With no trail ahead (GPS noise put the last fix behind the car) the
      // gap is how far the GPS position is ahead along its road: negative,
      // so the car eases off instead of stopping dead.
      let remaining = 0;
      let px = this.cx;
      let py = this.cy;
      for (const p of this.trail) {
        remaining += Math.hypot(p.x - px, p.y - py);
        px = p.x;
        py = p.y;
      }
      if (!this.trail.length) remaining = (hx - this.cx) * f.x + (hy - this.cy) * f.y;
      // The gap grows with speed: between fixes the GPS position is only
      // a guess straight on, and the car should not follow it past a corner.
      const gap = FREE_TRAIL_GAP + speed * FREE_GAP_TIME;
      const wanted = Math.max(0, speed + (remaining - gap) * FREE_TRAIL_GAIN);
      // No faster changes than a car manages: a GPS fix landing a few
      // metres ahead must not jolt the car forward.
      const dv = approach(this.v, wanted, NAV.followSpeedLag, dt) - this.v;
      this.v = Math.max(0, this.v + Math.max(-FREE_MAX_BRAKE * dt, Math.min(FREE_MAX_ACCEL * dt, dv)));

      // Drive along the trail, and on along the road past its end.
      let step = this.v * dt;
      while (step > 0) {
        if (!this.trail.length) {
          this.cx += f.x * step;
          this.cy += f.y * step;
          break;
        }
        const p = this.trail[0];
        const d = Math.hypot(p.x - this.cx, p.y - this.cy);
        if (d <= step) {
          this.cx = p.x;
          this.cy = p.y;
          step -= d;
          this.trail.shift();
        } else {
          this.cx += ((p.x - this.cx) / d) * step;
          this.cy += ((p.y - this.cy) / d) * step;
          step = 0;
        }
      }

      // Sideways onto the GPS's road line, when the car already runs along
      // that road (in a corner the trail does the turning); never with a
      // part backwards from where the car faces.
      const r = rightOf(target);
      if (Math.abs(wrapDeg(this.heading - target)) < 50) {
        const side = (hx - this.cx) * r.x + (hy - this.cy) * r.y;
        const k = Math.min(1, dt * (snap ? FREE_SIDE_RATE : FREE_RAW_RATE));
        let sx = r.x * side * k;
        let sy = r.y * side * k;
        const fc = forwardOf(this.heading);
        const back = Math.min(0, sx * fc.x + sy * fc.y);
        sx -= fc.x * back;
        sy -= fc.y * back;
        this.cx += sx;
        this.cy += sy;
        for (const p of this.trail) {
          p.x += sx;
          p.y += sy;
        }
      }

      // Face where the trail goes a few metres ahead (round a corner the
      // car starts turning just before it), else along the road.
      const look = Math.max(FREE_LOOK_MIN, this.v * FREE_LOOK_TIME);
      const ahead = trailPoint(this.trail, this.cx, this.cy, look);
      const want = ahead ? (Math.atan2(ahead.x - this.cx, ahead.y - this.cy) * 180) / Math.PI : target;
      // No faster than a car can turn at this speed (hardly at all when
      // standing): a sharp kink in the trail becomes a quick sweep.
      const maxTurn = Math.max(FREE_YAW_MIN, this.v * FREE_YAW_PER_MS) * dt;
      const eased = wrapDeg(easeAngle(this.heading, want, dt) - this.heading);
      this.heading = wrapDeg(this.heading + Math.max(-maxTurn, Math.min(maxTurn, eased)));
      this.offset = approach(this.offset, offset, 1.6, dt);
    }
    const r = rightOf(this.heading);
    this.x = this.cx + r.x * this.offset;
    this.y = this.cy + r.y * this.offset;
  }

  /**
   * Adds a point to the free-driving trail. The GPS position between fixes
   * is a guess straight on; when the next fix shows the road turned off
   * earlier, the guessed points past the turn would lead the car on and
   * then back. Those points are dropped, and when the car itself is already
   * past the new point it gets none: it eases over onto the new road.
   */
  extendTrail(x, y) {
    const t = this.trail;
    while (t.length) {
      const tail = t[t.length - 1];
      const prev = t.length > 1 ? t[t.length - 2] : { x: this.cx, y: this.cy };
      if ((x - tail.x) * (tail.x - prev.x) + (y - tail.y) * (tail.y - prev.y) >= 0) break;
      t.pop();
    }
    if (!t.length) {
      const f = forwardOf(this.heading);
      if ((x - this.cx) * f.x + (y - this.cy) * f.y <= 0) return;
    }
    t.push({ x, y });
  }
}

/**
 * The sideways force (m/s^2, + = a right turn) the car will feel where it
 * is in CAR_MOTION.cornerLead seconds on `path` (a RoutePath): its speed
 * squared times how sharply the route bends there.
 */
export function cornerForce(path, along, v) {
  if (!(v > 1)) return 0;
  const at = along + v * CAR_MOTION.cornerLead;
  const a = path.pointAt(at - CORNER_SPAN / 2);
  const b = path.pointAt(at);
  const c = path.pointAt(at + CORNER_SPAN / 2);
  if (Math.hypot(b.x - a.x, b.y - a.y) < 0.5 || Math.hypot(c.x - b.x, c.y - b.y) < 0.5) return 0; // route end
  const turn = wrapDeg(Math.atan2(c.x - b.x, c.y - b.y) * RAD - Math.atan2(b.x - a.x, b.y - a.y) * RAD);
  return (v * v * turn) / RAD / CORNER_SPAN;
}

const RAD = 180 / Math.PI;

// cornerForce measures the bend over this many metres.
const CORNER_SPAN = 6;

/**
 * The point `dist` metres along `trail` from (x, y), or null when the trail
 * is shorter than that.
 */
function trailPoint(trail, x, y, dist) {
  let px = x;
  let py = y;
  let left = dist;
  for (const p of trail) {
    const d = Math.hypot(p.x - px, p.y - py);
    if (d >= left) return { x: px + ((p.x - px) / d) * left, y: py + ((p.y - py) / d) * left };
    left -= d;
    px = p.x;
    py = p.y;
  }
  return null; // not that much trail yet
}

/** Unit vector to the right of a heading. */
export function rightOf(heading) {
  const a = (heading * Math.PI) / 180;
  return { x: Math.cos(a), y: -Math.sin(a) };
}

export function forwardOf(heading) {
  const a = (heading * Math.PI) / 180;
  return { x: Math.sin(a), y: Math.cos(a) };
}

function easeAngle(current, target, dt, lag = CAMERA.headingLag) {
  const d = wrapDeg(target - current);
  return wrapDeg(current + d * (1 - Math.exp(-dt / lag)));
}

// Free driving (CarPose.free):
// a new trail point once the GPS position is this far on (metres), and
// only if it lies along the road: at most about 60 degrees off it,
const FREE_TRAIL_STEP = 0.3;
const FREE_TRAIL_MAX_COS = 0.5;
// the car keeps FREE_TRAIL_GAP metres plus FREE_GAP_TIME seconds of
// driving behind the trail's head and closes a different gap at
// FREE_TRAIL_GAIN m/s per metre,
const FREE_TRAIL_GAP = 3;
const FREE_GAP_TIME = 0.5;
const FREE_TRAIL_GAIN = 0.5;
// it faces the trail this far ahead: at least FREE_LOOK_MIN metres, else
// the distance driven in FREE_LOOK_TIME seconds,
const FREE_LOOK_MIN = 3;
const FREE_LOOK_TIME = 0.5;
// it turns at most FREE_YAW_PER_MS degrees per second per m/s of speed
// (90 deg/s at 20 km/h), and at least FREE_YAW_MIN deg/s,
const FREE_YAW_PER_MS = 16;
const FREE_YAW_MIN = 15;
// a car off its road line eases over at this rate (1/s),
const FREE_SIDE_RATE = 2;
// it speeds up and slows down at most this hard (m/s^2),
const FREE_MAX_ACCEL = 4;
const FREE_MAX_BRAKE = 8;
// and raw GPS (no map to snap to) is smoothed at this rate (1/s).
const FREE_RAW_RATE = 1.5;

/** The chase camera for a car pose and a preset from CAMERA.presets. */
export function chaseCamera(pose, preset) {
  const f = forwardOf(pose.heading);
  return {
    x: pose.x - f.x * preset.back,
    y: pose.y - f.y * preset.back,
    z: preset.height,
    lookX: pose.x + f.x * preset.ahead,
    lookY: pose.y + f.y * preset.ahead,
    lookZ: 0,
    back: preset.back,
    carY: preset.carY ?? CAMERA.carScreenY,
  };
}

/**
 * A simple grid index of car road centre lines (world metres) for snapping
 * the car to a road when there is no route.
 */
export class RoadIndex {
  constructor(cell = 50) {
    this.cell = cell;
    this.grid = new Map();
    this.tiles = new Map(); // tile key -> list of grid keys it filled
  }

  /** `lines`: [x0, y0, x1, y1, width, laneWidth, ...] */
  add(tileKey, lines) {
    this.remove(tileKey);
    const keys = new Set();
    for (let i = 0; i < lines.length; i += 6) {
      const seg = lines.subarray ? lines.subarray(i, i + 6) : lines.slice(i, i + 6);
      const minX = Math.floor(Math.min(seg[0], seg[2]) / this.cell);
      const maxX = Math.floor(Math.max(seg[0], seg[2]) / this.cell);
      const minY = Math.floor(Math.min(seg[1], seg[3]) / this.cell);
      const maxY = Math.floor(Math.max(seg[1], seg[3]) / this.cell);
      for (let gx = minX; gx <= maxX; gx++) {
        for (let gy = minY; gy <= maxY; gy++) {
          const k = `${gx},${gy}`;
          if (!this.grid.has(k)) this.grid.set(k, []);
          this.grid.get(k).push({ tileKey, seg });
          keys.add(k);
        }
      }
    }
    this.tiles.set(tileKey, keys);
  }

  remove(tileKey) {
    const keys = this.tiles.get(tileKey);
    if (!keys) return;
    for (const k of keys) {
      const list = this.grid.get(k).filter((e) => e.tileKey !== tileKey);
      if (list.length) this.grid.set(k, list);
      else this.grid.delete(k);
    }
    this.tiles.delete(tileKey);
  }

  clear() {
    this.grid.clear();
    this.tiles.clear();
  }

  /**
   * Nearest road point within 15 m whose direction is within 50 degrees of
   * `heading` (either way along the road, since two-way roads have one line).
   */
  nearest(x, y, heading, maxDist = 15) {
    const gx = Math.floor(x / this.cell);
    const gy = Math.floor(y / this.cell);
    const f = forwardOf(heading);
    let best = null;
    for (let i = -1; i <= 1; i++) {
      for (let j = -1; j <= 1; j++) {
        const list = this.grid.get(`${gx + i},${gy + j}`);
        if (!list) continue;
        for (const { seg } of list) {
          const lx = seg[2] - seg[0];
          const ly = seg[3] - seg[1];
          const ll = Math.hypot(lx, ly);
          if (ll < 0.5) continue;
          const dot = (lx * f.x + ly * f.y) / ll;
          if (Math.abs(dot) < 0.64) continue;
          const t = Math.max(0, Math.min(1, ((x - seg[0]) * lx + (y - seg[1]) * ly) / (ll * ll)));
          const px = seg[0] + lx * t;
          const py = seg[1] + ly * t;
          const d = Math.hypot(px - x, py - y);
          if (d > maxDist || (best && d >= best.d)) continue;
          const sign = dot >= 0 ? 1 : -1;
          best = {
            d,
            x: px,
            y: py,
            heading: (Math.atan2(lx * sign, ly * sign) * 180) / Math.PI,
            width: seg[4],
            laneW: seg[5],
          };
        }
      }
    }
    return best;
  }
}
