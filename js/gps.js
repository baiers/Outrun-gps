/*
 * gps.js
 * ------
 * Where are we, how fast, which way?
 *
 *   GpsService  wraps navigator.geolocation.watchPosition with error
 *               handling, automatic retry and "GPS lost" detection.
 *   DemoGps     a fake GPS that drives a simulated car along a route, for
 *               testing at the desk and for showing the app off.
 *
 * Both emit the same events, so the rest of the app does not care which
 * one it talks to:
 *   'fix'     { lat, lon, accuracy, speed (m/s), heading (deg or null),
 *               timestamp (ms), decel (m/s^2, positive = slowing down) }
 *   'status'  'off' | 'starting' | 'ok' | 'searching' | 'denied' | 'unsupported'
 *
 * processFix() is the pure "clean up a raw reading" function, exported for
 * unit tests.
 */

import { DEMO, GPS } from './config.js';
import { bearing, clamp, createEmitter, haversine, lerp, log } from './utils.js';
import { round, trace } from './recorder.js';

/**
 * Cleans one raw GPS reading using the previous accepted fix.
 * Returns the new fix, or null when the reading should be ignored
 * (duplicate, or an impossible jump).
 */
export function processFix(prev, raw, cfg = GPS) {
  if (!Number.isFinite(raw.lat) || !Number.isFinite(raw.lon)) return null;
  const t = raw.timestamp;
  let dt = 0;
  let dist = 0;
  if (prev) {
    dt = (t - prev.timestamp) / 1000;
    if (dt <= 0) return null; // same or older reading
    dist = haversine(prev, raw);
    // A jump faster than any car, within a short time, is a GPS glitch.
    if (dt < 30 && dist / dt > cfg.maxPlausibleSpeed && dist > (raw.accuracy || 0) * 2) return null;
  }

  // Speed: use the GPS chip's value when it gives one, else derive it.
  let speed;
  if (Number.isFinite(raw.speed) && raw.speed >= 0) speed = raw.speed;
  else if (prev && dt >= 0.5) speed = dist / dt;
  else speed = prev ? prev.speed : 0;
  speed = clamp(speed, 0, cfg.maxPlausibleSpeed);
  const movingNow = speed >= cfg.minSpeedForHeading; // judged on this reading alone
  if (prev) speed = lerp(prev.speed, speed, 0.65); // light smoothing

  // Heading: GPS heading is only meaningful when moving.
  let heading = prev ? prev.heading : null;
  if (Number.isFinite(raw.heading) && movingNow) heading = raw.heading;
  else if (prev && dist > 6 && movingNow) heading = bearing(prev, raw);

  const decel = prev && dt > 0 ? (prev.speed - speed) / dt : 0;

  return {
    lat: raw.lat,
    lon: raw.lon,
    accuracy: Number.isFinite(raw.accuracy) ? raw.accuracy : 50,
    speed,
    heading,
    timestamp: t,
    decel,
  };
}

// ===========================================================================
// Real GPS
// ===========================================================================

export class GpsService {
  constructor(geolocation = typeof navigator !== 'undefined' ? navigator.geolocation : null) {
    this.geo = geolocation;
    this.emitter = createEmitter();
    this.on = this.emitter.on;
    this.status = 'off';
    this.watchId = null;
    this.lastFix = null;
    this.lastFixAt = 0;
    this.retryTimer = null;
    this.watchdog = null;
  }

  setStatus(status) {
    if (this.status === status) return;
    this.status = status;
    trace.add('gps', status);
    this.emitter.emit('status', status);
  }

  start() {
    if (!this.geo) {
      this.setStatus('unsupported');
      return;
    }
    if (this.watchId != null) return;
    if (Date.now() - this.lastFixAt > GPS.lostAfterMs) this.setStatus(this.lastFix ? 'searching' : 'starting');
    try {
      this.watchId = this.geo.watchPosition(
        (pos) => this.onPosition(pos),
        (err) => this.onError(err),
        GPS.watchOptions,
      );
    } catch (err) {
      log.warn('watchPosition failed', err);
      this.watchId = null;
      this.scheduleRetry();
    }
    clearInterval(this.watchdog);
    this.watchdog = setInterval(() => this.checkLost(), 1000);
  }

  stop() {
    clearTimeout(this.retryTimer);
    clearInterval(this.watchdog);
    this.retryTimer = null;
    this.watchdog = null;
    if (this.watchId != null && this.geo) this.geo.clearWatch(this.watchId);
    this.watchId = null;
    if (this.status !== 'denied' && this.status !== 'unsupported') this.setStatus('off');
  }

  onPosition(pos) {
    const c = pos.coords;
    const raw = {
      lat: c.latitude,
      lon: c.longitude,
      accuracy: c.accuracy,
      speed: c.speed,
      heading: c.heading,
      timestamp: pos.timestamp || Date.now(),
    };
    // After a long gap the old fix says nothing about speed; start fresh.
    const prev = this.lastFix && raw.timestamp - this.lastFix.timestamp < 30000 ? this.lastFix : null;
    const fix = processFix(prev, raw);
    trace.add('fix', round.r6(raw.lat), round.r6(raw.lon), round.r1(raw.accuracy), round.r2(raw.speed), round.r1(raw.heading),
      Date.now() - raw.timestamp, fix ? 1 : 0);
    if (!fix) return;
    this.lastFix = fix;
    this.lastFixAt = Date.now();
    this.setStatus('ok');
    this.emitter.emit('fix', fix);
  }

  onError(err) {
    trace.add('gpserr', err && err.code, String((err && err.message) || ''));
    if (err && err.code === 1) {
      // PERMISSION_DENIED: nothing will work until the user changes it.
      log.warn('GPS permission denied');
      this.stop();
      this.setStatus('denied');
      return;
    }
    // POSITION_UNAVAILABLE (2) or TIMEOUT (3). Often a hiccup: the watch
    // keeps running and the next fix clears it. Only say "searching" when
    // positions have actually stopped, and restart the watch if they do
    // not come back within GPS.retryAfterMs.
    log.warn('GPS error', err && err.code, err && err.message);
    if (Date.now() - this.lastFixAt > 3000) this.setStatus('searching');
    this.scheduleRetry();
  }

  /** In 5 s: if no fix arrived meanwhile, restart watchPosition from scratch. */
  scheduleRetry() {
    if (this.retryTimer) return;
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      if (this.status === 'off' || this.status === 'denied' || this.status === 'unsupported') return;
      if (Date.now() - this.lastFixAt < GPS.retryAfterMs) return; // fixes are flowing again
      if (this.watchId != null && this.geo) this.geo.clearWatch(this.watchId);
      this.watchId = null;
      this.start();
    }, GPS.retryAfterMs);
  }

  checkLost() {
    if (this.watchId == null && !this.retryTimer) return;
    if (Date.now() - this.lastFixAt > GPS.lostAfterMs) {
      if (this.status === 'ok') this.setStatus('searching');
      this.scheduleRetry(); // the watch may have died silently
    }
  }
}

/** Asks the browser for the permission state without prompting. */
export async function queryPermission() {
  try {
    if (!navigator.permissions) return 'unknown';
    const res = await navigator.permissions.query({ name: 'geolocation' });
    return res.state; // 'granted' | 'prompt' | 'denied'
  } catch {
    return 'unknown';
  }
}

// ===========================================================================
// Demo GPS: a simulated car driving along a path
// ===========================================================================

/**
 * `path` is a prepared route (see routing.js prepareRoute): it provides
 * length, pointAt(along) and turn locations (stepAlong + steps).
 */
export class DemoGps {
  constructor() {
    this.emitter = createEmitter();
    this.on = this.emitter.on;
    this.status = 'off';
    this.path = null;
    this.along = 0;
    this.speed = 0;
    this.loop = false;
    this.timer = null;
    this.lastTick = 0;
    this.lastEmit = 0;
    this.prevFix = null;
    this.parked = { ...DEMO.start };
  }

  setStatus(status) {
    if (this.status === status) return;
    this.status = status;
    this.emitter.emit('status', status);
  }

  /** Drive along `path` from `startAlong` metres. loop = start over at the end. */
  setPath(path, startAlong = 0, loop = false) {
    this.path = path;
    this.along = clamp(startAlong, 0, path ? path.length : 0);
    this.loop = loop;
    this.prevFix = null; // a new path may start somewhere else: no glitch check
  }

  /** Where the simulated car is right now (used as the start of new routes). */
  currentPosition() {
    if (!this.path) return { ...this.parked };
    const p = this.path.pointAt(this.along);
    return { lat: p.lat, lon: p.lon };
  }

  start() {
    if (this.timer) return;
    this.setStatus('ok');
    this.lastTick = Date.now();
    this.timer = setInterval(() => this.tick(), 100);
    this.emitFix(Date.now());
  }

  stop() {
    clearInterval(this.timer);
    this.timer = null;
    this.setStatus('off');
  }

  /** Target speed: slow down before turns, stop at the end. */
  targetSpeed() {
    const path = this.path;
    if (!path) return 0;
    const remaining = path.length - this.along;
    if (!this.loop && remaining < 30) return Math.max(0, remaining / 6);
    const next = path.nextTurnAlong ? path.nextTurnAlong(this.along) : Infinity;
    const toTurn = next - this.along;
    if (toTurn < 60) return DEMO.turnSpeed;
    if (toTurn < 160) return lerp(DEMO.turnSpeed, DEMO.cruiseSpeed, (toTurn - 60) / 100);
    return DEMO.cruiseSpeed;
  }

  tick() {
    const now = Date.now();
    const dt = Math.min(0.5, (now - this.lastTick) / 1000);
    this.lastTick = now;
    if (this.path) {
      const target = this.targetSpeed();
      const maxChange = DEMO.accel * dt;
      this.speed += clamp(target - this.speed, -maxChange * 1.5, maxChange);
      this.along += this.speed * dt;
      if (this.along >= this.path.length) {
        if (this.loop) {
          this.along = 0;
          this.prevFix = null;
        } else {
          this.along = this.path.length;
          this.speed = 0;
        }
      }
    }
    if (now - this.lastEmit >= 1000) this.emitFix(now);
  }

  emitFix(now) {
    this.lastEmit = now;
    const pos = this.currentPosition();
    const bearingNow = this.path ? this.path.pointAt(this.along).bearing : null;
    // A little noise so the app is tested against imperfect GPS.
    const n = DEMO.noiseMetres;
    const jitterLat = ((Math.random() - 0.5) * 2 * n) / 111320;
    const jitterLon = ((Math.random() - 0.5) * 2 * n) / (111320 * Math.cos((pos.lat * Math.PI) / 180));
    const raw = {
      lat: pos.lat + jitterLat,
      lon: pos.lon + jitterLon,
      accuracy: 5,
      speed: this.speed,
      heading: this.speed > 0.5 ? bearingNow : null,
      timestamp: now,
    };
    const fix = processFix(this.prevFix, raw) || this.prevFix;
    if (!fix) return;
    this.prevFix = fix;
    this.emitter.emit('fix', fix);
  }
}
