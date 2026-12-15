/*
 * utils.js
 * --------
 * Small helper functions used everywhere: geography maths, number helpers,
 * formatting of distances/speeds/times, safe localStorage access, network
 * fetch with timeout and a tiny logger.
 *
 * Everything here is "pure" (no DOM access) so it can be unit tested in Node.
 */

// ===========================================================================
// Logging (spec 11.2: console only, production logs only warn and error)
// ===========================================================================

const DEBUG = typeof location !== 'undefined' && /[?&]debug\b/.test(location.search);

export const log = {
  info: (...args) => { if (DEBUG) console.info('[outrun]', ...args); },
  warn: (...args) => console.warn('[outrun]', ...args),
  error: (...args) => console.error('[outrun]', ...args),
};

// ===========================================================================
// Maths
// ===========================================================================

/** Keep `value` between `min` and `max`. */
export function clamp(value, min, max) {
  return value < min ? min : value > max ? max : value;
}

/** Linear interpolation: lerp(a, b, 0) = a, lerp(a, b, 1) = b. */
export function lerp(a, b, t) {
  return a + (b - a) * t;
}

/** Move `current` towards `target` with an exponential ease. `rate` is per second. */
export function approach(current, target, rate, dt) {
  return current + (target - current) * (1 - Math.exp(-rate * dt));
}

export const toRad = (deg) => (deg * Math.PI) / 180;
export const toDeg = (rad) => (rad * 180) / Math.PI;

/** Normalise an angle in degrees to the range [-180, 180). */
export function wrapDeg(deg) {
  let d = ((deg + 180) % 360 + 360) % 360 - 180;
  return d;
}

// ===========================================================================
// Geography
// ===========================================================================

const EARTH_RADIUS = 6371008.8; // metres

/** Great-circle distance in metres between two {lat, lon} points. */
export function haversine(a, b) {
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS * Math.asin(Math.min(1, Math.sqrt(s)));
}

/** Compass bearing in degrees (0 = north, 90 = east) from a to b. */
export function bearing(a, b) {
  const la1 = toRad(a.lat);
  const la2 = toRad(b.lat);
  const dLon = toRad(b.lon - a.lon);
  const y = Math.sin(dLon) * Math.cos(la2);
  const x = Math.cos(la1) * Math.sin(la2) - Math.sin(la1) * Math.cos(la2) * Math.cos(dLon);
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

/**
 * A flat "local" projection around `origin`: converts lat/lon to metres
 * (x east, y north). Accurate to well under 1% within a few kilometres,
 * which is all we need for snapping a GPS fix to nearby route segments.
 */
export function makeLocalProjection(origin) {
  const kx = toRad(1) * EARTH_RADIUS * Math.cos(toRad(origin.lat));
  const ky = toRad(1) * EARTH_RADIUS;
  return {
    toXY: (lat, lon) => ({ x: (lon - origin.lon) * kx, y: (lat - origin.lat) * ky }),
    toLatLon: (x, y) => ({ lat: origin.lat + y / ky, lon: origin.lon + x / kx }),
  };
}

/**
 * Closest point on segment AB to point P (all {x, y} in metres).
 * Returns { t, dist } where t in [0, 1] is the position along AB.
 */
export function closestOnSegment(p, a, b) {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const len2 = abx * abx + aby * aby;
  let t = len2 > 0 ? ((p.x - a.x) * abx + (p.y - a.y) * aby) / len2 : 0;
  t = clamp(t, 0, 1);
  const cx = a.x + abx * t;
  const cy = a.y + aby * t;
  return { t, dist: Math.hypot(p.x - cx, p.y - cy) };
}

/** Interpolate between two {lat, lon} points (fine for short distances). */
export function interpolateLatLon(a, b, t) {
  return { lat: lerp(a.lat, b.lat, t), lon: lerp(a.lon, b.lon, t) };
}

// ===========================================================================
// Formatting (Danish style: decimal comma)
// ===========================================================================

const METRES_PER_MILE = 1609.344;
const FEET_PER_METRE = 3.28084;

function decimal(value, digits) {
  return value.toFixed(digits).replace('.', ',');
}

/**
 * Distance for display, e.g. "280 M", "1,2 KM", "14 KM", "0,4 MI", "500 FT".
 * Returns { value, unit } so the HUD can style the number and unit apart.
 */
export function formatDistance(metres, units = 'metric') {
  const m = Math.max(0, metres);
  if (units === 'imperial') {
    const miles = m / METRES_PER_MILE;
    if (miles < 0.19) {
      const feet = Math.round((m * FEET_PER_METRE) / 50) * 50;
      return { value: String(feet), unit: 'FT' };
    }
    return { value: miles < 10 ? decimal(miles, 1) : String(Math.round(miles)), unit: 'MI' };
  }
  if (m < 995) {
    const step = m < 100 ? 5 : m < 300 ? 10 : 50;
    return { value: String(Math.round(m / step) * step), unit: 'M' };
  }
  const km = m / 1000;
  return { value: km < 9.95 ? decimal(km, 1) : String(Math.round(km)), unit: 'KM' };
}

/** Speed for display: integer km/t or mph. */
export function formatSpeed(metresPerSecond, units = 'metric') {
  const v = Math.max(0, metresPerSecond || 0);
  if (units === 'imperial') return { value: String(Math.round(v * 2.236936)), unit: 'MPH' };
  return { value: String(Math.round(v * 3.6)), unit: 'KM/T' };
}

/** Duration for display: "45 SEK", "12 MIN", "1 T 05 MIN". */
export function formatDuration(seconds) {
  const s = Math.max(0, Math.round(seconds));
  if (s < 60) return '1 MIN';
  const totalMin = Math.round(s / 60);
  if (totalMin < 60) return `${totalMin} MIN`;
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return `${h} T ${String(m).padStart(2, '0')} MIN`;
}

/** Clock time "14:32" for a Date. */
export function formatClock(date) {
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

// ===========================================================================
// Storage (localStorage can throw: private mode, quota, disabled)
// ===========================================================================

/** Creates a small JSON storage wrapper. `backend` defaults to localStorage. */
export function createStorage(backend) {
  const store = backend || (typeof localStorage !== 'undefined' ? localStorage : null);
  return {
    get(key, fallback = null) {
      try {
        const raw = store ? store.getItem(key) : null;
        return raw == null ? fallback : JSON.parse(raw);
      } catch (err) {
        log.warn('storage read failed', key, err);
        return fallback;
      }
    },
    set(key, value) {
      try {
        if (store) store.setItem(key, JSON.stringify(value));
        return true;
      } catch (err) {
        log.warn('storage write failed', key, err);
        return false;
      }
    },
    remove(key) {
      try {
        if (store) store.removeItem(key);
      } catch (err) {
        log.warn('storage remove failed', key, err);
      }
    },
    /** All keys starting with `prefix`. */
    keys(prefix) {
      const out = [];
      try {
        if (!store) return out;
        for (let i = 0; i < store.length; i++) {
          const k = store.key(i);
          if (k && k.startsWith(prefix)) out.push(k);
        }
      } catch (err) {
        log.warn('storage keys failed', err);
      }
      return out;
    },
  };
}

// ===========================================================================
// Network
// ===========================================================================

/**
 * fetch() that gives up after `timeoutMs` and always resolves to parsed JSON
 * or throws an Error with a `kind` of 'timeout', 'offline', 'http' or 'parse'.
 */
export async function fetchJson(url, { timeoutMs = 15000, signal } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort('timeout'), timeoutMs);
  const onOuterAbort = () => controller.abort('cancelled');
  if (signal) signal.addEventListener('abort', onOuterAbort, { once: true });
  try {
    let res;
    try {
      res = await fetch(url, { signal: controller.signal, credentials: 'omit' });
    } catch (err) {
      const e = new Error(controller.signal.aborted ? String(controller.signal.reason) : 'network');
      e.kind = controller.signal.reason === 'timeout' ? 'timeout'
        : controller.signal.reason === 'cancelled' ? 'cancelled' : 'offline';
      throw e;
    }
    if (!res.ok) {
      const e = new Error(`HTTP ${res.status}`);
      e.kind = 'http';
      e.status = res.status;
      throw e;
    }
    try {
      return await res.json();
    } catch {
      const e = new Error('Invalid JSON');
      e.kind = 'parse';
      throw e;
    }
  } finally {
    clearTimeout(timer);
    if (signal) signal.removeEventListener('abort', onOuterAbort);
  }
}

/**
 * Rate limiter: `await limiter.wait()` resolves when at least `minIntervalMs`
 * has passed since the previous call resolved.
 */
export function createRateLimiter(minIntervalMs, now = () => Date.now()) {
  let next = 0;
  return {
    wait() {
      const t = now();
      const delay = Math.max(0, next - t);
      next = Math.max(t, next) + minIntervalMs;
      return delay > 0 ? new Promise((r) => setTimeout(r, delay)) : Promise.resolve();
    },
  };
}

/** Returns a function that runs `fn` only after `ms` without new calls. */
export function debounce(fn, ms) {
  let timer = null;
  const debounced = (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), ms);
  };
  debounced.cancel = () => clearTimeout(timer);
  return debounced;
}

/** Tiny event emitter: on(name, fn) / off / emit. */
export function createEmitter() {
  const handlers = new Map();
  return {
    on(name, fn) {
      if (!handlers.has(name)) handlers.set(name, new Set());
      handlers.get(name).add(fn);
      return () => handlers.get(name)?.delete(fn);
    },
    emit(name, payload) {
      const set = handlers.get(name);
      if (!set) return;
      for (const fn of set) {
        try {
          fn(payload);
        } catch (err) {
          log.error('listener failed', name, err);
        }
      }
    },
  };
}

/** Parses "#rrggbb" into [r, g, b]. */
export function hexToRgb(hex) {
  const h = hex.replace('#', '');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

/** Mixes two "#rrggbb" colours. t = 0 gives a, t = 1 gives b. */
export function mixColor(a, b, t) {
  const ca = hexToRgb(a);
  const cb = hexToRgb(b);
  const c = ca.map((v, i) => Math.round(lerp(v, cb[i], t)));
  return `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

/**
 * The start of an error page, as text: it says whether the server is at
 * capacity or refuses this client. Addresses are left out (it may name the
 * phone's IP address).
 */
export function briefErrorText(text) {
  return String(text)
    .replace(/<[^>]*>/g, ' ')
    .replace(/\b\d{1,3}(\.\d{1,3}){3}\b/g, '…')
    // IPv6, not a clock time (that has no letters and no ::).
    .replace(/\b[0-9a-f]{0,4}(:[0-9a-f]{0,4}){2,7}\b/gi, (m) => (/::|[a-f]/i.test(m) ? '…' : m))
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 100);
}
