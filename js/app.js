/*
 * app.js
 * ------
 * The conductor. Boots the app, runs the main loop and connects the parts:
 *
 *   GPS (gps.js) ──fix──▶ route tracking (routing.js) ──position──▶ road (road.js)
 *        │                         │                                 │
 *        └──speed────────▶ car motion, brake lights          renderer.js draws
 *                                  │
 *                       HUD text (hud.js) and screens (screens.js)
 *
 * Which screen is visible is decided by the state machine (state.js).
 *
 * The 3D world (world/*.js) is built from OpenStreetMap around the car.
 * Three ways the car moves through it:
 *   attract   before GPS is allowed: drives the demo route by itself
 *   free      no destination: follows the GPS, in the right lane of the
 *             nearest road
 *   route     navigating: on the route, in the right lane
 * (Without WebGL the classic pseudo-3D road of version 1.0 is used, with
 * the same three modes.)
 */

import { ARROW, DEMO, GPS, MOTION_SENSOR, NAV, RECORDER, ROAD, THEMES } from './config.js';
import { Renderer } from './renderer.js';
import { WorldManager } from './world/world.js';
import { CarPose, forwardOf } from './world/pose.js';
import { CarMotion } from './carmotion.js';
import { MotionSensor } from './motionsensor.js';
import { CornerSync } from './cornersync.js';
import { Recorder, round, saveFile, trace } from './recorder.js';
import { Hud } from './hud.js';
import { Screens } from './screens.js';
import { STATES, createStateMachine, createStore, sanitizeSettings } from './state.js';
import { DemoGps, GpsService, queryPermission } from './gps.js';
import { createGeocoder } from './geocode.js';
import { ProgressSmoother, RouteTracker, fetchRoute, nextManeuver, prepareRoute, remaining } from './routing.js';
import { describeStep, isTurn } from './instructions.js';
import { realtimeTheme } from './sun.js';
import {
  ConstantCurveSource,
  RouteCurveSource,
  SyntheticCurveSource,
  compressCurve,
  curvatureToCurve,
} from './road.js';
import { WakeLock } from './wakelock.js';
import { approach, clamp, debounce, haversine, log, toRad, wrapDeg } from './utils.js';

// ===========================================================================
// The parts
// ===========================================================================

const store = createStore();
const machine = createStateMachine();
let settings = store.loadSettings();

const renderer = new Renderer(
  document.getElementById('sky'),
  document.getElementById('scene'),
  document.getElementById('car'),
);
// The 3D world (null when WebGL is missing and the classic road is used).
const world = renderer.mode === 'gl' ? new WorldManager(renderer.world) : null;
const pose = new CarPose();
const carMotion = new CarMotion();
const motionSensor = new MotionSensor();
const cornerSync = new CornerSync();
const recorder = new Recorder();
const hud = new Hud();
const wakeLock = new WakeLock();
const geocoder = createGeocoder(store.storage);
const realGps = new GpsService();
const demoGps = new DemoGps();

/** Everything that changes while the app runs. */
const app = {
  gps: settings.demo ? demoGps : realGps, // the active position source
  gpsStatus: 'off',
  fix: null, // last accepted GPS fix
  fixAge: null, // seconds from measuring it to receiving it (diagnostics)
  recordedAt: 0, // performance.now() of the last recorded state
  fixAt: 0, // performance.now() of that fix
  online: navigator.onLine,
  permission: 'unknown',

  smoother: new ProgressSmoother(),
  free: { source: new ConstantCurveSource(), target: 0, prev: null },
  attract: { source: new SyntheticCurveSource(), position: 0 },
  nav: null, // see startNavigation()
  pending: null, // destination being confirmed: { destination, prepared, status }
  demoRoute: null, // prepared demo route (Odense)

  brakeUntil: 0,
  controlsUntil: 0,
  sensorWarned: false, // told the user the motion sensor does not answer
  lastMovingAt: 0,
  pressTimer: null,

  search: { seq: 0, abort: null },

  lastFrame: 0,
  fpsFrames: 0,
  fpsSince: 0,
  fps: 0,
  lastSlowCheck: 0,
  crashed: false,
  rafId: 0,
  updateReady: false,

  themeKey: '', // the palette on screen (realtime: changes with the sun)
  themeCheckAt: 0,
  // Test aid: ?clock=2026-06-21T21:30 runs the app's clock from that time
  // (only the realtime sky uses it).
  clockOffset: clockOffsetFromUrl(),
};
// How late this phone's GPS is, learnt on earlier trips (cornersync.js).
app.smoother.lead = store.loadGpsLead();
// The order this phone's gyroscope sends its axes in, learnt while driving.
motionSensor.setAxes(store.loadGyroAxes() || undefined);
motionSensor.onAxes = (order) => {
  store.saveGyroAxes(order);
  // The lead was learnt from the gyroscope read in the wrong order.
  app.smoother.lead = 0;
  store.saveGpsLead(0);
  trace.add('axes', order);
  log.info(`gyroscope axes: ${order}`);
};

function clockOffsetFromUrl() {
  const m = /[?&]clock=([^&]+)/.exec(location.search);
  const t = m ? Date.parse(decodeURIComponent(m[1])) : NaN;
  return Number.isFinite(t) ? t - Date.now() : 0;
}

// ===========================================================================
// Screens and their buttons
// ===========================================================================

const screens = new Screens({
  onGrant: () => {
    app.gps = realGps;
    realGps.start(); // triggers the browser's permission prompt
  },
  onDemo: () => {
    changeSetting('demo', true);
    if (machine.current === STATES.PERMISSIONS) machine.go(STATES.HOME);
  },
  onSetDestination: () => machine.go(STATES.SEARCH),
  onOpenSettings: () => machine.go(STATES.SETTINGS),
  onStopPressed: () => screens.showStop(true),
  onStopYes: () => {
    screens.showStop(false);
    stopNavigation();
    machine.go(STATES.HOME);
  },
  onStopNo: () => screens.showStop(false),
  onSearchBack: () => machine.go(STATES.HOME),
  onSearchInput: (q, immediate) => (immediate ? runSearch(q) : debouncedSearch(q)),
  onPickPlace: (place) => {
    app.pending = { destination: place, prepared: null, status: 'loading' };
    machine.go(STATES.CONFIRM);
    requestRoute();
  },
  onStart: () => {
    const p = app.pending;
    if (p && p.prepared) startNavigation(p.prepared, p.destination);
    else requestRoute();
  },
  onConfirmBack: () => machine.go(STATES.SEARCH),
  onSettingChange: (key, value) => changeSetting(key, value),
  onRecordSave: () => saveRecording(),
  onRecordClear: () => {
    recorder.clear().then(() => {
      screens.toast('Optagelsen er slettet');
      showRecorded();
    }, () => screens.toast('Kunne ikke slette optagelsen'));
  },
  onClearCache: () => {
    store.clearCaches();
    if (world) world.clearCache();
    screens.toast('Cache, kortdata og søgehistorik ryddet');
  },
  onSettingsBack: () => machine.go(app.nav ? STATES.NAVIGATING : STATES.HOME),
  onArrivedOk: () => machine.go(STATES.HOME),
  onRestart: () => location.reload(),
});

// ===========================================================================
// Settings and themes
// ===========================================================================

function applyTheme(name) {
  let theme = THEMES[name] || THEMES.sunset;
  let key = THEMES[name] ? name : 'sunset';
  let sun = null;
  if (theme.realtime) {
    // Colours and sun from the real sun where the car is.
    const where = sunPlace();
    const rt = realtimeTheme(new Date(Date.now() + app.clockOffset), where.lat, where.lon);
    ({ key, theme, sun } = rt);
  }
  renderer.setSun(sun);
  if (key === app.themeKey) return;
  app.themeKey = key;
  const root = document.documentElement.style;
  root.setProperty('--accent', theme.accent);
  root.setProperty('--text', theme.text);
  root.setProperty('--panel', theme.panel);
  root.setProperty('--sky-top', theme.sky[0]);
  root.setProperty('--sky-mid', theme.sky[1]);
  root.setProperty('--sky-bottom', theme.sky[2]);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme.themeColor);
  renderer.setTheme(key, theme);
  hud.setTheme(theme);
  screens.setAccent(theme.accent);
}

/**
 * One line for test drives, next to the FPS counter: how old the GPS fix
 * was when it arrived, the GPS lead learnt in corners, and the map: tiles
 * waiting, how long the last download took and why it failed.
 */
function diagnostics() {
  const parts = [];
  if (app.fixAge != null) parts.push(`GPS ${app.fixAge.toFixed(1)}s`);
  parts.push(`forud ${app.smoother.lead.toFixed(1)}s`);
  if (world) {
    let map = `kort ${world.waiting || 0}`;
    if (world.net) map += ` ${(world.net.ms / 1000).toFixed(1)}s${world.net.error ? ` ${world.net.ahead ? 'forud ' : ''}${world.net.error}` : ''}`;
    parts.push(map);
  }
  return parts.join(' · ');
}

/** The gyroscope's turn rate (rad/s, + = right) when it turns the car, else null. */
function sensorYawNow() {
  return settings.turnSource === 'phone' && !settings.demo ? motionSensor.current() : null;
}

/**
 * With the gyroscope on a route: the car into the corner it is really in,
 * and once per corner, learn how late the GPS is (cornersync.js).
 */
function syncCorner(dt, now, along) {
  const fix = app.fix;
  const gpsHeading = fix && fix.speed > GPS.minSpeedForHeading && Number.isFinite(fix.heading) ? fix.heading : null;
  const sync = cornerSync.step(dt, sensorYawNow(), (a) => world.path.headingAt(a), along, app.smoother.speed, gpsHeading);
  if (!sync) return;
  // Shown past the corner: not moved back, only the lead is learnt down.
  if (!sync.behind) app.smoother.atLeast(sync.target);
  if (sync.learn) {
    const lead = app.smoother.learnLead(sync.target, now);
    store.saveGpsLead(lead);
    trace.add('corner', round.r1(along), round.r1(sync.target), round.r2(lead));
    log.info(`Corner: the car was ${(sync.target - along).toFixed(1)} m on from the screen; GPS lead now ${lead.toFixed(2)} s`);
  }
}

// ===========================================================================
// Trip recorder (recorder.js)
// ===========================================================================

/** Starts or stops the recorder to match the setting. */
function updateRecorder() {
  if (settings.record && !recorder.on) {
    recorder.start({
      ua: navigator.userAgent,
      screen: [window.innerWidth, window.innerHeight, window.devicePixelRatio],
      tz: new Date().getTimezoneOffset(),
      settings,
      gpsLead: app.smoother.lead,
      wall: new Date().toISOString(),
    });
  } else if (!settings.record && recorder.on) {
    recorder.stop();
  }
}

/**
 * The app's own state, RECORDER.stateMs apart: screen, metres along the
 * route the car is shown at, its speed, the GPS lead, off route, the car
 * on screen (lat, lon, heading, turn frame, lean), the gyroscope's turn rate
 * when it turns the car, frame rate, and the map (tiles waiting, tiles on
 * the GPU, map under the car 1/0).
 */
function recordState(state, position, speed, motion, sensorYaw, onRoute) {
  const ll = world && world.proj && pose.ready ? world.proj.toLatLon(pose.x, pose.y) : null;
  recorder.add('st', state, onRoute ? round.r1(position) : null, round.r1(speed), round.r2(app.smoother.lead),
    app.nav && app.nav.offRoute ? 1 : 0,
    ll ? round.r6(ll.lat) : null, ll ? round.r6(ll.lon) : null, pose.ready ? Math.round(pose.heading) : null,
    motion.turn, motion.slide, round.r2(sensorYaw), Math.round(app.fps || 0),
    world ? world.waiting || 0 : null, world ? world.loaded.size : null,
    world && ll ? (world.hasTileAt(ll.lat, ll.lon) ? 1 : 0) : null);
}

/** "Gem optagelse": the newest hours as a file in Downloads. */
async function saveRecording() {
  try {
    const file = await recorder.file();
    saveFile(file);
    screens.toast(`Gemt som ${file.name} (${Math.max(1, Math.round(file.blob.size / 1024))} kB)`, 5000);
  } catch (err) {
    log.warn('could not save recording', err);
    screens.toast('Kunne ikke gemme optagelsen');
  }
}

/** Shows how much is recorded on the settings screen. */
function showRecorded() {
  recorder.summary().then(({ ms }) => screens.showRecorded(ms), () => screens.showRecorded(0));
}

/** Where we are, for the realtime sky: GPS, else the car in the world, else the demo start. */
function sunPlace() {
  if (app.fix) return app.fix;
  if (world && world.proj && pose.ready) return world.proj.toLatLon(pose.x, pose.y);
  return DEMO.start;
}

function changeSetting(key, value) {
  const before = settings;
  settings = sanitizeSettings({ ...settings, [key]: value });
  store.saveSettings(settings);
  trace.add('set', key, settings[key]);
  if (settings.record !== before.record) {
    updateRecorder();
    // iOS gives the motion sensor only after asking, from a tap (this one).
    if (settings.record) MotionSensor.requestPermission();
  }
  if (settings.theme !== before.theme) applyTheme(settings.theme);
  if (settings.demo !== before.demo) switchGpsSource();
  if (settings.camera !== before.camera) renderer.setCamera(settings.camera);
  if (settings.routeStyle !== before.routeStyle) renderer.setRouteStyle(settings.routeStyle);
  if (settings.curbs !== before.curbs) renderer.setCurbStyle(settings.curbs);
  if (settings.turnSource !== before.turnSource && settings.turnSource === 'phone') {
    app.sensorWarned = false;
    // iOS asks for access, and only from a tap: this runs inside the tap.
    MotionSensor.requestPermission().then((ok) => {
      if (ok || settings.turnSource !== 'phone') return;
      screens.toast('Ingen adgang til telefonens bevægelsessensor. Bilen drejer efter GPS.', 5000);
      changeSetting('turnSource', 'gps');
    });
  }
  if (settings.turnSource !== before.turnSource || settings.demo !== before.demo) ensureSensor();
  if (machine.current === STATES.SETTINGS) screens.renderSettings(settings);
}

/** Moves between the real GPS and the simulated one. */
function switchGpsSource() {
  app.gps.stop();
  app.gps = settings.demo ? demoGps : realGps;
  app.fix = null;
  app.free.prev = null;
  app.smoother.detach();
  if (settings.demo) {
    if (app.nav) demoGps.setPath(app.nav.prepared, app.smoother.position, false);
    else if (app.demoRoute) demoGps.setPath(app.demoRoute, 0, true);
  }
  ensureGps();
}

// ===========================================================================
// GPS
// ===========================================================================

/** Which states need position updates. */
function gpsWanted() {
  if (document.visibilityState !== 'visible' && !app.nav) return false;
  switch (machine.current) {
    case STATES.HOME:
    case STATES.SEARCH:
    case STATES.CONFIRM:
    case STATES.NAVIGATING:
    case STATES.ARRIVED:
    case STATES.SETTINGS:
      return true;
    default:
      return false;
  }
}

function ensureGps() {
  if (gpsWanted()) app.gps.start();
  else app.gps.stop();
  ensureSensor();
}

/** The phone's motion sensor runs only while it turns the car (not in demo mode). */
function ensureSensor() {
  if (gpsWanted() && settings.turnSource === 'phone' && !settings.demo) motionSensor.start();
  else motionSensor.stop();
}

for (const source of [realGps, demoGps]) {
  source.on('fix', (fix) => {
    if (source === app.gps) onFix(fix);
  });
  source.on('status', (status) => {
    if (source === app.gps) onGpsStatus(status);
  });
}

function onGpsStatus(status) {
  app.gpsStatus = status;
  if (status === 'denied') {
    app.permission = 'denied';
    if (machine.current === STATES.PERMISSIONS) screens.show('denied');
    else if (machine.current === STATES.HOME) machine.go(STATES.PERMISSIONS, { denied: true });
  }
  if (status === 'ok' && machine.current === STATES.PERMISSIONS) {
    app.permission = 'granted';
    machine.go(STATES.HOME);
  }
}

function onFix(fix) {
  const now = performance.now();
  // When the fix was measured, in this clock: by its own time stamp, as the
  // GPS hands it over a moment later (at most GPS.maxFixAgeMs, in case the
  // phone's clock is off).
  app.fixAge = (Date.now() - fix.timestamp) / 1000; // for the diagnostics line
  const measured = now - clamp(Date.now() - fix.timestamp, 0, GPS.maxFixAgeMs);
  app.fix = fix;
  app.fixAt = now;
  // Far from where the world started (another city): start a fresh world.
  if (world && world.setOrigin(fix.lat, fix.lon)) pose.reset();
  if (fix.speed > 1 && fix.decel > GPS.brakeDecel) app.brakeUntil = now + 900;
  if (fix.speed > 2) app.lastMovingAt = now;
  updateFreeCurve(fix);

  if (app.nav) navOnFix(fix, measured);
  else app.smoother.onFix(null, fix.speed, measured);

  // Waiting on the confirm screen for a first position?
  if (app.pending && app.pending.status === 'waiting' && machine.current === STATES.CONFIRM) requestRoute();
}

/** Free driving: bend the road the way the car is turning right now. */
function updateFreeCurve(fix) {
  const f = app.free;
  let target = 0;
  if (f.prev && fix.heading != null && f.prev.heading != null && fix.speed > GPS.minSpeedForHeading) {
    const dt = (fix.timestamp - f.prev.timestamp) / 1000;
    if (dt > 0 && dt < 4) {
      const yawRate = toRad(wrapDeg(fix.heading - f.prev.heading)) / dt; // rad/s
      const kappa = yawRate / Math.max(fix.speed, 3); // 1/radius
      target = compressCurve(curvatureToCurve(kappa));
    }
  }
  f.target = target;
  f.prev = fix;
}

/** Current position to start a route from. */
function startPosition() {
  if (settings.demo) return demoGps.currentPosition();
  if (app.fix && performance.now() - app.fixAt < 60000) return app.fix;
  return null;
}

// ===========================================================================
// Search and route confirmation
// ===========================================================================

async function runSearch(query) {
  debouncedSearch.cancel();
  const seq = ++app.search.seq;
  if (app.search.abort) app.search.abort.abort();
  const q = query.trim();
  if (q.length < 2) {
    const history = store.loadHistory();
    screens.setSearchResults(history, history.length ? 'Seneste' : '');
    screens.setSearchStatus('');
    return;
  }
  const controller = new AbortController();
  app.search.abort = controller;
  screens.setSearchStatus('SØGER...');
  try {
    const res = await geocoder.search(q, { near: startPosition(), signal: controller.signal });
    if (seq !== app.search.seq) return;
    screens.setSearchResults(res.places);
    if (!res.places.length) screens.setSearchStatus('Ingen resultater');
    else screens.setSearchStatus(res.stale ? 'Offline: viser gemte resultater' : '');
  } catch (err) {
    if (seq !== app.search.seq || err.kind === 'cancelled') return;
    screens.setSearchStatus(
      err.kind === 'offline' ? 'Ingen internetforbindelse' : 'Søgningen fejlede. Prøv igen.',
    );
  }
}
const debouncedSearch = debounce(runSearch, 400);

function routeErrorText(err) {
  switch (err && err.kind) {
    case 'offline':
      return 'Ingen internetforbindelse. Prøver igen om 30 sek.';
    case 'timeout':
      return 'Ruteserveren svarer ikke. Prøver igen om 30 sek.';
    case 'noroute':
      return 'Der blev ikke fundet en vej til destinationen.';
    default:
      return 'Kunne ikke beregne rute. Prøver igen om 30 sek.';
  }
}

async function requestRoute() {
  const pending = app.pending;
  if (!pending) return;
  clearTimeout(pending.retryTimer);
  const from = startPosition();
  const view = (status, extra = {}) => {
    pending.status = status;
    screens.setConfirm({ destination: pending.destination, status, units: settings.units, ...extra });
  };
  if (!from) {
    view('loading', {});
    pending.status = 'waiting';
    screens.setConfirm({ destination: pending.destination, status: 'error', message: 'Venter på GPS-position...', units: settings.units });
    return;
  }
  view('loading');
  try {
    const heading = settings.demo ? null : app.fix && app.fix.speed > 3 ? app.fix.heading : null;
    const route = await fetchRoute(from, pending.destination, { heading });
    if (app.pending !== pending) return;
    pending.prepared = prepareRoute(route);
    view('ready', { prepared: pending.prepared });
    // Start downloading the map along the route while you look at it.
    if (world) world.setRoute(pending.prepared);
  } catch (err) {
    if (app.pending !== pending) return;
    log.warn('route failed', err.kind || err.message);
    view('error', { message: routeErrorText(err) });
    if (err.kind !== 'noroute') {
      pending.retryTimer = setTimeout(() => {
        if (app.pending === pending && machine.current === STATES.CONFIRM && !pending.prepared) requestRoute();
      }, 30000);
    }
  }
}

// ===========================================================================
// Navigation
// ===========================================================================

function startNavigation(prepared, destination, { resumed = false } = {}) {
  app.nav = {
    prepared,
    destination,
    tracker: new RouteTracker(prepared),
    source: new RouteCurveSource(prepared.curves),
    goalSegment: Math.floor(prepared.length / ROAD.segmentMetres),
    offSince: 0,
    awaySince: 0, // heading away from the route since (Date.now())
    offRoute: false,
    rerouting: false,
    lastRerouteAt: 0,
    failures: 0,
  };
  app.pending = null;
  app.smoother.reset(0);
  if (world) {
    world.setRoute(prepared);
    world.setPrefetch(true); // the map for the road ahead, in the background
  }
  if (settings.demo) demoGps.setPath(prepared, 0, false);
  else if (app.fix) navOnFix(app.fix, performance.now());
  if (!store.saveActiveRoute(prepared.route, destination)) log.warn('could not save active route');
  if (!resumed) store.addToHistory(destination);
  // A resumed trip has no route answer in this session's recording: keep the route.
  trace.add('nav', 'start', { destination, resumed, length: Math.round(prepared.length), route: resumed ? prepared.route : undefined });
  machine.go(STATES.NAVIGATING);
}

function stopNavigation({ keepRoute = false } = {}) {
  if (app.nav) trace.add('nav', 'stop', { along: round.r1(app.smoother.position) });
  app.nav = null;
  app.smoother.detach();
  store.clearActiveRoute();
  if (world) world.setPrefetch(false);
  // After arriving the route stays visible (finish line) until HOME.
  if (world && !keepRoute) world.setRoute(null);
}

function navOnFix(fix, now) {
  const nav = app.nav;
  const { along, offDistance } = nav.tracker.update(fix);
  const limit = Math.max(NAV.offRouteDistance, (fix.accuracy || 0) * 1.5);
  if (offDistance > limit) nav.offSince = nav.offSince || Date.now();
  else nav.offSince = 0;
  // Clearly heading away from the route (another road at a junction):
  // sooner. The gyroscope knows first; the GPS heading is the check that
  // does not depend on the route.
  const routeBearing = nav.prepared.pointAt(along).bearing;
  const awayBy = (h) => h != null && routeBearing != null && Math.abs(wrapDeg(h - routeBearing)) > NAV.offRouteAngle;
  const gpsHeading = fix.speed > GPS.minSpeedForHeading ? fix.heading : null;
  const away = awayBy(cornerSync.heading) || awayBy(gpsHeading);
  const heading = awayBy(cornerSync.heading) ? cornerSync.heading : gpsHeading ?? cornerSync.heading;
  if (away && offDistance > Math.max(NAV.offRouteNear, fix.accuracy || 0)) nav.awaySince = nav.awaySince || Date.now();
  else nav.awaySince = 0;
  const wasOff = nav.offRoute;
  nav.offRoute =
    (nav.offSince > 0 && Date.now() - nav.offSince > NAV.offRouteTimeMs) ||
    (nav.awaySince > 0 && Date.now() - nav.awaySince > NAV.offRouteFastMs);
  if (nav.offRoute && !wasOff) {
    app.smoother.detach();
    trace.add('off', {
      fast: nav.awaySince > 0 && Date.now() - nav.awaySince > NAV.offRouteFastMs,
      distance: round.r1(offDistance),
      angle: heading != null && routeBearing != null ? Math.round(wrapDeg(heading - routeBearing)) : null,
      along: round.r1(along),
    });
  }
  app.smoother.onFix(nav.offRoute ? null : along, fix.speed, now);

  // Arrived when we reach the end of the route. The searched place itself
  // may lie away from the road (a park, a big building), so the route end
  // counts as well as the place.
  const pts = nav.prepared.pts;
  const toRouteEnd = haversine(fix, pts[pts.length - 1]);
  const toPlace = haversine(fix, nav.destination);
  const leftOnRoute = nav.prepared.length - along;
  if (
    toRouteEnd < NAV.arrivalRadius ||
    toPlace < NAV.arrivalRadius ||
    (!nav.offRoute && leftOnRoute < NAV.arrivalRadius)
  ) {
    arrive();
    return;
  }
  if (nav.offRoute && fix.speed > 1) maybeReroute(fix);
}

async function maybeReroute(fix) {
  const nav = app.nav;
  if (!nav || nav.rerouting) return;
  const wait = Math.min(60000, NAV.rerouteMinIntervalMs * 2 ** Math.min(nav.failures, 3));
  if (Date.now() - nav.lastRerouteAt < wait) return;
  if (!navigator.onLine) return;
  nav.rerouting = true;
  nav.lastRerouteAt = Date.now();
  try {
    const route = await fetchRoute(fix, nav.destination, { heading: fix.speed > 3 ? fix.heading : null });
    if (app.nav !== nav) return; // navigation ended while we waited
    const prepared = prepareRoute(route);
    nav.prepared = prepared;
    nav.tracker = new RouteTracker(prepared);
    nav.source = new RouteCurveSource(prepared.curves);
    nav.goalSegment = Math.floor(prepared.length / ROAD.segmentMetres);
    nav.offSince = 0;
    nav.awaySince = 0;
    nav.offRoute = false;
    nav.failures = 0;
    app.smoother.reset(0);
    if (world) world.setRoute(prepared);
    if (app.fix) navOnFix(app.fix, performance.now());
    store.saveActiveRoute(route, nav.destination);
    trace.add('nav', 'reroute', { length: Math.round(prepared.length) });
    screens.toast('Ny rute beregnet');
  } catch (err) {
    nav.failures++;
    trace.add('nav', 'reroute-failed', { error: String(err.kind || err.message) });
    log.warn('reroute failed', err.kind || err.message);
  } finally {
    nav.rerouting = false;
  }
}

function arrive() {
  trace.add('nav', 'arrive', {});
  const dest = app.nav ? app.nav.destination : null;
  const goal = app.nav ? app.nav.goalSegment : -1;
  stopNavigation({ keepRoute: true });
  app.arrivedGoal = goal;
  if (machine.go(STATES.ARRIVED)) screens.showArrived(dest ? dest.title : '');
}

// ===========================================================================
// State changes: what to show
// ===========================================================================

machine.on('change', ({ from, to, data }) => {
  trace.add('state', from, to);
  store.saveLastState(to);
  hud.setVisible(to !== STATES.BOOT && to !== STATES.ERROR && to !== STATES.PERMISSIONS);
  switch (to) {
    case STATES.PERMISSIONS:
      screens.show(data && data.denied ? 'denied' : 'permission');
      break;
    case STATES.HOME:
      screens.show(null);
      app.pending = null;
      app.arrivedGoal = -1;
      if (world && !app.nav) world.setRoute(null);
      if (app.updateReady) location.reload(); // a new version was installed meanwhile
      break;
    case STATES.SEARCH:
      screens.openSearch(store.loadHistory());
      if (world && !app.nav) world.setRoute(null); // back from a route preview
      break;
    case STATES.CONFIRM:
      // screens.setConfirm() is called by requestRoute()
      break;
    case STATES.NAVIGATING:
      screens.show(null);
      app.controlsUntil = 0;
      break;
    case STATES.SETTINGS:
      screens.renderSettings(settings);
      screens.show('settings');
      showRecorded();
      break;
    case STATES.ARRIVED:
      break;
    case STATES.ERROR:
      break;
    default:
      break;
  }
  ensureGps();
  updateWakeLock();
});

function updateWakeLock() {
  const state = machine.current;
  const moving = performance.now() - app.lastMovingAt < 2 * 60 * 1000 && app.lastMovingAt > 0;
  const want =
    !!app.nav ||
    state === STATES.ARRIVED ||
    (moving && (state === STATES.HOME || state === STATES.SEARCH || state === STATES.CONFIRM));
  wakeLock.wanted(want);
}

// ===========================================================================
// Main loop
// ===========================================================================

function frame(now) {
  app.rafId = requestAnimationFrame(frame);
  const minInterval = 1000 / settings.fps;
  if (app.lastFrame && now - app.lastFrame < minInterval - 2) return;
  const dt = app.lastFrame ? Math.min(0.1, (now - app.lastFrame) / 1000) : 1 / 60;
  app.lastFrame = now;
  try {
    tick(dt, now);
  } catch (err) {
    crash(err);
  }
}

function tick(dt, now) {
  const state = machine.current;

  // --- where is the car? ---
  // `position` is metres along the route (or a running counter), `source`
  // and `goalSegment` feed the classic road, `pose` the 3D world.
  let position;
  let source;
  let goalSegment = -1;
  let speed; // m/s used for the car's motion
  let focus = null; // where the world should load map tiles
  let onRoute = false; // the car is placed on the route this frame

  if (state === STATES.BOOT || state === STATES.PERMISSIONS || state === STATES.ERROR) {
    speed = DEMO.cruiseSpeed;
    app.attract.position += speed * dt;
    position = app.attract.position;
    source = app.attract.source;
    if (world && world.proj && app.demoRoute && !app.nav) {
      if (world.prepared !== app.demoRoute) world.setRoute(app.demoRoute);
      const along = position % app.demoRoute.length;
      pose.onRoute(world.path, along, dt);
      focus = { ...app.demoRoute.pointAt(along), along };
    }
  } else {
    app.free.source.curve = approach(app.free.source.curve, app.free.target, 1.5, dt);
    if (app.fix && now - app.fixAt > 4000) app.free.target = 0; // no news: straighten out
    position = app.smoother.step(dt, now);
    speed = Math.min(app.smoother.speed, GPS.maxAnimationSpeed);
    const nav = app.nav;
    if (nav && !nav.offRoute) {
      source = nav.source;
      goalSegment = nav.goalSegment;
    } else {
      source = app.free.source;
      if (state === STATES.ARRIVED) goalSegment = app.arrivedGoal ?? -1;
    }
    if (world && world.proj) {
      if (nav && !nav.offRoute && world.path && world.prepared === nav.prepared) {
        pose.onRoute(world.path, position, dt);
        syncCorner(dt, now, position);
        onRoute = true;
        focus = { ...nav.prepared.pointAt(position), along: position };
      } else {
        focus = freePose(now, dt);
        // Previewing a route on the confirm screen: load its first tiles.
        if (app.pending && app.pending.prepared && world.prepared === app.pending.prepared) focus.along = 0;
      }
    }
  }
  if (!onRoute) cornerSync.reset();
  if (world) world.update(now, focus, app.online);

  // --- the car: rolling tyres, bumps, leaning in corners ---
  const placed = world && pose.ready;
  // With "Bilens sving: Telefonen" the gyroscope says how fast the car
  // turns; without a fresh reading the heading on screen does.
  // The gyroscope's axis order is learnt only while really driving (GPS speed).
  motionSensor.moving = app.smoother.speed > MOTION_SENSOR.learnSpeed;
  const sensorYaw = sensorYawNow();
  const motion = carMotion.step(dt, speed, placed ? pose.heading : null, placed ? pose.cornerAhead : null, sensorYaw);
  if (!app.sensorWarned && motionSensor.silent()) {
    app.sensorWarned = true;
    screens.toast('Telefonens bevægelsessensor svarer ikke. Bilen drejer efter GPS.', 5000);
  }
  const braking = now < app.brakeUntil;

  const arrow = app.nav && !app.nav.offRoute && world && world.path && world.prepared === app.nav.prepared
    ? turnArrow(app.nav.prepared, position)
    : null;
  renderer.draw({ pose, arrow, legacy: { position, source, goalSegment } }, { ...motion, braking }, dt);
  hud.update(buildHudModel(state, position, now));
  if (recorder.on && now - app.recordedAt >= RECORDER.stateMs) {
    app.recordedAt = now;
    recordState(state, position, speed, motion, sensorYaw, onRoute);
  }

  // The realtime sky follows the sun: check now and then.
  if (settings.theme === 'realtime' && now - app.themeCheckAt > 15000) {
    app.themeCheckAt = now;
    applyTheme('realtime');
  }

  // --- frame rate bookkeeping, once a second ---
  app.fpsFrames++;
  if (!app.fpsSince) app.fpsSince = now;
  if (now - app.fpsSince >= 1000) {
    app.fps = (app.fpsFrames * 1000) / (now - app.fpsSince);
    app.fpsFrames = 0;
    app.fpsSince = now;
    if (document.visibilityState === 'visible') renderer.reportFps(app.fps, now);
    updateWakeLock();
  }
}

/**
 * Free driving in the 3D world: the car follows the GPS, predicted forward
 * between fixes, snapped into the right lane of a road going the same way.
 * Returns the focus for loading map tiles.
 */
function freePose(now, dt) {
  const fix = app.fix;
  if (!fix) {
    // No position yet: wait where the world starts.
    if (!pose.ready) pose.free(0, 0, 0, dt);
    const ll = world.proj.toLatLon(pose.x, pose.y);
    return { lat: ll.lat, lon: ll.lon, along: null };
  }
  const p = world.proj.fromLatLon(fix.lat, fix.lon);
  const heading = fix.heading != null && fix.speed > GPS.minSpeedForHeading ? fix.heading : pose.ready ? pose.heading : null;
  if (heading != null && fix.speed > 1) {
    const age = Math.min(now - app.fixAt, NAV.coastMs) / 1000;
    const f = forwardOf(heading);
    p.x += f.x * fix.speed * age;
    p.y += f.y * fix.speed * age;
  }
  pose.free(p.x, p.y, heading, dt, world.roads, fix.speed || 0);
  return { lat: fix.lat, lon: fix.lon, along: null };
}

/**
 * The next real turn within ARROW.showWithin metres, as a floating arrow
 * over its junction: { x, y, icon } in world metres, or null.
 */
function turnArrow(prepared, along) {
  const { steps, stepAlong } = prepared;
  for (let s = 1; s < steps.length; s++) {
    if (stepAlong[s] <= along + 1) continue;
    if (stepAlong[s] - along > ARROW.showWithin) return null;
    const step = steps[s];
    if (step.type === 'arrive') return null;
    if (!isTurn(step)) continue; // a new street name is not a turn
    const p = world.path.pointAt(stepAlong[s]);
    return { x: p.x, y: p.y, icon: describeStep(step).icon };
  }
  return null;
}

function buildHudModel(state, position, now) {
  const units = settings.units;
  const badges = [];
  if (settings.demo) badges.push({ text: 'DEMO', kind: 'info' });
  if (recorder.on) badges.push({ text: 'REC', kind: 'info' });
  else if (app.gpsStatus === 'searching' || app.gpsStatus === 'starting') {
    badges.push({ text: 'SØGER GPS...', kind: 'warn', pulse: true });
  } else if (app.gpsStatus === 'denied') badges.push({ text: 'GPS BLOKERET', kind: 'warn' });
  else if (app.gpsStatus === 'unsupported') badges.push({ text: 'INGEN GPS', kind: 'warn' });
  if (!app.online) badges.push({ text: 'OFFLINE', kind: 'warn' });
  if (world && world.proj && pose.ready && (state === STATES.HOME || state === STATES.NAVIGATING || state === STATES.ARRIVED)) {
    const here = world.proj.toLatLon(pose.x, pose.y);
    if (!world.hasTileAt(here.lat, here.lon)) {
      // Loading, or no map data at all (offline, or the map server keeps failing).
      const loading = app.online && world.state !== 'error';
      badges.push({ text: loading ? 'HENTER KORT...' : 'INGEN KORTDATA', kind: 'info', pulse: loading });
    }
  }

  const fixFresh = app.fix && now - app.fixAt < 5000;
  const model = {
    units,
    instruction: null,
    eta: null,
    speed: fixFresh ? app.fix.speed : null,
    badges,
    fps: settings.showFps ? app.fps : null,
    diagnostics: settings.showFps ? diagnostics() : null,
    showGear: state === STATES.HOME,
    showHomeButton: state === STATES.HOME,
    controlsVisible: false,
  };

  const nav = app.nav;
  if (nav && (state === STATES.NAVIGATING || state === STATES.SETTINGS)) {
    if (nav.offRoute) {
      model.instruction = {
        icon: 'uturn',
        distance: null,
        text: nav.rerouting || app.online ? 'Uden for ruten. Beregner ny rute...' : 'Uden for ruten. Ingen forbindelse.',
        exit: null,
        blink: false,
      };
      if (nav.rerouting) badges.push({ text: 'NY RUTE', kind: 'info', pulse: true });
    } else {
      const next = nextManeuver(nav.prepared, position);
      const d = describeStep(next.step);
      model.instruction = {
        icon: d.icon,
        distance: next.distance,
        text: d.text,
        exit: d.exit,
        blink: next.distance < NAV.blinkDistance,
      };
      const left = remaining(nav.prepared, position);
      model.eta = {
        remainingSeconds: left.seconds,
        remainingMetres: left.metres,
        arrival: new Date(Date.now() + left.seconds * 1000),
      };
    }
    model.controlsVisible = state === STATES.NAVIGATING && now < app.controlsUntil;
  }
  return model;
}

function crash(err) {
  if (app.crashed) return;
  app.crashed = true;
  trace.add('err', String((err && err.message) || err), String((err && err.stack) || '').slice(0, 2000));
  recorder.flush();
  log.error('crash', err);
  cancelAnimationFrame(app.rafId);
  try {
    machine.go(STATES.ERROR);
    screens.showError(err && err.message ? err.message : String(err));
  } catch (inner) {
    log.error('crash screen failed', inner);
  }
}

// ===========================================================================
// Input: tap shows the stop button, long press opens settings
// ===========================================================================

function setupInput() {
  const stage = document.getElementById('stage');
  stage.addEventListener('pointerdown', () => {
    tryLockLandscape();
    if (machine.current !== STATES.NAVIGATING) return;
    app.controlsUntil = performance.now() + 5000;
    clearTimeout(app.pressTimer);
    app.pressTimer = setTimeout(() => {
      if (machine.current === STATES.NAVIGATING) machine.go(STATES.SETTINGS);
    }, 800);
  });
  const cancelPress = () => clearTimeout(app.pressTimer);
  stage.addEventListener('pointerup', cancelPress);
  stage.addEventListener('pointercancel', cancelPress);
  stage.addEventListener('pointerleave', cancelPress);
}

let triedLock = false;
function tryLockLandscape() {
  if (triedLock) return;
  triedLock = true;
  try {
    const p = screen.orientation && screen.orientation.lock && screen.orientation.lock('landscape');
    if (p && p.catch) p.catch(() => {});
  } catch {
    /* not allowed outside fullscreen; the manifest handles installed apps */
  }
}

// ===========================================================================
// Boot
// ===========================================================================

async function loadDemoRoute() {
  try {
    const res = await fetch('assets/demo-route.json');
    app.demoRoute = prepareRoute(await res.json());
    if (!app.nav) demoGps.setPath(app.demoRoute, 0, true);
  } catch (err) {
    log.warn('demo route unavailable', err);
  }
}

/** The 3D world starts at the demo city, with its bundled map tiles. */
function startWorld() {
  if (!world) return;
  world.setOrigin(DEMO.start.lat, DEMO.start.lon);
  world.seed(new URL('assets/demo-world.json', location.href).href);
}

function registerServiceWorker() {
  if (!('serviceWorker' in navigator) || /[?&]nosw\b/.test(location.search)) return;
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js').catch((err) => log.warn('service worker failed', err));
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController) return; // first install, nothing to reload
    // A new version took over. Reload now, or after the trip.
    if (app.nav) app.updateReady = true;
    else location.reload();
  });
}

async function boot() {
  const bootStart = performance.now();
  window.addEventListener('error', (e) => crash(e.error || e.message));
  window.addEventListener('unhandledrejection', (e) => log.error('unhandled promise', e.reason));
  window.addEventListener('resize', () => renderer.resize());
  window.addEventListener('online', () => { app.online = true; trace.add('online', 1); });
  window.addEventListener('offline', () => { app.online = false; trace.add('online', 0); });
  document.addEventListener('visibilitychange', () => {
    app.lastFrame = 0;
    trace.add('vis', document.visibilityState);
    if (document.visibilityState === 'hidden') recorder.flush();
    ensureGps();
  });
  window.addEventListener('pagehide', () => recorder.flush());
  // Warnings and errors go into the recording too.
  for (const level of ['warn', 'error']) {
    const write = log[level];
    log[level] = (...args) => {
      trace.add('log', level, args.map((a) => (a && a.message ? a.message : String(a))).join(' ').slice(0, 500));
      write(...args);
    };
  }
  updateRecorder();
  setupInput();
  applyTheme(settings.theme);
  renderer.setCamera(settings.camera);
  renderer.setRouteStyle(settings.routeStyle);
  renderer.setCurbStyle(settings.curbs);
  startWorld();
  registerServiceWorker();

  app.rafId = requestAnimationFrame(frame);

  // Wait for the pixel font (max 1.5 s) and the demo route.
  await Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 1500))]);
  await loadDemoRoute();

  app.permission = settings.demo ? 'granted' : await queryPermission();

  // Resume a trip that was interrupted (crash, reload, Android closed the app).
  const saved = store.loadActiveRoute();
  let next = STATES.HOME;
  let data;
  if (!settings.demo && app.permission !== 'granted') {
    next = STATES.PERMISSIONS;
    data = { denied: app.permission === 'denied' };
  }

  // Keep the splash up at least briefly so it does not flash.
  const wait = Math.max(0, 500 - (performance.now() - bootStart));
  await new Promise((r) => setTimeout(r, wait));

  if (saved && next === STATES.HOME) {
    try {
      startNavigation(prepareRoute(saved.route), saved.destination, { resumed: true });
      screens.toast('Rute genoptaget');
      return;
    } catch (err) {
      log.warn('could not resume route', err);
      store.clearActiveRoute();
    }
  }
  machine.go(next, data);
}

// Exposed for automated tests (Playwright sets navigator.webdriver).
if (navigator.webdriver || /[?&]debug\b/.test(location.search)) {
  window.__outrun = { app, machine, store, world, pose, renderer, motionSensor, recorder, get settings() { return settings; } };
}

boot().catch(crash);
