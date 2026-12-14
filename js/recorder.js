/*
 * recorder.js
 * -----------
 * The trip recorder (Settings → Optag ture): what the app sees and does on
 * a drive, kept on the phone so the drive can be looked at and played back
 * afterwards (tools/trip.cjs).
 *
 * Recorded, each with the time in ms since the app started:
 *   'meta'   once: version, phone, screen, settings
 *   'fix'    every GPS reading as the phone hands it over, also the ones the
 *            app throws away: lat, lon, accuracy, speed, heading, how old it
 *            was on arrival (ms), accepted (1/0)
 *   'gpserr' GPS errors: code, message
 *   'mo'     the motion sensor, averaged over RECORDER.motionMs: gravity
 *            x, y, z (m/s^2) and rotation alpha, beta, gamma (deg/s)
 *   'st'     the app, every RECORDER.stateMs (see app.js recordState)
 *   'osrm'   each route from the server: from, to, ms, the answer as is
 *   and events: 'state', 'set', 'nav', 'off', 'corner', 'net', 'tile',
 *   'wstat', 'log', 'err', 'vis', 'online'.
 *
 * Stored in IndexedDB in chunks every RECORDER.chunkMs (a crash or Android
 * closing the app loses at most that), at most RECORDER.keepChunks of them.
 * Nothing leaves the phone until "Gem optagelse" saves a file.
 */

import { APP_VERSION, RECORDER } from './config.js';

const DB = 'outrun-trips';
const STORE = 'chunks';

/**
 * What the other modules call. Does nothing unless a recorder is on, so
 * gps.js, routing.js and world.js can report without knowing about it.
 */
export const trace = {
  sink: null,
  add(type, ...data) {
    if (this.sink) this.sink(type, data);
  },
};

const r1 = (v) => (Number.isFinite(v) ? Math.round(v * 10) / 10 : null);
const r2 = (v) => (Number.isFinite(v) ? Math.round(v * 100) / 100 : null);
const r6 = (v) => (Number.isFinite(v) ? Math.round(v * 1e6) / 1e6 : null);
export const round = { r1, r2, r6 };

function openDb(idb) {
  return new Promise((resolve, reject) => {
    const req = idb.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { autoIncrement: true });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

const done = (req) => new Promise((resolve, reject) => {
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
});

export class Recorder {
  /**
   * @param idb    indexedDB (a fake one in unit tests)
   * @param clock  ms, performance.now in the app
   * @param wall   ms, Date.now in the app
   * @param target where devicemotion events arrive (window), or null
   */
  constructor({ idb = globalThis.indexedDB, clock = () => performance.now(), wall = () => Date.now(), target = globalThis.window } = {}) {
    this.idb = idb;
    this.clock = clock;
    this.wall = wall;
    this.target = target;
    this.on = false;
    this.events = [];
    this.db = null;
    this.timer = null;
    this.motion = null;
    this.onMotion = this.onMotion.bind(this);
    // One session per app start: times count from here.
    this.perf0 = clock();
    this.wall0 = wall();
  }

  /** Starts recording; `meta` describes the phone and the settings. */
  start(meta = {}) {
    if (this.on) return;
    this.on = true;
    this.add('meta', { app: APP_VERSION, ...meta });
    trace.sink = (type, data) => this.add(type, ...data);
    if (this.target) this.target.addEventListener('devicemotion', this.onMotion);
    this.timer = setInterval(() => this.flush(), RECORDER.chunkMs);
  }

  stop() {
    if (!this.on) return;
    this.add('meta', { stopped: true });
    this.on = false;
    trace.sink = null;
    if (this.target) this.target.removeEventListener('devicemotion', this.onMotion);
    clearInterval(this.timer);
    this.timer = null;
    this.motion = null;
    return this.flush();
  }

  /** ms since the app started. */
  now() {
    return Math.round(this.clock() - this.perf0);
  }

  add(type, ...data) {
    if (!this.on) return;
    this.events.push([this.now(), type, ...data]);
  }

  /** The sensor arrives at about 60 Hz: kept as averages over motionMs. */
  onMotion(e) {
    const g = e.accelerationIncludingGravity;
    const r = e.rotationRate;
    if (!g || g.x == null) return;
    const now = this.clock();
    let m = this.motion;
    if (!m) m = this.motion = { from: now, n: 0, s: [0, 0, 0, 0, 0, 0] };
    const v = [g.x, g.y, g.z, r ? r.alpha : 0, r ? r.beta : 0, r ? r.gamma : 0];
    for (let i = 0; i < 6; i++) m.s[i] += v[i] || 0;
    m.n++;
    if (now - m.from >= RECORDER.motionMs) {
      this.add('mo', ...m.s.map((x, i) => (i < 3 ? r2(x / m.n) : r1(x / m.n))));
      this.motion = { from: now, n: 0, s: [0, 0, 0, 0, 0, 0] };
    }
  }

  async database() {
    if (!this.db) this.db = await openDb(this.idb);
    return this.db;
  }

  /** Writes what was recorded since the last flush as one chunk. */
  async flush() {
    if (!this.events.length) return;
    const events = this.events;
    this.events = [];
    try {
      const db = await this.database();
      const store = db.transaction(STORE, 'readwrite').objectStore(STORE);
      await done(store.add({ session: this.wall0, wall0: this.wall0, events }));
      await this.prune(db);
    } catch {
      // No storage (private mode, full): keep recording in memory, a little.
      this.events = events.slice(-20000).concat(this.events);
    }
  }

  /** Keeps the newest RECORDER.keepChunks chunks. */
  async prune(db) {
    const store = db.transaction(STORE, 'readwrite').objectStore(STORE);
    const count = await done(store.count());
    let extra = count - RECORDER.keepChunks;
    if (extra <= 0) return;
    await new Promise((resolve) => {
      const req = store.openCursor();
      req.onsuccess = () => {
        const c = req.result;
        if (!c || extra <= 0) return resolve();
        c.delete();
        extra--;
        c.continue();
      };
      req.onerror = () => resolve();
    });
  }

  async chunks() {
    const db = await this.database();
    return done(db.transaction(STORE).objectStore(STORE).getAll());
  }

  /** How much is recorded: { ms } (the newest exportMs of it are saved). */
  async summary() {
    await this.flush();
    const chunks = await this.chunks();
    return { ms: recordedMs(chunks) };
  }

  /**
   * The newest RECORDER.exportMs of recording as one object:
   * { format, v, app, exportedAt, sessions: [{ wall0, events }] }.
   */
  async collect() {
    await this.flush();
    const chunks = await this.chunks();
    const picked = [];
    let ms = 0;
    for (let i = chunks.length - 1; i >= 0 && ms < RECORDER.exportMs; i--) {
      picked.unshift(chunks[i]);
      ms += chunkMs(chunks[i]);
    }
    const sessions = [];
    for (const c of picked) {
      let s = sessions[sessions.length - 1];
      if (!s || s.wall0 !== c.wall0) sessions.push((s = { wall0: c.wall0, events: [] }));
      for (const e of c.events) s.events.push(e);
    }
    return { format: 'outrun-trip', v: 1, app: APP_VERSION, exportedAt: new Date(this.wall()).toISOString(), sessions };
  }

  /** The recording as a gzip file: { blob, name }. */
  async file() {
    const json = JSON.stringify(await this.collect());
    let blob = new Blob([json], { type: 'application/json' });
    let ext = 'json';
    if (typeof CompressionStream === 'function') {
      blob = await new Response(blob.stream().pipeThrough(new CompressionStream('gzip'))).blob();
      blob = new Blob([blob], { type: 'application/gzip' });
      ext = 'json.gz';
    }
    const d = new Date(this.wall());
    const p = (n) => String(n).padStart(2, '0');
    const name = `outrun-tur-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}.${ext}`;
    return { blob, name };
  }

  async clear() {
    this.events = [];
    const db = await this.database();
    await done(db.transaction(STORE, 'readwrite').objectStore(STORE).clear());
  }
}

/** Time covered by one chunk (its first to last event). */
function chunkMs(c) {
  const ev = c.events;
  return ev.length ? Math.max(0, ev[ev.length - 1][0] - ev[0][0]) : 0;
}

/** Time covered by all chunks, gaps between chunks of a session included. */
export function recordedMs(chunks) {
  let ms = 0;
  let prev = null;
  for (const c of chunks) {
    if (!c.events.length) continue;
    const first = c.events[0][0];
    const last = c.events[c.events.length - 1][0];
    ms += last - first;
    if (prev && prev.wall0 === c.wall0) ms += Math.max(0, first - prev.last);
    prev = { wall0: c.wall0, last };
  }
  return ms;
}

/** Lets the browser save a file (Downloads on Android). */
export function saveFile({ blob, name }) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.hidden = true;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
