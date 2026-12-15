import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  bearing,
  clamp,
  closestOnSegment,
  createRateLimiter,
  formatDistance,
  formatDuration,
  formatSpeed,
  haversine,
  mixColor,
  wrapDeg,
  briefErrorText,
} from '../js/utils.js';

test('haversine: Copenhagen to Aarhus is about 157 km', () => {
  const d = haversine({ lat: 55.6761, lon: 12.5683 }, { lat: 56.1629, lon: 10.2039 });
  assert.ok(Math.abs(d - 157000) < 3000, `got ${d}`);
});

test('bearing: north, east, south, west', () => {
  const o = { lat: 55, lon: 12 };
  assert.ok(Math.abs(bearing(o, { lat: 55.01, lon: 12 }) - 0) < 0.5);
  assert.ok(Math.abs(bearing(o, { lat: 55, lon: 12.01 }) - 90) < 0.5);
  assert.ok(Math.abs(bearing(o, { lat: 54.99, lon: 12 }) - 180) < 0.5);
  assert.ok(Math.abs(bearing(o, { lat: 55, lon: 11.99 }) - 270) < 0.5);
});

test('wrapDeg keeps angles in [-180, 180)', () => {
  assert.equal(wrapDeg(190), -170);
  assert.equal(wrapDeg(-190), 170);
  assert.equal(wrapDeg(350 - 10), -20);
  assert.equal(wrapDeg(10 - 350), 20);
});

test('closestOnSegment projects and clamps', () => {
  const a = { x: 0, y: 0 };
  const b = { x: 10, y: 0 };
  assert.deepEqual(closestOnSegment({ x: 5, y: 3 }, a, b), { t: 0.5, dist: 3 });
  assert.equal(closestOnSegment({ x: -4, y: 3 }, a, b).dist, 5);
  assert.equal(closestOnSegment({ x: 14, y: 3 }, a, b).t, 1);
});

test('formatDistance metric uses Danish decimal comma', () => {
  assert.deepEqual(formatDistance(283, 'metric'), { value: '280', unit: 'M' });
  assert.deepEqual(formatDistance(47, 'metric'), { value: '45', unit: 'M' });
  assert.deepEqual(formatDistance(1234, 'metric'), { value: '1,2', unit: 'KM' });
  assert.deepEqual(formatDistance(14600, 'metric'), { value: '15', unit: 'KM' });
  assert.deepEqual(formatDistance(-5, 'metric'), { value: '0', unit: 'M' });
});

test('formatDistance imperial uses feet then miles', () => {
  assert.equal(formatDistance(100, 'imperial').unit, 'FT');
  assert.deepEqual(formatDistance(1609.344 * 0.4, 'imperial'), { value: '0,4', unit: 'MI' });
});

test('formatSpeed and formatDuration', () => {
  assert.deepEqual(formatSpeed(13.9, 'metric'), { value: '50', unit: 'KM/T' });
  assert.deepEqual(formatSpeed(13.9, 'imperial'), { value: '31', unit: 'MPH' });
  assert.equal(formatDuration(30), '1 MIN');
  assert.equal(formatDuration(720), '12 MIN');
  assert.equal(formatDuration(3900), '1 T 05 MIN');
});

test('clamp and mixColor', () => {
  assert.equal(clamp(5, 0, 3), 3);
  assert.equal(clamp(-1, 0, 3), 0);
  assert.equal(mixColor('#000000', '#ffffff', 0.5), '#808080');
});

test('rate limiter spaces calls', async () => {
  let fake = 1000;
  const limiter = createRateLimiter(50, () => fake);
  const t0 = Date.now();
  await limiter.wait(); // immediate
  await limiter.wait(); // waits ~50 ms
  assert.ok(Date.now() - t0 >= 40);
});

test('briefErrorText: the start of an error page, without addresses', () => {
  const page = '<html><head><title>502 Gateway Timeout</title></head><body><p>This Overpass API server is currently at capacity.</p>'
    + '<p>Your IP: 192.168.1.20 / 2a02:aa7:41:1::5</p></body></html>';
  const t = briefErrorText(page);
  assert.match(t, /^502 Gateway Timeout This Overpass API server is currently at capacity\./);
  assert.ok(!/192\.168|2a02/.test(t), t);
  assert.ok(t.length <= 100);
  // A clock time is not an address.
  assert.equal(briefErrorText('slot available after 14:50:36, in 23 s'), 'slot available after 14:50:36, in 23 s');
  assert.equal(briefErrorText(''), '');
});
