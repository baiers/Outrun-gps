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
 * Yaw rate in rad/s, + = turning right (clockwise seen from above), from a
 * devicemotion rotation rate (deg/s: alpha about the device's z axis, beta
 * about x, gamma about y) and the up direction in the same device axes
 * (the acceleration including gravity, which points up at rest).
 * Null without a gravity reading.
 */
export function yawFromMotion(rotation, up) {
  const len = Math.hypot(up.x, up.y, up.z);
  if (!(len > 1)) return null;
  // Counter-clockwise about up is positive (right-hand rule): flip it.
  return (-(rotation.beta * up.x + rotation.gamma * up.y + rotation.alpha * up.z) / len) * DEG;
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
    this.onMotion = this.onMotion.bind(this);
    this.reset();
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
    this.rate = yawFromMotion(r, this.up);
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
