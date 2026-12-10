import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compressCurve, curvatureToCurve, curvesFromBearings, hillAt, SyntheticCurveSource } from '../js/road.js';
import { ROAD } from '../js/config.js';

test('a straight road has no curve', () => {
  const c = curvesFromBearings(new Array(100).fill(45));
  assert.ok(c.every((v) => v === 0));
});

test('right turns are positive, left turns negative', () => {
  const right = Array.from({ length: 100 }, (_, i) => (i < 50 ? 0 : 90));
  const left = Array.from({ length: 100 }, (_, i) => (i < 50 ? 0 : 270));
  assert.ok(Math.max(...curvesFromBearings(right)) > 1);
  assert.ok(Math.min(...curvesFromBearings(left)) < -1);
});

test('turning across north (350 -> 10) is a small right turn, not a U-turn', () => {
  const b = Array.from({ length: 60 }, (_, i) => (i < 30 ? 350 : 10));
  const c = curvesFromBearings(b);
  assert.ok(Math.max(...c) > 0 && Math.max(...c) < ROAD.maxCurve);
});

test('curves never exceed maxCurve', () => {
  const zigzag = Array.from({ length: 200 }, (_, i) => (i % 2 ? 0 : 179));
  for (const v of curvesFromBearings(zigzag, 1)) assert.ok(Math.abs(v) <= ROAD.maxCurve + 1e-6);
  assert.ok(compressCurve(1000) <= ROAD.maxCurve);
  assert.ok(Math.abs(compressCurve(0.5) - 0.5) < 0.01, 'gentle curves pass unchanged');
});

test('curvatureToCurve matches the derivation (400 per 1/m)', () => {
  assert.equal(curvatureToCurve(0.01), 4);
});

test('hills stay within the configured amplitude', () => {
  for (let n = 0; n < 5000; n += 7) assert.ok(Math.abs(hillAt(n)) <= ROAD.hillAmplitude);
});

test('synthetic road is deterministic', () => {
  const a = new SyntheticCurveSource();
  const b = new SyntheticCurveSource();
  for (let n = 0; n < 1000; n += 13) assert.equal(a.curveAt(n), b.curveAt(n));
});
