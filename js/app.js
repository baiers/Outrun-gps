/*
 * app.js
 * ------
 * The conductor. Boots the app, runs the main loop and connects the parts:
 *
 *   GPS (gps.js) ──fix──▶ route tracking (routing.js) ──position──▶ road (road.js)
 *        │                         │                                 │
 *        └──speed────────▶ car wobble, brake lights          renderer.js draws
 *                                  │
 *                       HUD text (hud.js) and screens (screens.js)
 *
 * Which screen is visible is decided by the state machine (state.js).
 *
 * Three ways the road can move:
 *   attract   before GPS is allowed: an invented road, purely decorative
 *   free      no destination: the road bends the way you are turning
 *   route     navigating: the road ahead is the real route ahead
 */

import { DEMO, GPS, NAV, RENDER, ROAD, THEMES } from './config.js';
import { Renderer } from './renderer.js';
import { Hud } from './hud.js';
import { Screens } from './screens.js';
import { STATES, createStateMachine, createStore, sanitizeSettings } from './state.js';
import { DemoGps, GpsService, queryPermission } from './gps.js';
import { createGeocoder } from './geocode.js';
import { ProgressSmoother, RouteTracker, fetchRoute, nextManeuver, prepareRoute, remaining } from './routing.js';
import { describeStep } from './instructions.js';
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

const renderer = new Renderer(document.getElementById('scene'), document.getElementById('car'));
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
  fixAt: 0, // performance.now() of that fix
  online: navigator.onLine,
  permission: 'unknown',

  smoother: new ProgressSmoother(),
  free: { source: new ConstantCurveSource(), target: 0, prev: null },
  attract: { source: new SyntheticCurveSource(), position: 0 },
  nav: null, // see startNavigation()
  pending: null, // destination being confirmed: { destination, prepared, status }
  demoRoute: null, // prepared demo route (Copenhagen)

  brakeUntil: 0,
  wobblePhase: 0,
  controlsUntil: 0,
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
};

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
  onClearCache: () => {
    store.clearCaches();
    screens.toast('Cache og søgehistorik ryddet');
  },
  onSettingsBack: () => machine.go(app.nav ? STATES.NAVIGATING : STATES.HOME),
  onArrivedOk: () => machine.go(STATES.HOME),
  onRestart: () => location.reload(),
});

// ===========================================================================
// Settings and themes
// ===========================================================================

function applyTheme(name) {
  const theme = THEMES[name] || THEMES.sunset;
  const root = document.documentElement.style;
  root.setProperty('--accent', theme.accent);
  root.setProperty('--text', theme.text);
  root.setProperty('--panel', theme.panel);
  root.setProperty('--sky-top', theme.sky[0]);
  root.setProperty('--sky-mid', theme.sky[1]);
  root.setProperty('--sky-bottom', theme.sky[2]);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme.themeColor);
  renderer.setTheme(name, theme);
  hud.setTheme(theme);
  screens.setAccent(theme.accent);
}

function changeSetting(key, value) {
  const before = settings;
  settings = sanitizeSettings({ ...settings, [key]: value });
  store.saveSettings(settings);
  if (settings.theme !== before.theme) applyTheme(settings.theme);
  if (settings.demo !== before.demo) switchGpsSource();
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
  app.fix = fix;
  app.fixAt = now;
  if (fix.speed > 1 && fix.decel > GPS.brakeDecel) app.brakeUntil = now + 900;
  if (fix.speed > 2) app.lastMovingAt = now;
  updateFreeCurve(fix);

  if (app.nav) navOnFix(fix, now);
  else app.smoother.onFix(null, fix.speed, now);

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
    offRoute: false,
    rerouting: false,
    lastRerouteAt: 0,
    failures: 0,
  };
  app.pending = null;
  app.smoother.reset(0);
  if (settings.demo) demoGps.setPath(prepared, 0, false);
  else if (app.fix) navOnFix(app.fix, performance.now());
  if (!store.saveActiveRoute(prepared.route, destination)) log.warn('could not save active route');
  if (!resumed) store.addToHistory(destination);
  machine.go(STATES.NAVIGATING);
}

function stopNavigation() {
  app.nav = null;
  app.smoother.detach();
  store.clearActiveRoute();
}

function navOnFix(fix, now) {
  const nav = app.nav;
  const { along, offDistance } = nav.tracker.update(fix);
  const limit = Math.max(NAV.offRouteDistance, (fix.accuracy || 0) * 1.5);
  if (offDistance > limit) nav.offSince = nav.offSince || Date.now();
  else nav.offSince = 0;
  const wasOff = nav.offRoute;
  nav.offRoute = nav.offSince > 0 && Date.now() - nav.offSince > NAV.offRouteTimeMs;
  if (nav.offRoute && !wasOff) app.smoother.detach();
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
    nav.offRoute = false;
    nav.failures = 0;
    app.smoother.reset(0);
    if (app.fix) navOnFix(app.fix, performance.now());
    store.saveActiveRoute(route, nav.destination);
    screens.toast('Ny rute beregnet');
  } catch (err) {
    nav.failures++;
    log.warn('reroute failed', err.kind || err.message);
  } finally {
    nav.rerouting = false;
  }
}

function arrive() {
  const dest = app.nav ? app.nav.destination : null;
  const goal = app.nav ? app.nav.goalSegment : -1;
  stopNavigation();
  app.arrivedGoal = goal;
  if (machine.go(STATES.ARRIVED)) screens.showArrived(dest ? dest.title : '');
}

// ===========================================================================
// State changes: what to show
// ===========================================================================

machine.on('change', ({ to, data }) => {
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
      if (app.updateReady) location.reload(); // a new version was installed meanwhile
      break;
    case STATES.SEARCH:
      screens.openSearch(store.loadHistory());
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

  // --- where is the road? ---
  let position;
  let source;
  let goalSegment = -1;
  let speed; // m/s used for wobble

  if (state === STATES.BOOT || state === STATES.PERMISSIONS || state === STATES.ERROR) {
    speed = DEMO.cruiseSpeed;
    app.attract.position += speed * dt;
    position = app.attract.position;
    source = app.attract.source;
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
  }

  // --- the car ---
  const amp = RENDER.wobbleAmplitude * clamp(speed / 8, 0, 1);
  app.wobblePhase += (dt / RENDER.wobblePeriod) * Math.PI * 2;
  const wobble = Math.sin(app.wobblePhase) * amp;
  const braking = now < app.brakeUntil;

  renderer.draw({ position, source, goalSegment }, { wobble, braking }, dt);
  hud.update(buildHudModel(state, position, now));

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

function buildHudModel(state, position, now) {
  const units = settings.units;
  const badges = [];
  if (settings.demo) badges.push({ text: 'DEMO', kind: 'info' });
  else if (app.gpsStatus === 'searching' || app.gpsStatus === 'starting') {
    badges.push({ text: 'SØGER GPS...', kind: 'warn', pulse: true });
  } else if (app.gpsStatus === 'denied') badges.push({ text: 'GPS BLOKERET', kind: 'warn' });
  else if (app.gpsStatus === 'unsupported') badges.push({ text: 'INGEN GPS', kind: 'warn' });
  if (!app.online) badges.push({ text: 'OFFLINE', kind: 'warn' });

  const fixFresh = app.fix && now - app.fixAt < 5000;
  const model = {
    units,
    instruction: null,
    eta: null,
    speed: fixFresh ? app.fix.speed : null,
    badges,
    fps: settings.showFps ? app.fps : null,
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
  window.addEventListener('online', () => { app.online = true; });
  window.addEventListener('offline', () => { app.online = false; });
  document.addEventListener('visibilitychange', () => {
    app.lastFrame = 0;
    ensureGps();
  });
  setupInput();
  applyTheme(settings.theme);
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
  window.__outrun = { app, machine, store, get settings() { return settings; } };
}

boot().catch(crash);
