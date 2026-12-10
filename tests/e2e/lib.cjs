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

const fixture = (name) => fs.readFileSync(path.join(ROOT, 'tests', 'fixtures', name), 'utf8');

/**
 * Opens the app. Options:
 *   demo        start in demo mode (default true)
 *   route       'valby' | 'roskilde' : which recorded OSRM answer to serve
 *   geolocation {lat, lon} : grant GPS and put the fake device here
 *   sw          keep the service worker (default false: adds ?nosw)
 */
async function openApp({ demo = true, route = 'valby', geolocation = null, sw = false, query = '' } = {}) {
  const { server, base } = await startServer();
  const browser = await chromium.launch();
  const context = await browser.newContext({
    viewport: { width: 914, height: 411 },
    deviceScaleFactor: 1,
    hasTouch: true,
    isMobile: true,
    ...(geolocation ? { geolocation: { latitude: geolocation.lat, longitude: geolocation.lon, accuracy: 8 }, permissions: ['geolocation'] } : {}),
  });
  if (demo) {
    await context.addInitScript(() => {
      if (!localStorage.getItem('outrun.settings')) localStorage.setItem('outrun.settings', JSON.stringify({ demo: true }));
    });
  }
  const calls = { routing: 0, search: 0 };
  const state = { route };
  await context.route('https://routing.openstreetmap.de/**', (r) => {
    calls.routing++;
    r.fulfill({ status: 200, contentType: 'application/json', body: fixture(`osrm-${state.route}.json`) });
  });
  await context.route('https://photon.komoot.io/**', (r) => {
    calls.search++;
    const q = new URL(r.request().url()).searchParams.get('q') || '';
    const name = /roskilde/i.test(q) ? 'photon-roskilde.json' : 'photon-valby.json';
    r.fulfill({ status: 200, contentType: 'application/json', body: fixture(name) });
  });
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

module.exports = { openApp, appState, waitForState, startTrip, routePoints, assert };
