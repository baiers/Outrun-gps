// Unit tests for the sun position and the realtime theme (js/sun.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blendTheme, realtimeTheme, skyPhase, sunPosition } from '../js/sun.js';
import { DAY_THEME, THEMES } from '../js/config.js';

const ODENSE = [55.3959, 10.3883];
const near = (a, b, eps, msg) => assert.ok(Math.abs(a - b) <= eps, `${msg}: ${a} vs ${b}`);

test('sun rises and sets in Odense at the almanac times', () => {
  // Midsummer: sunrise about 04:35 and sunset about 22:05 Danish summer time.
  near(sunPosition(new Date('2026-06-21T02:35:00Z'), ...ODENSE).elevation, -0.8, 0.6, 'midsummer sunrise');
  near(sunPosition(new Date('2026-06-21T20:05:00Z'), ...ODENSE).elevation, -0.8, 0.6, 'midsummer sunset');
  // Midwinter: sunrise about 08:40, sunset about 15:40 Danish time.
  near(sunPosition(new Date('2026-12-21T07:40:00Z'), ...ODENSE).elevation, -0.8, 0.8, 'midwinter sunrise');
  near(sunPosition(new Date('2026-12-21T14:40:00Z'), ...ODENSE).elevation, -0.8, 0.9, 'midwinter sunset');
});

test('sun is due south and highest around solar noon', () => {
  const summer = sunPosition(new Date('2026-06-21T11:20:00Z'), ...ODENSE);
  near(summer.elevation, 90 - 55.4 + 23.44, 0.5, 'midsummer noon height');
  near(summer.azimuth, 180, 2, 'due south');
  const winter = sunPosition(new Date('2026-12-21T11:20:00Z'), ...ODENSE);
  near(winter.elevation, 90 - 55.4 - 23.44, 0.6, 'midwinter noon height');
  // Morning sun in the east, evening sun in the west.
  assert.ok(sunPosition(new Date('2026-06-21T05:00:00Z'), ...ODENSE).azimuth < 120);
  assert.ok(sunPosition(new Date('2026-06-21T18:00:00Z'), ...ODENSE).azimuth > 250);
  // Midnight in midsummer: just below the northern horizon.
  const midnight = sunPosition(new Date('2026-06-21T23:20:00Z'), ...ODENSE);
  assert.ok(midnight.elevation < 0 && midnight.elevation > -15, `midnight ${midnight.elevation}`);
  assert.ok(midnight.azimuth > 330 || midnight.azimuth < 30, 'north at midnight');
});

test('skyPhase walks night, sunset and day', () => {
  assert.deepEqual(skyPhase(-30), { from: 'midnight', to: 'midnight', t: 0 });
  assert.equal(skyPhase(-6).from, 'midnight');
  assert.equal(skyPhase(-6).to, 'sunset');
  assert.equal(skyPhase(0).from, 'sunset');
  assert.equal(skyPhase(0).to, 'sunset');
  const late = skyPhase(6);
  assert.deepEqual([late.from, late.to], ['sunset', 'day']);
  assert.ok(late.t > 0 && late.t < 1);
  assert.deepEqual(skyPhase(40), { from: 'day', to: 'day', t: 0 });
});

test('blendTheme mixes colours and keeps the right shape', () => {
  const half = blendTheme(THEMES.sunset, DAY_THEME, 0.5);
  assert.equal(half.sky.length, 3);
  assert.match(half.sky[0], /^#[0-9a-f]{6}$/);
  assert.notEqual(half.sky[0], THEMES.sunset.sky[0]);
  assert.notEqual(half.sky[0], DAY_THEME.sky[0]);
  assert.equal(half.world.walls.length, 4);
  assert.equal(typeof half.world.litShare, 'number');
  assert.ok(['retro', 'neon'].includes(half.world.style));
  // Mixing yellow and cyan route colours would look wrong: they switch.
  const dusk = blendTheme(THEMES.midnight, THEMES.sunset, 0.3);
  assert.equal(dusk.accent, THEMES.midnight.accent);
  assert.equal(dusk.world.route, THEMES.midnight.world.route);
  assert.equal(blendTheme(THEMES.sunset, DAY_THEME, 0), THEMES.sunset);
  assert.equal(blendTheme(THEMES.sunset, DAY_THEME, 1), DAY_THEME);
});

test('realtimeTheme gives night, sunset and day palettes', () => {
  const night = realtimeTheme(new Date('2026-12-10T22:00:00Z'), ...ODENSE);
  assert.equal(night.key, 'realtime:midnight:midnight:0');
  assert.equal(night.theme.world.litShare, THEMES.midnight.world.litShare);
  const day = realtimeTheme(new Date('2026-06-21T11:00:00Z'), ...ODENSE);
  assert.equal(day.theme.sky[0], DAY_THEME.sky[0]);
  assert.ok(day.sun.elevation > 50);
  const evening = realtimeTheme(new Date('2026-06-21T20:00:00Z'), ...ODENSE);
  assert.match(evening.key, /sunset/);
  // The key only changes when the colours do.
  const a = realtimeTheme(new Date('2026-06-21T11:00:00Z'), ...ODENSE);
  const b = realtimeTheme(new Date('2026-06-21T11:05:00Z'), ...ODENSE);
  assert.equal(a.key, b.key);
});
