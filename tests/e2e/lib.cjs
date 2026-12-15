/*
 * Shared helpers for the browser tests (Playwright).
 *
 * - startServer(): a tiny static file server for the project folder.
 * - openApp(): launches Chromium in a landscape phone viewport, mocks the
 *   routing and search APIs with recorded answers (tests/fixtures), and
 *   collects page errors.
 *
 * Playwright is not an npm dependency of the app. Run the tests with a
 * globally installed Playwright, e.g.  NODE_PATH=$(npm root -g) node tests/e2e/run.cjs
 */

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const ROOT = path.join(__dirname, '..', '..');
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.png': 'image/png',
  '.ttf': 'font/ttf',
  '.txt': 'text/plain',
};

function startServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const url = new URL(req.url, 'http://localhost');
      let file = path.normalize(path.join(ROOT, decodeURIComponent(url.pathname)));
      if (!file.startsWith(ROOT)) {
        res.writeHead(403).end();
        return;
      }
      if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
      fs.readFile(file, (err, data) => {
        if (err) {
          res.writeHead(404).end('not found');
          return;
        }
        res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
        res.end(data);
      });
    });
    server.listen(0, '127.0.0.1', () => resolve({ server, base: `http://127.0.0.1:${server.address().port}/` }));
  });
}

/** How many map tiles the boxes of an Overpass query cover. */
function tilesIn(query) {
  const boxes = new Set(query.match(/\((-?\d+\.\d+),(-?\d+\.\d+),(-?\d+\.\d+),(-?\d+\.\d+)\)/g) || []);
  let n = 0;
  for (const b of boxes) {
    const [s, w, north, e] = b.slice(1, -1).split(',').map(Number);
    n += Math.round(((north - s) / 0.005) * ((e - w) / 0.008));
  }
  return n;
}

const fixture = (name) => fs.readFileSync(path.join(ROOT, 'tests', 'fixtures', name), 'utf8');

/**
 * A made-up city for the Overpass mock: a street grid with shared junction
 * nodes, a bigger road every third street, two buildings per block and
 * trees along the streets. Deterministic, so tiles fit together.
 */
function syntheticCity(query) {
  const boxes = new Map();
  for (const m of query.matchAll(/\((-?\d+\.\d+),(-?\d+\.\d+),(-?\d+\.\d+),(-?\d+\.\d+)\)/g)) {
    boxes.set(m.slice(1).join(','), m.slice(1).map(Number));
  }
  const DLAT = 0.0011;
  const DLON = 0.0018;
  const nodes = new Map();
  const ways = [];
  const node = (id, lat, lon, tags) => {
    if (!nodes.has(id)) nodes.set(id, { type: 'node', id, lat: +lat.toFixed(7), lon: +lon.toFixed(7), ...(tags ? { tags } : {}) });
    return id;
  };
  const gridNode = (i, j) => node(1e9 + i * 100000 + j, i * DLAT, j * DLON);
  for (const [s, w, n, e] of boxes.values()) {
    const i0 = Math.floor(s / DLAT) - 1;
    const i1 = Math.ceil(n / DLAT) + 1;
    const j0 = Math.floor(w / DLON) - 1;
    const j1 = Math.ceil(e / DLON) + 1;
    for (let i = i0; i <= i1; i++) {
      for (let j = j0; j < j1; j++) {
        const big = i % 3 === 0;
        ways.push({ type: 'way', id: 5e9 + i * 100000 + j, nodes: [gridNode(i, j), gridNode(i, j + 1)],
          tags: { highway: big ? 'tertiary' : 'residential', ...(big ? { lanes: '4' } : {}) } });
      }
    }
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i < i1; i++) {
        ways.push({ type: 'way', id: 6e9 + i * 100000 + j, nodes: [gridNode(i, j), gridNode(i + 1, j)], tags: { highway: 'residential' } });
      }
    }
    for (let i = i0; i < i1; i++) {
      for (let j = j0; j < j1; j++) {
        for (let k = 0; k < 2; k++) {
          const lat0 = i * DLAT + DLAT * 0.18;
          const lat1 = (i + 1) * DLAT - DLAT * 0.18;
          const lon0 = j * DLON + DLON * (0.12 + k * 0.42);
          const lon1 = lon0 + DLON * 0.3;
          const base = 7e9 + ((i * 100000 + j) * 2 + k) * 4;
          const ids = [node(base, lat0, lon0), node(base + 1, lat0, lon1), node(base + 2, lat1, lon1), node(base + 3, lat1, lon0)];
          ways.push({ type: 'way', id: 8e9 + (i * 100000 + j) * 2 + k, nodes: [...ids, ids[0]],
            tags: { building: 'apartments', 'building:levels': String(3 + ((i + j + k) % 4)) } });
        }
        node(9e9 + i * 100000 + j, i * DLAT + DLAT * 0.06, j * DLON + DLON * 0.5, { natural: 'tree' });
      }
    }
  }
  return { version: 0.6, generator: 'outrun-gps test', elements: [...nodes.values(), ...ways] };
}

/**
 * Opens the app. Options:
 *   demo        start in demo mode (default true)
 *   route       'short' (Odense, 4.7 km) | 'long' (Odense to Nyborg, 34 km): recorded OSRM answer
 *   geolocation {lat, lon} : grant GPS and put the fake device here
 *   sw          keep the service worker (default false: adds ?nosw)
 *   overpass    'city' (made-up street grid) | 'fail' (HTTP 504) | 'xml' (an
 *               error page with HTTP 200, like a broken server) | '502'
 *               (quickly, like a server at capacity). state.overpassNext
 *               ({ host: [mode, ...] }) sets the next answers of one server;
 *               state.overpassLog has every request: host, t (Date.now()),
 *               tiles (how many tiles its boxes cover).
 *   seed        false: no bundled demo world, all map data from the server
 *   args        extra Chromium flags (e.g. ['--disable-webgl'])
 *   dpr         device pixel ratio (default 1; a typical Android phone is 2.625)
 */
async function openApp({ demo = true, route = 'short', geolocation = null, sw = false, query = '', overpass = 'city', seed = true, args = [], dpr = 1 } = {}) {
  const { server, base } = await startServer();
  const browser = await chromium.launch({ args });
  const context = await browser.newContext({
    viewport: { width: 914, height: 411 },
    deviceScaleFactor: dpr,
    hasTouch: true,
    isMobile: true,
    ...(geolocation ? { geolocation: { latitude: geolocation.lat, longitude: geolocation.lon, accuracy: 8 }, permissions: ['geolocation'] } : {}),
  });
  if (demo) {
    await context.addInitScript(() => {
      if (!localStorage.getItem('outrun.settings')) localStorage.setItem('outrun.settings', JSON.stringify({ demo: true }));
    });
  }
  const calls = { routing: 0, search: 0, overpass: 0 };
  // Tests may change these while running; `overpassStarts` is when each
  // map request came in (ms, Date.now()).
  const state = { route, overpass, overpassDelayMs: 0, overpassStarts: [], overpassNext: {}, overpassLog: [] };
  await context.route('https://routing.openstreetmap.de/**', (r) => {
    calls.routing++;
    if (state.route === 'fail') r.fulfill({ status: 504, body: 'busy' });
    else r.fulfill({ status: 200, contentType: 'application/json', body: fixture(`osrm-${state.route}.json`) });
  });
  await context.route('https://photon.komoot.io/**', (r) => {
    calls.search++;
    const q = new URL(r.request().url()).searchParams.get('q') || '';
    const name = /nyborg/i.test(q) ? 'photon-long.json' : 'photon-short.json';
    r.fulfill({ status: 200, contentType: 'application/json', body: fixture(name) });
  });
  const overpassMock = (r) => {
    calls.overpass++;
    state.overpassStarts.push(Date.now());
    const host = new URL(r.request().url()).host;
    const body = r.request().postData() || '';
    const query = decodeURIComponent(body.replace(/^data=/, '').replace(/\+/g, ' '));
    state.overpassLog.push({ host, t: Date.now(), tiles: tilesIn(query) });
    const next = state.overpassNext[host];
    const mode = next && next.length ? next.shift() : state.overpass;
    if (mode === 'fail') {
      r.fulfill({ status: 504, body: 'busy' });
      return;
    }
    if (mode === '502') {
      r.fulfill({ status: 502, body: 'This Overpass API server is currently at capacity.' });
      return;
    }
    if (mode === 'xml') {
      r.fulfill({ status: 200, contentType: 'text/xml', headers: { 'Access-Control-Allow-Origin': '*' },
        body: '<?xml version="1.0" encoding="UTF-8"?><osm><remark>runtime error: open64: 2 No such file or directory</remark></osm>' });
      return;
    }
    const answer = () => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(syntheticCity(query)) })
      .catch(() => {}); // the app gave up on it (aborted)
    if (state.overpassDelayMs) setTimeout(answer, state.overpassDelayMs);
    else answer();
  };
  if (!seed) await context.route('**/assets/demo-world.json', (r) => r.fulfill({ status: 404, body: 'not found' }));
  await context.route('https://overpass-api.de/**', overpassMock);
  await context.route('https://overpass.private.coffee/**', overpassMock);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console.error: ${m.text()}`);
  });
  const qs = [sw ? '' : 'nosw', query].filter(Boolean).join('&');
  await page.goto(`${base}index.html${qs ? `?${qs}` : ''}`);
  const close = async () => {
    await browser.close();
    server.close();
  };
  return { browser, context, page, errors, calls, state, base, close };
}

const appState = (page) => page.evaluate(() => window.__outrun.machine.current);

async function waitForState(page, name, timeout = 15000) {
  await page.waitForFunction((n) => window.__outrun && window.__outrun.machine.current === n, name, { timeout });
}

/** Search for `query`, pick the first result and press START. */
async function startTrip(page, query) {
  await page.click('#btn-set-destination');
  await page.fill('#search-input', query);
  await page.waitForSelector('#search-results .result', { timeout: 10000 });
  await page.click('#search-results .result >> nth=0');
  await page.waitForFunction(() => !document.getElementById('btn-start').disabled && document.getElementById('confirm-stats').textContent, null, { timeout: 15000 });
  await page.click('#btn-start');
  await waitForState(page, 'NAVIGATING');
}

/** Points every `step` metres along an OSRM fixture route (for fake GPS). */
function routePoints(name, step) {
  const coords = JSON.parse(fixture(`osrm-${name}.json`)).routes[0].geometry.coordinates;
  const R = 6371008.8;
  const rad = (d) => (d * Math.PI) / 180;
  const dist = (a, b) => {
    const dLat = rad(b[1] - a[1]);
    const dLon = rad(b[0] - a[0]);
    const s = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[1])) * Math.cos(rad(b[1])) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(s));
  };
  const out = [];
  let along = 0;
  let next = 0;
  for (let i = 0; i < coords.length - 1; i++) {
    const d = dist(coords[i], coords[i + 1]);
    while (next <= along + d) {
      const t = d > 0 ? (next - along) / d : 0;
      out.push({
        lat: coords[i][1] + (coords[i + 1][1] - coords[i][1]) * t,
        lon: coords[i][0] + (coords[i + 1][0] - coords[i][0]) * t,
        along: next,
      });
      next += step;
    }
    along += d;
  }
  return out;
}

function assert(cond, message) {
  if (!cond) throw new Error(`ASSERTION FAILED: ${message}`);
}

module.exports = {
  startServer, syntheticCity, openApp, appState, waitForState, startTrip, routePoints, assert };
