/*
 * world/worker.js
 * ---------------
 * Runs in a background thread (a Web Worker) so downloading and building
 * the 3D world never makes the animation stutter.
 *
 * The page tells it which tiles it wants, nearest first. For each tile:
 *   1. bundled demo tiles (seed), else
 *   2. tiles already parsed this session (memory), else
 *   3. the phone's tile cache (IndexedDB, kept WORLD.cacheDays days), else
 *   4. a download from the Overpass API, a few tiles per request, one
 *      request at a time, with back-off when the server is busy.
 * Then it builds the meshes (mesh.js) and sends them to the page with zero
 * copying (transferable buffers).
 *
 * Messages in:  { type: 'origin', lat, lon }
 *               { type: 'want', keys: [...], online }
 *               { type: 'seed', url }
 *               { type: 'clear' }
 * Messages out: { type: 'tile', mesh }
 *               { type: 'status', state: 'ok' | 'loading' | 'error' | 'offline', waiting }
 */

import { WORLD } from '../config.js';
import { buildOverpassQuery, parseOsm } from './osm.js';
import { buildTileMesh, makeProjection } from './mesh.js';
import { parseKey, tileBounds } from './tiles.js';

let proj = null;
const seeds = new Map(); // key -> tile data from the bundled demo world
const memory = new Map(); // key -> tile data, most recently used last
const MEMORY_MAX = 80;
let wanted = []; // keys, nearest first
let online = true;
const busy = new Set(); // keys being looked up or built right now
const delivered = new Set(); // keys sent since the last 'want' that listed them
let downloading = false;
let failures = 0;
let nextNetworkAt = 0;
let endpoint = 0;
let pumpTimer = 0;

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
  } else if (m.type === 'seed') {
    loadSeed(m.url);
  } else if (m.type === 'clear') {
    memory.clear();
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
    if (rec && rec.v === WORLD.dataVersion && Date.now() - rec.ts < WORLD.cacheDays * 864e5) {
      remember(key, rec.data);
      deliver(key, rec.data);
    } else {
      missing.push({ key, stale: rec && rec.v === WORLD.dataVersion ? rec.data : null });
    }
  }
  if (!missing.length) {
    status(downloading ? 'loading' : 'ok', 0);
    return;
  }
  if (!online) {
    // Offline: use old cached tiles if we have them, else wait.
    for (const m of missing) if (m.stale) deliver(m.key, m.stale);
    status('offline', missing.filter((m) => !m.stale).length);
    return;
  }
  if (downloading) return;
  const wait = nextNetworkAt - Date.now();
  if (wait > 0) {
    status(failures ? 'error' : 'loading', missing.length);
    pumpTimer = setTimeout(pump, wait);
    return;
  }
  download(missing.slice(0, WORLD.batchTiles));
}

async function download(batch) {
  downloading = true;
  const keys = batch.map((b) => b.key);
  keys.forEach((k) => busy.add(k));
  // Keep reporting an error during retries, until a download works again.
  status(failures > 0 ? 'error' : 'loading', keys.length);
  try {
    const bounds = keys.map((k) => {
      const { ty, tx } = parseKey(k);
      return tileBounds(ty, tx);
    });
    const url = WORLD.overpass[endpoint % WORLD.overpass.length];
    const json = await post(url, buildOverpassQuery(bounds));
    if (json.remark && /error|timed out/i.test(json.remark)) throw new Error(json.remark);
    const tiles = keys.map((key) => ({ key, ...parseKey(key) }));
    const parsed = parseOsm(json.elements || [], tiles);
    for (const [key, data] of parsed) {
      remember(key, data);
      dbPut({ key, v: WORLD.dataVersion, ts: Date.now(), data });
      if (wanted.includes(key)) deliver(key, data);
    }
    failures = 0;
    nextNetworkAt = Date.now() + WORLD.minIntervalMs;
  } catch (err) {
    failures++;
    endpoint++; // try the next server next time
    const delays = WORLD.retryMs;
    nextNetworkAt = Date.now() + delays[Math.min(failures - 1, delays.length - 1)];
    // Fall back to old cached copies while the server is unavailable.
    for (const b of batch) if (b.stale && wanted.includes(b.key)) deliver(b.key, b.stale);
    status('error', keys.length);
  } finally {
    keys.forEach((k) => busy.delete(k));
    downloading = false;
    pumpTimer = setTimeout(pump, Math.max(0, nextNetworkAt - Date.now()));
  }
}

async function post(url, query) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), WORLD.timeoutMs);
  try {
    const res = await fetch(url, {
      method: 'POST',
      body: `data=${encodeURIComponent(query)}`,
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      signal: ctrl.signal,
      credentials: 'omit',
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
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
