import { test } from 'node:test';
import assert from 'node:assert/strict';
import { processFix } from '../js/gps.js';
import { offset } from './helpers.mjs';

const at = (p, t, extra = {}) => ({ lat: p.lat, lon: p.lon, accuracy: 5, speed: null, heading: null, timestamp: t, ...extra });

test('first fix is accepted as is', () => {
  const f = processFix(null, at({ lat: 55, lon: 12 }, 1000, { speed: 5, heading: 90 }));
  assert.equal(f.speed, 5);
  assert.equal(f.heading, 90);
});

test('speed is derived when the GPS does not report it', () => {
  const a = processFix(null, at({ lat: 55, lon: 12 }, 0, { speed: 10 }));
  const p2 = offset({ lat: 55, lon: 12 }, 10, 90);
  const b = processFix(a, at(p2, 1000));
  assert.ok(b.speed > 9 && b.speed < 11);
  assert.ok(Math.abs(b.heading - 90) < 1, 'heading derived from movement');
});

test('impossible jumps are rejected as glitches', () => {
  const a = processFix(null, at({ lat: 55, lon: 12 }, 0));
  const far = offset({ lat: 55, lon: 12 }, 2000, 0); // 2 km in 1 s
  assert.equal(processFix(a, at(far, 1000)), null);
});

test('duplicate or older readings are ignored', () => {
  const a = processFix(null, at({ lat: 55, lon: 12 }, 5000));
  assert.equal(processFix(a, at({ lat: 55, lon: 12 }, 5000)), null);
  assert.equal(processFix(a, at({ lat: 55, lon: 12 }, 4000)), null);
});

test('heading is kept when standing still', () => {
  const a = processFix(null, at({ lat: 55, lon: 12 }, 0, { speed: 10, heading: 45 }));
  const b = processFix(a, at({ lat: 55, lon: 12 }, 1000, { speed: 0, heading: 300 }));
  assert.equal(b.heading, 45);
});

test('braking shows up as positive deceleration', () => {
  const a = processFix(null, at({ lat: 55, lon: 12 }, 0, { speed: 15 }));
  const b = processFix(a, at(offset(a, 12, 0), 1000, { speed: 10 }));
  assert.ok(b.decel > 1.4, `decel ${b.decel}`);
});
