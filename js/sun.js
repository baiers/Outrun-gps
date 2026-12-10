/*
 * sun.js
 * ------
 * Where the sun is, and the realtime theme built from it.
 *
 *   sunPosition(date, lat, lon)   elevation and compass direction of the sun
 *   realtimeTheme(date, lat, lon) a theme blended from day, sunset and
 *                                 midnight by the sun's height, plus the sun
 *
 * The solar position uses the short NOAA / Astronomical Almanac formulas:
 * good to a fraction of a degree, which is plenty for a sky.
 */

import { DAY_THEME, THEMES } from './config.js';
import { hexToRgb } from './utils.js';

const RAD = Math.PI / 180;

/**
 * The sun seen from (lat, lon) at `date`: { elevation, azimuth } in degrees.
 * Elevation 0 = on the horizon (negative below); azimuth 0 = north, 90 = east.
 */
export function sunPosition(date, lat, lon) {
  const n = date.getTime() / 86400000 + 2440587.5 - 2451545.0; // days since J2000
  const L = mod(280.46 + 0.9856474 * n, 360); // mean longitude
  const g = mod(357.528 + 0.9856003 * n, 360) * RAD; // mean anomaly
  const lambda = (L + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD; // ecliptic longitude
  const eps = (23.439 - 0.0000004 * n) * RAD; // tilt of the earth's axis
  const ra = Math.atan2(Math.cos(eps) * Math.sin(lambda), Math.cos(lambda));
  const dec = Math.asin(Math.sin(eps) * Math.sin(lambda));
  const gmst = mod(18.697374558 + 24.06570982441908 * n, 24); // sidereal time, hours
  const ha = (gmst * 15 + lon) * RAD - ra; // hour angle
  const phi = lat * RAD;
  const el = Math.asin(Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(ha));
  const az = Math.atan2(-Math.sin(ha), Math.tan(dec) * Math.cos(phi) - Math.sin(phi) * Math.cos(ha));
  return { elevation: el / RAD, azimuth: mod(az / RAD, 360) };
}

function mod(a, m) {
  return ((a % m) + m) % m;
}

// Sky key frames by sun elevation (degrees): night until the sun is 10
// degrees below the horizon, sunset colours around sunrise and sunset, full
// daylight from 10 degrees up. In between the palettes are blended.
const KEYS = [
  [-10, 'midnight'],
  [-2.5, 'sunset'],
  [2, 'sunset'],
  [10, 'day'],
];

const PALETTES = { day: DAY_THEME, sunset: THEMES.sunset, midnight: THEMES.midnight };

/** Which two palettes to blend at this elevation: { from, to, t }. */
export function skyPhase(elevation) {
  if (elevation <= KEYS[0][0]) return { from: KEYS[0][1], to: KEYS[0][1], t: 0 };
  for (let i = 1; i < KEYS.length; i++) {
    const [e1, name1] = KEYS[i];
    if (elevation <= e1) {
      const [e0, name0] = KEYS[i - 1];
      return { from: name0, to: name1, t: (elevation - e0) / (e1 - e0) };
    }
  }
  const last = KEYS[KEYS.length - 1][1];
  return { from: last, to: last, t: 0 };
}

// These switch at the halfway point instead of being mixed: a mix of yellow
// and cyan route colours would look like a mistake.
const DISCRETE = new Set(['label', 'style', 'decoration', 'accent', 'route', 'panel', 'edges']);

/** Mixes two themes: hex colours and numbers blend, other values switch at t = 0.5. */
export function blendTheme(a, b, t) {
  if (t <= 0) return a;
  if (t >= 1) return b;
  const out = {};
  for (const key of Object.keys(a)) out[key] = DISCRETE.has(key) ? (t < 0.5 ? a[key] : b[key]) : mix(a[key], b[key], t);
  return out;
}

function mix(x, y, t) {
  if (y === undefined) return x;
  if (typeof x === 'number' && typeof y === 'number') return x + (y - x) * t;
  if (typeof x === 'string' && /^#[0-9a-f]{6}$/i.test(x) && /^#[0-9a-f]{6}$/i.test(y)) return mixHex(x, y, t);
  if (Array.isArray(x) && Array.isArray(y)) return x.map((v, i) => mix(v, y[i], t));
  if (x && typeof x === 'object' && y && typeof y === 'object') return blendTheme(x, y, t);
  return t < 0.5 ? x : y;
}

function mixHex(x, y, t) {
  const a = hexToRgb(x);
  const b = hexToRgb(y);
  return `#${a.map((v, i) => Math.round(v + (b[i] - v) * t).toString(16).padStart(2, '0')).join('')}`;
}

// Blend steps: the sky is only redrawn when the step changes.
const STEPS = 24;

/**
 * The realtime theme at `date` for a place: { key, theme, sun } where key
 * changes only when the colours do, and sun = { elevation, azimuth }.
 */
export function realtimeTheme(date, lat, lon) {
  const sun = sunPosition(date, lat, lon);
  const phase = skyPhase(sun.elevation);
  const step = Math.round(phase.t * STEPS);
  const theme = blendTheme(PALETTES[phase.from], PALETTES[phase.to], step / STEPS);
  return { key: `realtime:${phase.from}:${phase.to}:${step}`, theme, sun };
}
