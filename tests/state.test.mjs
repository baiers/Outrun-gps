import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStateMachine, createStore, sanitizeSettings, STATES } from '../js/state.js';
import { createStorage } from '../js/utils.js';
import { DEFAULT_SETTINGS, NAV } from '../js/config.js';
import { memoryStorage } from './helpers.mjs';

test('state machine allows the happy path and blocks nonsense', () => {
  const m = createStateMachine();
  const seen = [];
  m.on('change', ({ to }) => seen.push(to));
  assert.ok(m.go(STATES.HOME));
  assert.ok(m.go(STATES.SEARCH));
  assert.ok(m.go(STATES.CONFIRM));
  assert.ok(m.go(STATES.NAVIGATING));
  assert.equal(m.go(STATES.SEARCH), false, 'cannot search while navigating');
  assert.ok(m.go(STATES.SETTINGS));
  assert.ok(m.go(STATES.NAVIGATING));
  assert.ok(m.go(STATES.ARRIVED));
  assert.ok(m.go(STATES.HOME));
  assert.ok(m.go(STATES.ERROR), 'error is reachable from anywhere');
  assert.deepEqual(seen, ['HOME', 'SEARCH', 'CONFIRM', 'NAVIGATING', 'SETTINGS', 'NAVIGATING', 'ARRIVED', 'HOME', 'ERROR']);
});

test('settings are sanitised', () => {
  assert.deepEqual(sanitizeSettings(null), DEFAULT_SETTINGS);
  const s = sanitizeSettings({ theme: 'nope', units: 'imperial', fps: 45, showFps: 'yes', demo: true, junk: 1 });
  assert.deepEqual(s, { ...DEFAULT_SETTINGS, units: 'imperial', demo: true });
});

test('camera, route and curb settings only take known values', () => {
  assert.equal(DEFAULT_SETTINGS.theme, 'realtime', 'Realtid is the default theme');
  assert.equal(DEFAULT_SETTINGS.routeStyle, 'line', 'Streg is the default route style');
  assert.equal(DEFAULT_SETTINGS.curbs, 'arcade', 'red and white curbs by default');
  const ok = sanitizeSettings({ camera: 'arcade', routeStyle: 'both', curbs: 'plain' });
  assert.equal(ok.camera, 'arcade');
  assert.equal(ok.routeStyle, 'both');
  assert.equal(ok.curbs, 'plain');
  const bad = sanitizeSettings({ camera: 'drone', routeStyle: 'zigzag', curbs: 'gold' });
  assert.equal(bad.camera, DEFAULT_SETTINGS.camera);
  assert.equal(bad.routeStyle, DEFAULT_SETTINGS.routeStyle);
  assert.equal(bad.curbs, DEFAULT_SETTINGS.curbs);
});

test('settings survive a restart', () => {
  const backend = memoryStorage();
  createStore(createStorage(backend)).saveSettings({ ...DEFAULT_SETTINGS, theme: 'midnight', fps: 60 });
  const loaded = createStore(createStorage(backend)).loadSettings();
  assert.equal(loaded.theme, 'midnight');
  assert.equal(loaded.fps, 60);
});

test('history keeps the newest 10 and removes duplicates', () => {
  const store = createStore(createStorage(memoryStorage()));
  for (let i = 0; i < 12; i++) store.addToHistory({ title: `Sted ${i}`, lat: 55 + i / 100, lon: 12 }, i);
  store.addToHistory({ title: 'Sted 5 igen', lat: 55.05, lon: 12 }, 99);
  const h = store.loadHistory();
  assert.equal(h.length, NAV.historySize);
  assert.equal(h[0].title, 'Sted 5 igen');
  assert.equal(h.filter((x) => Math.abs(x.lat - 55.05) < 1e-9).length, 1);
});

test('active route expires and can be cleared', () => {
  const store = createStore(createStorage(memoryStorage()));
  store.saveActiveRoute({ geometry: [] }, { title: 'X', lat: 1, lon: 2 }, 1000);
  assert.ok(store.loadActiveRoute(2000));
  assert.equal(store.loadActiveRoute(1000 + NAV.resumeMaxAgeMs + 1), null);
  store.clearActiveRoute();
  assert.equal(store.loadActiveRoute(2000), null);
});

test('clear cache removes search cache and history only', () => {
  const backend = memoryStorage();
  const storage = createStorage(backend);
  const store = createStore(storage);
  store.saveSettings(DEFAULT_SETTINGS);
  store.addToHistory({ title: 'A', lat: 1, lon: 2 });
  storage.set('outrun.cache.photon.x:abc', { at: 1, places: [] });
  store.clearCaches();
  assert.equal(store.loadHistory().length, 0);
  assert.equal(storage.keys('outrun.cache.').length, 0);
  assert.ok(storage.get('outrun.settings'));
});

test('storage survives a broken backend', () => {
  const broken = {
    getItem() { throw new Error('denied'); },
    setItem() { throw new Error('quota'); },
    removeItem() { throw new Error('x'); },
    key() { return null; },
    length: 0,
  };
  const s = createStorage(broken);
  assert.equal(s.get('a', 'fallback'), 'fallback');
  assert.equal(s.set('a', 1), false);
});
