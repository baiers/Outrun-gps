#!/usr/bin/env node
/*
 * trip-replay.cjs
 * ---------------
 * Plays a recorded drive (Settings → Optag ture) back through the app in a
 * headless browser and photographs the screen around chosen moments, so a
 * problem from the report (tools/trip.mjs) can be seen as the driver saw it.
 *
 *   NODE_PATH=$(npm root -g) node tools/trip-replay.cjs FILE [--at HH:MM:SS ...]
 *       [--before 45] [--span 6] [--step 0.5] [--lead S] [--out DIR] [--cache DIR] [--photo] [--aerial]
 *
 * Without --at it takes the problems the report finds (at most 6).
 * For each moment the app starts `before` seconds earlier with the settings,
 * the route and the GPS lead it had then, and gets the recorded GPS
 * readings (with their age) and motion sensor at the recorded times. It
 * takes a picture every `step` seconds for `span` seconds around the
 * moment, and puts them on one sheet: DIR/HHMMSS.png. DIR/HHMMSS.json has
 * the app's state at each picture. With --photo, DIR/HHMMSS-photo.png has
 * the app's picture at the moment next to a free street photo (Panoramax,
 * or Mapillary when its token is set up) from the same place, turned the
 * same way with the same lens (tools/street-photo.py). With --aerial,
 * DIR/HHMMSS-aerial.png has it next to an aerial photo turned the car's way,
 * with the app's car, the raw GPS readings and the route drawn on top
 * (tools/aerial.py).
 *
 * The app is today's code, not the version that drove: the point is to see
 * whether a problem is still there. Map data comes from the OpenStreetMap
 * API (cached in --cache, default the system temp folder), routes from the
 * recording, or the routing server when the app asks for one it never did.
 */

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const { execFileSync } = require('node:child_process');
const { chromium } = require('playwright');
const { startServer } = require('../tests/e2e/lib.cjs');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function args(argv) {
  const out = { file: null, at: [], before: 45, span: 6, step: 0.5, out: null, cache: path.join(os.tmpdir(), 'outrun-osm-cache') };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--at') out.at.push(argv[++i]);
    else if (a === '--photo') out.photo = true;
    else if (a === '--aerial') out.aerial = true;
    else if (a.startsWith('--')) out[a.slice(2)] = /^\d/.test(argv[i + 1]) ? Number(argv[++i]) : argv[++i];
    else out.file = a;
  }
  return out;
}

function readJson(file) {
  let buf = fs.readFileSync(file);
  if (buf[0] === 0x1f && buf[1] === 0x8b) buf = zlib.gunzipSync(buf);
  return JSON.parse(buf.toString('utf8'));
}

/** HH:MM:SS on the trip's own clock to wall time (ms). */
function wallOf(trip, hms) {
  const tz = (trip.meta && trip.meta.tz) || 0;
  const [h, m, s] = hms.split(':').map(Number);
  const localStart = trip.start - tz * 60000;
  const day = Math.floor(localStart / 86400000) * 86400000;
  let w = day + ((h * 60 + m) * 60 + (s || 0)) * 1000 + tz * 60000;
  if (w < trip.start - 43200000) w += 86400000;
  return w;
}

/** Settings, route, destination and GPS lead in effect at wall time w. */
function situationAt(trip, w) {
  const settings = { ...((trip.meta && trip.meta.settings) || {}) };
  let nav = null;
  let lastRoute = null;
  for (const e of trip.events) {
    if (e.w > w) break;
    if (e.type === 'set') settings[e.data[0]] = e.data[1];
    if (e.type === 'osrm' && e.data[0].json) lastRoute = e.data[0].json;
    if (e.type === 'nav') {
      const [kind, d] = e.data;
      if (kind === 'start') nav = { destination: d.destination, json: d.resumed ? null : lastRoute, route: d.resumed ? d.route : null };
      else if (kind === 'reroute' && nav) nav = { ...nav, json: lastRoute, route: null };
      else if (kind === 'stop' || kind === 'arrive') nav = null;
    }
  }
  const st = trip.states.filter((s) => s.w <= w).pop();
  return { settings, nav, lead: st ? st.lead : 0 };
}

/** Overpass for the app, answered from the OpenStreetMap API (cached on disk). */
function overpassFromOsmApi(cacheDir) {
  fs.mkdirSync(cacheDir, { recursive: true });
  const get = async (box) => {
    const [s, w, n, e] = box;
    const file = path.join(cacheDir, `${box.join('_')}.json`);
    if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf8'));
    const res = await fetch(`https://api.openstreetmap.org/api/0.6/map.json?bbox=${w},${s},${e},${n}`, {
      headers: { 'User-Agent': 'outrun-gps trip replay (development)' },
    });
    if (!res.ok) throw new Error(`OSM API ${res.status}`);
    const json = await res.json();
    // Only what the app reads.
    const elements = json.elements.map((x) => {
      const { type, id, lat, lon, nodes, members, tags } = x;
      return { type, id, lat, lon, nodes, members, tags };
    });
    fs.writeFileSync(file, JSON.stringify(elements));
    return elements;
  };
  return async (route) => {
    try {
      const body = route.request().postData() || '';
      const query = decodeURIComponent(body.replace(/^data=/, '').replace(/\+/g, ' '));
      const boxes = [...query.matchAll(/\((-?\d+\.\d+),(-?\d+\.\d+),(-?\d+\.\d+),(-?\d+\.\d+)\)/g)].map((m) => m.slice(1).map(Number));
      const seen = new Set();
      const elements = [];
      for (const box of boxes) {
        for (const x of await get(box)) {
          const key = `${x.type}${x.id}`;
          if (seen.has(key)) continue;
          seen.add(key);
          elements.push(x);
        }
      }
      await route.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify({ elements }) });
    } catch (err) {
      console.log(`  map: ${err.message}`);
      await route.fulfill({ status: 504, body: 'busy' }).catch(() => {});
    }
  };
}

/** Routes the trip got, by where they started; anything else from the real server. */
function routesFromTrip(trip) {
  const answers = trip.events.filter((e) => e.type === 'osrm' && e.data[0].json).map((e) => e.data[0]);
  return async (route) => {
    const m = /driving\/(-?[\d.]+),(-?[\d.]+);(-?[\d.]+),(-?[\d.]+)/.exec(route.request().url());
    if (m) {
      const [lon, lat, tlon, tlat] = m.slice(1).map(Number);
      const near = answers.find((a) => Math.abs(a.from[0] - lat) < 0.0006 && Math.abs(a.from[1] - lon) < 0.001
        && Math.abs(a.to[0] - tlat) < 1e-4 && Math.abs(a.to[1] - tlon) < 1e-4);
      if (near) {
        await route.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(near.json) });
        return;
      }
    }
    await route.continue();
  };
}

/** In the page: a GPS and a motion sensor the replay feeds. */
function fakeSensors() {
  const watchers = new Map();
  let id = 0;
  const geo = {
    watchPosition(ok) {
      watchers.set(++id, ok);
      return id;
    },
    clearWatch(i) {
      watchers.delete(i);
    },
    getCurrentPosition(ok) {
      if (window.__lastPos) ok(window.__lastPos);
    },
  };
  Object.defineProperty(navigator, 'geolocation', { get: () => geo, configurable: true });
  window.__feed = (list) => {
    for (const e of list) {
      setTimeout(() => {
        if (e.k === 'f') {
          const pos = {
            coords: { latitude: e.lat, longitude: e.lon, accuracy: e.acc, speed: e.speed, heading: e.heading, altitude: null, altitudeAccuracy: null },
            timestamp: Date.now() - (e.age || 0),
          };
          window.__lastPos = pos;
          for (const cb of watchers.values()) cb(pos);
        } else {
          window.dispatchEvent(new DeviceMotionEvent('devicemotion', {
            accelerationIncludingGravity: e.g,
            rotationRate: e.r,
            interval: 100,
          }));
        }
      }, e.at);
    }
  };
}

async function replayMoment(trip, normalizeOsrm, opt, hms, server) {
  const W = wallOf(trip, hms);
  const from = W - (opt.span / 2) * 1000;
  const to = W + (opt.span / 2) * 1000;
  // The app reroutes and arrives by itself, but only the driver starts or
  // stops a route: when that happened in the lead-up, start just after it.
  let S = W - opt.before * 1000;
  const tapped = trip.events.filter((e) => e.type === 'nav' && ['start', 'stop'].includes(e.data[0]) && e.w > S && e.w < from).pop();
  if (tapped) {
    S = tapped.w + 1;
    console.log(`  the route was ${tapped.data[0] === 'start' ? 'started' : 'stopped'} at ${trip.clock(tapped.w)}: playing from there`);
  }
  const sit = situationAt(trip, S);
  const screen = (trip.meta && trip.meta.screen) || [914, 411, 1];
  const browser = await chromium.launch();
  const context = await browser.newContext({
    viewport: { width: screen[0], height: screen[1] },
    deviceScaleFactor: 1,
    hasTouch: true,
    isMobile: true,
    permissions: ['geolocation', 'accelerometer', 'gyroscope'],
  });
  const settings = { ...sit.settings, demo: false, record: false, showFps: true };
  const seed = {
    'outrun.settings': JSON.stringify(settings),
    'outrun.gpsLead.v2': JSON.stringify(opt.lead != null ? opt.lead : sit.lead || 0),
  };
  if (sit.nav) {
    const route = sit.nav.route || (sit.nav.json ? normalizeOsrm(sit.nav.json) : null);
    if (route) seed['outrun.activeRoute'] = JSON.stringify({ route, destination: sit.nav.destination, savedAt: Date.now() });
  }
  await context.addInitScript((items) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    for (const [k, v] of Object.entries(items)) localStorage.setItem(k, v);
  }, seed);
  await context.addInitScript(fakeSensors);
  await context.route('https://routing.openstreetmap.de/**', routesFromTrip(trip));
  await context.route('https://photon.komoot.io/**', (r) => r.abort());
  const overpass = overpassFromOsmApi(opt.cache);
  await context.route('https://overpass-api.de/**', overpass);
  await context.route('https://overpass.private.coffee/**', overpass);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  // The sky as it was then (the realtime theme follows the clock).
  await page.goto(`${server.base}index.html?nosw&clock=${encodeURIComponent(new Date(S).toISOString())}`);
  await page.waitForFunction(() => window.__outrun && ['HOME', 'NAVIGATING'].includes(window.__outrun.machine.current), null, { timeout: 20000 });

  // The recorded sensors from S on, at their recorded times.
  const list = [];
  for (const f of trip.fixes) if (f.w >= S && f.w <= to + 1000) list.push({ k: 'f', at: f.w - S, ...f });
  for (const m of trip.motion) if (m.w >= S && m.w <= to + 1000) list.push({ k: 'm', at: m.w - S, g: m.g, r: m.r });
  const t0 = Date.now();
  await page.evaluate((l) => window.__feed(l), list);

  const stamp = hms.replace(/:/g, '');
  const frames = [];
  for (let w = from, i = 0; w <= to + 1; w += opt.step * 1000, i++) {
    const wait = t0 + (w - S) - Date.now();
    if (wait > 0) await sleep(wait);
    const file = path.join(opt.out, `${stamp}-${String(i).padStart(2, '0')}.png`);
    await page.screenshot({ path: file });
    const state = await page.evaluate(() => {
      const o = window.__outrun;
      const p = o.world && o.pose.ready && o.world.proj ? o.world.proj.toLatLon(o.pose.x, o.pose.y) : null;
      return {
        state: o.machine.current,
        along: o.app.smoother.position,
        lead: o.app.smoother.lead,
        offRoute: !!(o.app.nav && o.app.nav.offRoute),
        car: p,
        heading: o.pose.heading,
        mapUnderCar: p ? o.world.hasTileAt(p.lat, p.lon) : null,
        tiles: o.world ? o.world.loaded.size : 0,
      };
    });
    frames.push({ clock: trip.clock(w), file, ...state });
  }
  await browser.close();
  fs.writeFileSync(path.join(opt.out, `${stamp}.json`), JSON.stringify({ moment: hms, settings, nav: !!sit.nav, frames, errors }, null, 1));
  // One sheet with all the pictures, labelled with the trip's clock.
  const sheet = path.join(opt.out, `${stamp}.png`);
  execFileSync('python3', ['-I', path.join(__dirname, 'contact-sheet.py'), sheet, ...frames.flatMap((f) => [f.file, f.clock])]);
  // The picture at the moment itself is kept (for the comparisons).
  const mid = frames[Math.floor(frames.length / 2)];
  const appPic = path.join(opt.out, `${stamp}-app.png`);
  fs.copyFileSync(mid.file, appPic);
  for (const f of frames) fs.unlinkSync(f.file);
  const where = mid.car ? ['--lat', String(mid.car.lat), '--lon', String(mid.car.lon), '--heading', String(mid.heading)] : null;
  const compare = (tool, out, extra) => {
    try {
      const said = execFileSync('python3', ['-I', path.join(__dirname, tool), ...where, '--app', appPic, '--label', hms, '--out', out, ...extra]).toString().trim();
      console.log(`  ${said}`);
      return out;
    } catch (err) {
      console.log(`  ${tool} failed: ${String(err.stderr || err.message).trim()}`);
      return null;
    }
  };
  const photo = opt.photo && where ? compare('street-photo.py', path.join(opt.out, `${stamp}-photo.png`), ['--camera', settings.camera || 'medium']) : null;
  let aerial = null;
  if (opt.aerial && where) {
    const overlay = path.join(opt.out, `${stamp}-aerial.json`);
    fs.writeFileSync(overlay, JSON.stringify(aerialOverlay(trip, normalizeOsrm, W, from, to, frames, mid)));
    aerial = compare('aerial.py', path.join(opt.out, `${stamp}-aerial.png`), ['--overlay', overlay]);
  }
  return { sheet, frames, errors, photo, aerial };
}

/** What the aerial photo shows on top: the app's car, the raw GPS and the route at the moment. */
function aerialOverlay(trip, normalizeOsrm, W, from, to, frames, mid) {
  const gps = trip.fixes.filter((f) => f.w >= from - 3000 && f.w <= to + 1000)
    .map((f) => ({ lat: f.lat, lon: f.lon, acc: f.acc, dt: (f.w - W) / 1000, ok: f.ok }));
  const nav = situationAt(trip, W).nav;
  const route = nav && (nav.route || (nav.json ? normalizeOsrm(nav.json) : null));
  const near = (lon, lat) => Math.hypot((lat - mid.car.lat) * 111320, (lon - mid.car.lon) * 111320 * Math.cos((lat * Math.PI) / 180)) < 150;
  return {
    car: { lat: mid.car.lat, lon: mid.car.lon, heading: mid.heading },
    carPath: frames.filter((f) => f.car).map((f) => [f.car.lat, f.car.lon]),
    gps,
    route: route ? route.geometry.filter(([lon, lat]) => near(lon, lat)) : [],
  };
}

module.exports = { overpassFromOsmApi, routesFromTrip, fakeSensors };

if (require.main === module) (async () => {
  const opt = args(process.argv.slice(2));
  if (!opt.file) {
    console.log('usage: NODE_PATH=$(npm root -g) node tools/trip-replay.cjs FILE [--at HH:MM:SS ...] [--before 45] [--span 6] [--step 0.5] [--out DIR] [--photo] [--aerial]');
    process.exit(1);
  }
  const { loadTrip, analyse } = await import('./trip-analyse.mjs');
  const { normalizeOsrm } = await import('../js/routing.js');
  const trip = loadTrip(readJson(opt.file));
  opt.out = opt.out || path.join(path.dirname(path.resolve(opt.file)), 'replay');
  fs.mkdirSync(opt.out, { recursive: true });
  if (!opt.at.length) {
    const a = analyse(trip);
    const moments = [
      ...a.turns.filter((t) => t.screenLate != null && t.screenLate > 0.7).map((t) => t.w),
      ...a.map.missing.map((m) => m.from + 2000),
      ...a.offs.map((o) => o.w),
    ].sort((x, y) => x - y);
    opt.at = [...new Set(moments.map((w) => trip.clock(w)))].slice(0, 6);
    if (!opt.at.length) console.log('No problems found; give moments with --at HH:MM:SS');
  }
  const server = await startServer();
  try {
    for (const hms of opt.at) {
      console.log(`${hms}: playing ${opt.before} s up to it...`);
      const r = await replayMoment(trip, normalizeOsrm, opt, hms, server);
      const mid = r.frames[Math.floor(r.frames.length / 2)];
      console.log(`  ${r.sheet} (${mid.state}, ${mid.tiles} tiles, map under car: ${mid.mapUnderCar}, lead ${mid.lead.toFixed(2)} s${r.errors.length ? `, errors: ${r.errors.join(' | ')}` : ''})`);
    }
  } finally {
    server.server.close();
  }
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
