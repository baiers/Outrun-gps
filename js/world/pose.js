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

import { CAMERA, NAV } from '../config.js';
import { followSpeed } from '../routing.js';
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
    this.freeTarget = null;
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
    this.freeTarget = this.heading;
  }

  /**
   * Free driving. `x, y` the predicted GPS position (world metres), heading
   * in degrees or null when unknown, `roads` an optional RoadIndex to snap
   * to, `speed` the GPS speed in m/s.
   * Like ProgressSmoother on a route, the car never jumps or reverses
   * because of GPS noise: it drives along its heading, a little faster or
   * slower to close the gap, and eases sideways onto the road.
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
    }
    this.lastAlong = null;
    if (!this.ready || this.cx == null) {
      this.heading = this.ready ? this.heading : target;
      this.freeTarget = this.heading;
      this.offset = this.ready ? this.offset : offset;
      this.cx = hx;
      this.cy = hy;
      this.v = speed;
      this.ready = true;
    } else {
      this.freeTarget = easeAngle(this.freeTarget ?? target, target, dt, FREE_HEADING_PRE_LAG);
      this.heading = easeAngle(this.heading, this.freeTarget, dt);
      this.offset = approach(this.offset, offset, 1.6, dt);
      const ex = hx - this.cx;
      const ey = hy - this.cy;
      if (Math.hypot(ex, ey) > NAV.followJump) {
        this.cx = hx;
        this.cy = hy;
        this.v = speed;
      } else {
        const f = forwardOf(this.heading);
        const r = rightOf(this.heading);
        this.v = approach(this.v, followSpeed(speed, ex * f.x + ey * f.y), NAV.followSpeedLag, dt);
        // Sideways the car eases onto the road, no faster than a lane change.
        const maxSide = FREE_MAX_SIDE_SPEED * dt;
        const side = Math.max(-maxSide, Math.min(maxSide, (ex * r.x + ey * r.y) * Math.min(1, dt * 3)));
        this.cx += f.x * this.v * dt + r.x * side;
        this.cy += f.y * this.v * dt + r.y * side;
      }
    }
    const r = rightOf(this.heading);
    this.x = this.cx + r.x * this.offset;
    this.y = this.cy + r.y * this.offset;
  }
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

// Free driving follows the heading of the road piece under the car, which
// changes in steps at every bend of the OSM line. A second, short ease in
// front of the usual one lets each turn start and end softly instead of
// with a jolt.
const FREE_HEADING_PRE_LAG = 0.25;
// m/s: how fast free driving may pull the car sideways onto its road.
const FREE_MAX_SIDE_SPEED = 2.5;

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
