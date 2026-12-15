/*
 * motionsensor.js
 * ---------------
 * The phone's own sense of turning, for the car's turn frames when the
 * setting "Bilens sving" is "Telefonen": the gyroscope's rotation rate
 * about the vertical, however the phone sits in its holder. Where up is
 * comes from gravity (the accelerometer, smoothed over a second or two),
 * and the yaw rate is the rotation vector projected on it. It reacts the
 * moment the car turns, where the GPS heading lags a second or more and
 * wobbles with GPS noise.
 *
 * Only the turn frames use it (carmotion.js); the road and the camera
 * still follow the GPS and the route.
 */

import { MOTION_SENSOR } from './config.js';

const DEG = Math.PI / 180;

/**
 * The device axes a rotation rate's alpha, beta and gamma are about. The
 * W3C text says z, x and y; Chrome on Android sends x, y and z (seen on a
 * real drive: the car's turning showed up in alpha and gamma in the ratio
 * of gravity's x and z, nothing in beta). Which one a phone uses is learnt
 * while driving (AxisLearner); xyz until then.
 */
export const AXIS_ORDERS = {
  xyz: (r) => ({ x: r.alpha, y: r.beta, z: r.gamma }),
  zxy: (r) => ({ x: r.beta, y: r.gamma, z: r.alpha }),
};

/**
 * Yaw rate in rad/s, + = turning right (clockwise seen from above), from a
 * devicemotion rotation rate (deg/s about the device axes, in `order`) and
 * the up direction in the same device axes (the acceleration including
 * gravity, which points up at rest). Null without a gravity reading.
 */
export function yawFromMotion(rotation, up, order = MOTION_SENSOR.axes) {
  const len = Math.hypot(up.x, up.y, up.z);
  if (!(len > 1)) return null;
  const w = (AXIS_ORDERS[order] || AXIS_ORDERS.xyz)(rotation);
  // Counter-clockwise about up is positive (right-hand rule): flip it.
  return (-(w.x * up.x + w.y * up.y + w.z * up.z) / len) * DEG;
}

/**
 * Learns which axis order the phone sends. While the car drives, its
 * turning is about the vertical, so in the right order the rotation lines
 * up with gravity; in the wrong one it falls across it. Each order scores
 * the rotation it puts along up (squared, deg²/s); the clear winner is
 * used. Only while moving: putting the phone in its holder turns it every
 * which way.
 */
export class AxisLearner {
  constructor(order = MOTION_SENSOR.axes) {
    this.order = AXIS_ORDERS[order] ? order : MOTION_SENSOR.axes;
    this.score = Object.fromEntries(Object.keys(AXIS_ORDERS).map((k) => [k, 0]));
  }

  /** Adds a reading; true when that changed the order. */
  add(rotation, up, dt) {
    const len = Math.hypot(up.x, up.y, up.z);
    const rate = Math.hypot(rotation.alpha, rotation.beta, rotation.gamma);
    if (!(len > 1) || rate < MOTION_SENSOR.learnMinRate || rate > MOTION_SENSOR.learnMaxRate) return false;
    let total = 0;
    for (const [k, axes] of Object.entries(AXIS_ORDERS)) {
      const w = axes(rotation);
      const along = (w.x * up.x + w.y * up.y + w.z * up.z) / len;
      this.score[k] += along * along * dt;
      total += this.score[k];
    }
    if (total < MOTION_SENSOR.learnEvidence) return false;
    const best = Object.keys(this.score).reduce((a, b) => (this.score[b] > this.score[a] ? b : a));
    if (best === this.order || this.score[best] < MOTION_SENSOR.learnRatio * this.score[this.order]) return false;
    this.order = best;
    return true;
  }
}

export class MotionSensor {
  /**
   * @param target  where devicemotion events arrive (window in the app)
   * @param clock   milliseconds now (performance.now in the app)
   */
  constructor(target = typeof window !== 'undefined' ? window : null, clock = () => performance.now()) {
    this.target = target;
    this.clock = clock;
    this.running = false;
    this.learner = new AxisLearner();
    // Set by the app: the car is driving, so the axis order can be learnt.
    this.moving = false;
    // Called with the new axis order when the learner changes it.
    this.onAxes = null;
    this.onMotion = this.onMotion.bind(this);
    this.reset();
  }

  /** The axis order to start from (the one learnt on an earlier drive). */
  setAxes(order) {
    this.learner = new AxisLearner(order);
  }

  get axes() {
    return this.learner.order;
  }

  reset() {
    this.up = null;
    this.rate = null;
    this.at = null; // time of the last reading
  }

  /** Whether the browser knows motion events at all. */
  static get supported() {
    return typeof DeviceMotionEvent !== 'undefined';
  }

  /**
   * Asks for access where the browser wants that (iOS, from a tap only).
   * Resolves true when the sensor may be used.
   */
  static async requestPermission() {
    if (!MotionSensor.supported) return false;
    if (typeof DeviceMotionEvent.requestPermission !== 'function') return true;
    try {
      return (await DeviceMotionEvent.requestPermission()) === 'granted';
    } catch {
      return false;
    }
  }

  start() {
    if (this.running || !this.target) return;
    this.running = true;
    this.reset();
    this.startedAt = this.clock();
    this.target.addEventListener('devicemotion', this.onMotion);
  }

  stop() {
    if (!this.running) return;
    this.running = false;
    this.target.removeEventListener('devicemotion', this.onMotion);
    this.reset();
  }

  onMotion(e) {
    const g = e.accelerationIncludingGravity;
    const r = e.rotationRate;
    // A phone without a gyroscope sends no rotation rate.
    if (!g || g.x == null || !r || r.alpha == null || r.beta == null || r.gamma == null) return;
    const dt = Math.min(0.2, (e.interval || 16) / 1000);
    if (!this.up) {
      this.up = { x: g.x, y: g.y, z: g.z };
    } else {
      // Gravity, slowly: the pull of a corner or a bump tilts it only briefly.
      const k = 1 - Math.exp(-dt / MOTION_SENSOR.upSmoothing);
      this.up.x += (g.x - this.up.x) * k;
      this.up.y += (g.y - this.up.y) * k;
      this.up.z += (g.z - this.up.z) * k;
    }
    if (this.moving && this.learner.add(r, this.up, dt) && this.onAxes) this.onAxes(this.learner.order);
    this.rate = yawFromMotion(r, this.up, this.learner.order);
    this.at = this.clock();
  }

  /** The yaw rate in rad/s (+ = right), or null when there is no fresh reading. */
  current() {
    if (this.rate == null || this.at == null) return null;
    return this.clock() - this.at < MOTION_SENSOR.staleMs ? this.rate : null;
  }

  /** True once the sensor has had time to answer and never did. */
  silent() {
    return this.running && this.at == null && this.clock() - this.startedAt > MOTION_SENSOR.silentMs;
  }
}
