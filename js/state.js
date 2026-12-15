/*
 * state.js
 * --------
 * 1. The state machine: which screen the app is on and which moves between
 *    screens are allowed.
 *
 *      BOOT -> PERMISSIONS -> HOME <-> SEARCH -> CONFIRM -> NAVIGATING -> ARRIVED
 *                              |                                |
 *                              +--------> SETTINGS <------------+
 *      Any state can go to ERROR (crash screen); ERROR goes back to BOOT.
 *
 * 2. Persistence: settings, destination history, the active route (so a
 *    trip survives a crash, a reload or Android closing the app) and the
 *    last state. Everything is stored in localStorage on the phone.
 */

import { DEFAULT_SETTINGS, NAV, STORAGE_KEYS, THEMES } from './config.js';
import { createEmitter, createStorage, log } from './utils.js';

export const STATES = Object.freeze({
  BOOT: 'BOOT',
  PERMISSIONS: 'PERMISSIONS',
  HOME: 'HOME',
  SEARCH: 'SEARCH',
  CONFIRM: 'CONFIRM',
  NAVIGATING: 'NAVIGATING',
  ARRIVED: 'ARRIVED',
  SETTINGS: 'SETTINGS',
  ERROR: 'ERROR',
});

// Allowed moves. ERROR is reachable from everywhere (added below).
const TRANSITIONS = {
  BOOT: ['PERMISSIONS', 'HOME', 'NAVIGATING'],
  PERMISSIONS: ['HOME', 'SETTINGS'],
  HOME: ['SEARCH', 'SETTINGS', 'PERMISSIONS', 'NAVIGATING'],
  SEARCH: ['HOME', 'CONFIRM'],
  CONFIRM: ['SEARCH', 'HOME', 'NAVIGATING'],
  NAVIGATING: ['HOME', 'ARRIVED', 'SETTINGS'],
  ARRIVED: ['HOME'],
  SETTINGS: ['HOME', 'NAVIGATING', 'PERMISSIONS', 'ARRIVED'],
  ERROR: ['BOOT'],
};
for (const key of Object.keys(TRANSITIONS)) {
  if (key !== 'ERROR') TRANSITIONS[key].push('ERROR');
}

/** Creates the state machine. Listen with machine.on('change', ({from, to, data}) => ...). */
export function createStateMachine(initial = STATES.BOOT) {
  const emitter = createEmitter();
  let current = initial;
  let previous = null;
  return {
    get current() {
      return current;
    },
    get previous() {
      return previous;
    },
    can(to) {
      return (TRANSITIONS[current] || []).includes(to);
    },
    /** Moves to `to`. Returns false (and logs) if the move is not allowed. */
    go(to, data) {
      if (to === current) return true;
      if (!this.can(to)) {
        log.warn(`Ignored state change ${current} -> ${to}`);
        return false;
      }
      previous = current;
      current = to;
      emitter.emit('change', { from: previous, to, data });
      return true;
    },
    on: emitter.on,
  };
}

// ===========================================================================
// Persistence
// ===========================================================================

/** Settings from storage, with defaults for anything missing or invalid. */
export function sanitizeSettings(raw) {
  const s = { ...DEFAULT_SETTINGS, ...(raw && typeof raw === 'object' ? raw : {}) };
  if (!THEMES[s.theme]) s.theme = DEFAULT_SETTINGS.theme;
  if (s.units !== 'metric' && s.units !== 'imperial') s.units = DEFAULT_SETTINGS.units;
  if (s.fps !== 30 && s.fps !== 60) s.fps = DEFAULT_SETTINGS.fps;
  s.showFps = s.showFps === true;
  s.demo = s.demo === true;
  if (!['low', 'medium', 'high', 'arcade'].includes(s.camera)) s.camera = DEFAULT_SETTINGS.camera;
  if (!['line', 'arrow', 'both'].includes(s.routeStyle)) s.routeStyle = DEFAULT_SETTINGS.routeStyle;
  if (!['arcade', 'plain'].includes(s.curbs)) s.curbs = DEFAULT_SETTINGS.curbs;
  if (!['gps', 'phone'].includes(s.turnSource)) s.turnSource = DEFAULT_SETTINGS.turnSource;
  if (typeof s.record !== 'boolean') s.record = DEFAULT_SETTINGS.record;
  // Drop unknown keys so old versions do not leave junk behind.
  return Object.fromEntries(Object.keys(DEFAULT_SETTINGS).map((k) => [k, s[k]]));
}

/**
 * The app's persistent data. `storage` can be swapped for a fake in tests.
 */
export function createStore(storage = createStorage()) {
  return {
    storage,

    loadSettings() {
      return sanitizeSettings(storage.get(STORAGE_KEYS.settings));
    },
    saveSettings(settings) {
      storage.set(STORAGE_KEYS.settings, sanitizeSettings(settings));
    },

    /** Most recent first, max NAV.historySize. */
    loadHistory() {
      const list = storage.get(STORAGE_KEYS.history, []);
      return Array.isArray(list) ? list.filter((d) => d && Number.isFinite(d.lat) && Number.isFinite(d.lon)) : [];
    },
    addToHistory(destination, now = Date.now()) {
      const same = (a) =>
        Math.abs(a.lat - destination.lat) < 1e-4 && Math.abs(a.lon - destination.lon) < 1e-4;
      const entry = {
        title: destination.title,
        subtitle: destination.subtitle || '',
        lat: destination.lat,
        lon: destination.lon,
        usedAt: now,
      };
      const list = [entry, ...this.loadHistory().filter((d) => !same(d))].slice(0, NAV.historySize);
      storage.set(STORAGE_KEYS.history, list);
      return list;
    },

    /** Saves the route being driven, so it can be resumed after a restart. */
    /** How many seconds late the GPS is on this phone (cornersync.js), 0 when unknown. */
    loadGpsLead() {
      const v = Number(storage.get(STORAGE_KEYS.gpsLead, 0));
      return Number.isFinite(v) ? Math.max(0, Math.min(NAV.leadMax, v)) : 0;
    },
    saveGpsLead(seconds) {
      storage.set(STORAGE_KEYS.gpsLead, Math.round(seconds * 1000) / 1000);
    },
    /** The gyroscope's axis order learnt on this phone (motionsensor.js), null when unknown. */
    loadGyroAxes() {
      const v = storage.get(STORAGE_KEYS.gyroAxes, null);
      return typeof v === 'string' ? v : null;
    },
    saveGyroAxes(order) {
      storage.set(STORAGE_KEYS.gyroAxes, order);
    },
    saveActiveRoute(route, destination, now = Date.now()) {
      return storage.set(STORAGE_KEYS.activeRoute, { route, destination, savedAt: now });
    },
    /** The saved route, or null if there is none or it is too old. */
    loadActiveRoute(now = Date.now()) {
      const saved = storage.get(STORAGE_KEYS.activeRoute);
      if (!saved || !saved.route || !saved.destination) return null;
      if (!(now - saved.savedAt < NAV.resumeMaxAgeMs)) return null;
      return saved;
    },
    clearActiveRoute() {
      storage.remove(STORAGE_KEYS.activeRoute);
    },

    saveLastState(state, now = Date.now()) {
      storage.set(STORAGE_KEYS.lastState, { state, at: now });
    },

    /** "Ryd cache": search cache and destination history. */
    clearCaches() {
      for (const key of storage.keys(STORAGE_KEYS.geocodeCachePrefix)) storage.remove(key);
      storage.remove(STORAGE_KEYS.history);
    },
  };
}
