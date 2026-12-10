// Shared helpers for the unit tests (run with: node --test tests/)
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

export function readJson(rel) {
  return JSON.parse(readFileSync(join(ROOT, rel), 'utf8'));
}

/** In-memory stand-in for localStorage. */
export function memoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    key: (i) => Array.from(map.keys())[i] ?? null,
    get length() {
      return map.size;
    },
  };
}

/** Moves a point `metres` towards `bearingDeg` (good enough for tests). */
export function offset(p, metres, bearingDeg) {
  const R = 6371008.8;
  const b = (bearingDeg * Math.PI) / 180;
  const dLat = (metres * Math.cos(b)) / R;
  const dLon = (metres * Math.sin(b)) / (R * Math.cos((p.lat * Math.PI) / 180));
  return { lat: p.lat + (dLat * 180) / Math.PI, lon: p.lon + (dLon * 180) / Math.PI };
}

/**
 * Builds a normalised route from a list of {lat, lon} points and steps
 * given as [pointIndex, type, modifier, name, exit].
 */
export function makeRoute(points, stepDefs, speed = 10) {
  const geometry = points.map((p) => [p.lon, p.lat]);
  const steps = stepDefs.map(([idx, type, modifier, name, exit = null], i) => {
    const next = stepDefs[i + 1];
    let distance = 0;
    if (next) {
      for (let k = idx; k < next[0]; k++) {
        const a = points[k];
        const b = points[k + 1];
        const dy = (b.lat - a.lat) * 111195;
        const dx = (b.lon - a.lon) * 111195 * Math.cos((a.lat * Math.PI) / 180);
        distance += Math.hypot(dx, dy);
      }
    }
    return {
      type,
      modifier,
      exit,
      name,
      ref: '',
      destinations: '',
      distance,
      duration: distance / speed,
      location: [points[idx].lon, points[idx].lat],
    };
  });
  const distance = steps.reduce((s, x) => s + x.distance, 0);
  return { version: 1, provider: 'test', distance, duration: distance / speed, geometry, steps };
}
