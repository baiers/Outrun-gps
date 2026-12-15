/*
 * world/worker.js
 * ---------------
 * Runs in a background thread (a Web Worker) so downloading and building
 * the 3D world never makes the animation stutter.
 *
 * The page tells it which tiles it wants, nearest first. For each tile:
 *   1. bundled demo tiles (seed), else
 *   2. tiles already parsed this session (memory), else
 *   3. the phone's tile cache (IndexedDB); a tile older than
 *      WORLD.freshDays is still shown at once and downloaded again later,
 *      else
 *   4. a download from the Overpass API, one request at a time, with
 *      back-off when the server is busy.
 * Then it builds the meshes (mesh.js) and sends them to the page with zero
 * copying (transferable buffers).
 *
 * The public Overpass servers are overloaded: a request waits for tens of
 * seconds however small it is, and an app is asked to send few. So a
 * request carries up to WORLD.batchTiles tiles: the wanted ones first,
 * topped up with old tiles to refresh and the prefetch list (the route
 * ahead, nearest first). When nothing wanted needs the network, the rest
 * of that list is downloaded into the cache only, no meshes, at most one
 * request every WORLD.prefetchIntervalMs. A wanted tile always goes first.
 *
 * The first server is the main one. While it waits out a failure, the
 * others are tried; one that fails is left alone for WORLD.serverDownMs,
 * and its failures do not add to the main server's wait.
 *
 * Messages in:  { type: 'origin', lat, lon }
 *               { type: 'want', keys: [...], online }
 *               { type: 'prefetch', keys: [...] }
 *               { type: 'seed', url }
 *               { type: 'clear' }
 * Messages out: { type: 'tile', mesh }
 *               { type: 'status', state: 'ok' | 'loading' | 'error' | 'offline', waiting }
 *               { type: 'prefetch', left, total }  tiles of the route ahead
 *                                                   not on the phone yet
 */

import { WORLD } from '../config.js';
import { buildOverpassQuery, parseOsm } from './osm.js';
import { buildTileMesh, makeProjection } from './mesh.js';
import { parseKey, tileBoxes } from './tiles.js';
import { briefErrorText } from '../utils.js';

let proj = null;
const seeds = new Map(); // key -> tile data from the bundled demo world
const memory = new Map(); // key -> tile data, most recently used last
const MEMORY_MAX = 80;
let wanted = []; // keys, nearest first
let online = true;
const busy = new Set(); // keys being looked up or built right now
const delivered = new Set(); // keys sent since the last 'want' that listed them
let downloading = false;
let downloadingAhead = false; // the download running is for later only
let downloadCtrl = null; // aborts it: a wanted tile must not wait behind it
let failures = 0; // in a row, of downloads for the map the car needs now
let prefetchFailures = 0;
let nextNetworkAt = 0; // one request at a time, WORLD.minIntervalMs apart
// Per server: failures in a row, and when it may be asked again.
const servers = WORLD.overpass.map(() => ({ fails: 0, retryAt: 0 }));
let pumpTimer = 0;
// Prefetch: keys of the route ahead to get onto the phone, nearest first.
let prefetch = [];
let prefetchTotal = 0;
let prefetching = false; // looking through the list right now
let nextPrefetchAt = 0;
const stored = new Set(); // keys known to be fresh in the phone's cache
const refresh = []; // keys of old tiles shown from the cache, to download again

self.onmessage = (e) => {
  const m = e.data;
  if (m.type === 'origin') {
    proj = makeProjection(m.lat, m.lon);
    delivered.clear();
  } else if (m.type === 'want') {
    wanted = m.keys;
    online = m.online !== false;
    // A key that is wanted again must be delivered again (the page dropped it).
    for (const k of [...delivered]) if (!wanted.includes(k)) delivered.delete(k);
    pump();
  } else if (m.type === 'prefetch') {
    prefetch = m.keys.slice();
    prefetchTotal = prefetch.length;
    reportPrefetch();
    pump();
  } else if (m.type === 'seed') {
    loadSeed(m.url);
  } else if (m.type === 'clear') {
    memory.clear();
    stored.clear();
    refresh.length = 0;
    clearDb();
  } else if (m.type === 'reset') {
    delivered.clear();
  }
};

async function loadSeed(url) {
  try {
    const res = await fetch(url);
    const json = await res.json();
    if (json.v === WORLD.dataVersion) {
      for (const [key, data] of Object.entries(json.tiles)) seeds.set(key, data);
    }
  } catch (err) {
    // Demo world missing: the demo still runs, just without buildings.
  }
  pump();
}

function remember(key, data) {
  memory.delete(key);
  memory.set(key, data);
  while (memory.size > MEMORY_MAX) memory.delete(memory.keys().next().value);
}

function deliver(key, data) {
  if (!proj) return;
  const { ty, tx } = parseKey(key);
  const mesh = buildTileMesh(data, ty, tx, proj);
  const buffers = ['areas', 'paths', 'roads', 'markings', 'buildings', 'trees', 'centrelines'].map((k) => mesh[k].buffer);
  self.postMessage({ type: 'tile', mesh }, buffers);
  delivered.add(key);
}

/** Works through the wanted list. */
async function pump() {
  clearTimeout(pumpTimer);
  if (!proj) return;
  const needNetwork = [];
  for (const key of wanted) {
    if (delivered.has(key) || busy.has(key)) continue;
    const local = seeds.get(key) || memory.get(key);
    if (local) {
      if (memory.has(key)) remember(key, local);
      deliver(key, local);
      continue;
    }
    needNetwork.push(key);
  }
  // Look in the phone's cache (async), then download what is missing.
  const missing = [];
  for (const key of needNetwork) {
    busy.add(key);
    const rec = await dbGet(key);
    busy.delete(key);
    if (!wanted.includes(key)) continue;
    if (usable(rec)) {
      // However old: shown now, and an old one is downloaded again later.
      remember(key, rec.data);
      deliver(key, rec.data);
      if (fresh(rec)) stored.add(key);
      else if (!refresh.includes(key)) refresh.push(key);
    } else {
      missing.push(key);
    }
  }
  if (!missing.length) {
    status(downloading ? 'loading' : 'ok', 0);
    prefetchStep();
    return;
  }
  if (!online) {
    status('offline', missing.length);
    return;
  }
  if (downloading) {
    // A download for later is running: the map the car needs now goes
    // first (that batch goes back on the list).
    if (downloadingAhead && downloadCtrl) downloadCtrl.abort('wanted');
    return;
  }
  const wait = Math.max(nextNetworkAt, serverFreeAt()) - Date.now();
  if (wait > 0) {
    status(failures ? 'error' : 'loading', missing.length);
    pumpTimer = setTimeout(pump, wait);
    return;
  }
  download(missing.slice(0, WORLD.batchTiles));
}

/** A cached record in the current format: it can be shown, however old. */
function usable(rec) {
  return !!rec && rec.v === WORLD.dataVersion;
}

/** ...and recent enough not to be downloaded again. */
function fresh(rec) {
  return usable(rec) && Date.now() - rec.ts < WORLD.freshDays * 864e5;
}

/**
 * Up to `n` tiles for later, not on the phone or old there: the old ones
 * shown from the cache first, then the route ahead.
 */
async function takeAhead(n) {
  const out = [];
  while (out.length < n && (refresh.length || prefetch.length)) {
    const old = refresh.length > 0;
    const key = old ? refresh.shift() : prefetch.shift();
    if (seeds.has(key) || stored.has(key) || busy.has(key) || out.includes(key)) continue;
    if (!old && fresh(await dbGet(key))) {
      stored.add(key);
      continue;
    }
    out.push(key);
  }
  return out;
}

/** Tiles for later that did not come: tried again later. */
function putBack(keys) {
  prefetch.unshift(...keys.filter((k) => !prefetch.includes(k)));
}

/**
 * Nothing wanted needs the network: download the next old tiles and the
 * next tiles of the route ahead into the phone's cache.
 */
async function prefetchStep() {
  if (!online || downloading || prefetching || !(refresh.length || prefetch.length)) return;
  const wait = Math.max(nextNetworkAt, nextPrefetchAt, serverFreeAt()) - Date.now();
  if (wait > 0) {
    pumpTimer = setTimeout(pump, wait);
    return;
  }
  prefetching = true;
  let keys;
  try {
    keys = await takeAhead(WORLD.batchTiles);
  } finally {
    prefetching = false;
  }
  reportPrefetch();
  if (!keys.length) return;
  if (downloading) {
    // A wanted tile got in first: these wait for the next turn.
    putBack(keys);
    return;
  }
  download(keys, true);
}

function reportPrefetch(inFlight = 0) {
  const left = prefetch.filter((k) => !stored.has(k) && !seeds.has(k)).length + inFlight;
  self.postMessage({ type: 'prefetch', left, total: prefetchTotal });
}

/** The server to ask now: the first one not waiting out a failure. */
function pickServer(now) {
  const i = servers.findIndex((s) => s.retryAt <= now);
  return i < 0 ? 0 : i;
}

/** When some server may be asked again. */
function serverFreeAt() {
  return Math.min(...servers.map((s) => s.retryAt));
}

/**
 * A failed request. A fallback server is left alone for a while. The main
 * one waits longer after each failure for the map the car needs (meanwhile
 * the fallbacks are tried); a failure of the prefetch alone does not hold
 * up the map around the car.
 */
function serverFailed(i, ahead) {
  const s = servers[i];
  const now = Date.now();
  if (i > 0) {
    s.retryAt = now + WORLD.serverDownMs;
  } else if (!ahead) {
    s.fails++;
    s.retryAt = now + WORLD.retryMs[Math.min(s.fails - 1, WORLD.retryMs.length - 1)];
  }
}

/**
 * Downloads `keys`. `ahead` = all for later (prefetch, refresh), none
 * wanted now; else the request is topped up with tiles for later.
 */
async function download(keys, ahead = false) {
  downloading = true;
  downloadingAhead = ahead;
  const started = Date.now();
  const ctrl = new AbortController();
  downloadCtrl = ctrl;
  const server = pickServer(started);
  const wantedNow = ahead ? [] : keys.slice();
  keys.forEach((k) => busy.add(k));
  let later = ahead ? keys.slice() : [];
  let all = keys.slice();
  if (ahead) reportPrefetch(keys.length);
  else status(failures > 0 ? 'error' : 'loading', keys.length);
  try {
    if (!ahead && keys.length < WORLD.batchTiles) {
      later = await takeAhead(WORLD.batchTiles - keys.length);
      later.forEach((k) => busy.add(k));
      all = all.concat(later);
      if (later.length) reportPrefetch(later.length);
    }
    const json = await post(WORLD.overpass[server], buildOverpassQuery(tileBoxes(all)), ctrl);
    if (json.remark && /error|timed out/i.test(json.remark)) throw new Error(json.remark);
    const parsed = parseOsm(json.elements || [], all.map((key) => ({ key, ...parseKey(key) })));
    for (const [key, data] of parsed) {
      const want = wanted.includes(key);
      // Tiles for later go to the phone only, not into memory (that is for
      // the tiles around the car), unless an old copy is there.
      if (want || memory.has(key)) remember(key, data);
      dbPut({ key, v: WORLD.dataVersion, ts: Date.now(), data });
      stored.add(key);
      const r = refresh.indexOf(key);
      if (r >= 0) refresh.splice(r, 1);
      if (want) deliver(key, data);
    }
    servers[server].fails = 0;
    servers[server].retryAt = 0;
    if (wantedNow.length) failures = 0;
    if (later.length) prefetchFailures = 0;
    // The server keeps a client's slot closed for a while after a request
    // (fair sharing): asked again at once, it often answers 502 or lets the
    // request wait. The prefetch waits as long as the request took.
    const took = Date.now() - started;
    nextPrefetchAt = Date.now() + Math.max(WORLD.prefetchIntervalMs, took);
    net(started, ahead, '', server, all.length);
  } catch (err) {
    const wantedAbort = ctrl.signal.aborted && ctrl.signal.reason === 'wanted';
    net(started, ahead, ctrl.signal.aborted ? String(ctrl.signal.reason || 'aborted') : err.message || 'error', server, all.length, err.detail || '');
    putBack(later);
    if (!wantedAbort) {
      // (Stopped for the map the car needs now: no failure, no wait.)
      serverFailed(server, ahead);
      if (ahead) {
        prefetchFailures++;
        const delays = WORLD.prefetchRetryMs;
        nextPrefetchAt = Date.now() + delays[Math.min(prefetchFailures - 1, delays.length - 1)];
      } else {
        failures++;
        status('error', wantedNow.length);
      }
    }
  } finally {
    all.forEach((k) => busy.delete(k));
    downloading = false;
    downloadingAhead = false;
    downloadCtrl = null;
    nextNetworkAt = Date.now() + WORLD.minIntervalMs;
    if (later.length) reportPrefetch();
    pumpTimer = setTimeout(pump, Math.max(0, Math.max(nextNetworkAt, serverFreeAt()) - Date.now()));
  }
}

async function post(url, query, ctrl) {
  const timer = setTimeout(() => ctrl.abort('timeout'), WORLD.timeoutMs);
  try {
    const res = await fetch(url, {
      method: 'POST',
      body: `data=${encodeURIComponent(query)}`,
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      signal: ctrl.signal,
      credentials: 'omit',
    });
    if (!res.ok) {
      const err = new Error(`HTTP ${res.status}`);
      err.detail = briefErrorText(await res.text().catch(() => ''));
      throw err;
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}


/**
 * How a download went, for the diagnostics line (Settings → FPS) and the
 * trip recorder: `detail` is the start of the server's error page.
 */
function net(started, ahead, error, server, tiles, detail = '') {
  self.postMessage({ type: 'net', ms: Date.now() - started, ahead, error, server, tiles, detail });
}

let lastStatus = '';
function status(state, waiting) {
  const s = `${state}:${waiting}`;
  if (s === lastStatus) return;
  lastStatus = s;
  self.postMessage({ type: 'status', state, waiting });
}

// ---------------------------------------------------------------------------
// IndexedDB tile cache. Every call fails soft: without storage the app just
// downloads again.
// ---------------------------------------------------------------------------

let dbPromise = null;
let putsSincePrune = 0;

function db() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve) => {
      try {
        const req = indexedDB.open('outrun-world', 1);
        req.onupgradeneeded = () => {
          const store = req.result.createObjectStore('tiles', { keyPath: 'key' });
          store.createIndex('ts', 'ts');
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch (err) {
        resolve(null);
      }
    });
  }
  return dbPromise;
}

async function dbGet(key) {
  const d = await db();
  if (!d) return null;
  return new Promise((resolve) => {
    try {
      const req = d.transaction('tiles').objectStore('tiles').get(key);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    } catch (err) {
      resolve(null);
    }
  });
}

async function dbPut(record) {
  const d = await db();
  if (!d) return;
  try {
    d.transaction('tiles', 'readwrite').objectStore('tiles').put(record);
  } catch (err) {
    return;
  }
  if (++putsSincePrune >= 20) {
    putsSincePrune = 0;
    prune(d);
  }
}

/** Deletes the oldest tiles above the cache limit. */
function prune(d) {
  try {
    const store = d.transaction('tiles', 'readwrite').objectStore('tiles');
    const countReq = store.count();
    countReq.onsuccess = () => {
      let extra = countReq.result - WORLD.cacheMaxTiles;
      if (extra <= 0) return;
      store.index('ts').openCursor().onsuccess = (e) => {
        const cursor = e.target.result;
        if (!cursor || extra <= 0) return;
        cursor.delete();
        extra--;
        cursor.continue();
      };
    };
  } catch (err) {
    // ignore
  }
}

async function clearDb() {
  const d = await db();
  if (!d) return;
  try {
    d.transaction('tiles', 'readwrite').objectStore('tiles').clear();
  } catch (err) {
    // ignore
  }
}
