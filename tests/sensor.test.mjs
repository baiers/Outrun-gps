// The phone's motion sensor as the source of the car's turning
// (Settings → Bilens sving → Telefonen).
import test from 'node:test';
import assert from 'node:assert/strict';
import { MotionSensor, yawFromMotion } from '../js/motionsensor.js';
import { CarMotion } from '../js/carmotion.js';
import { CAR_MOTION, MOTION_SENSOR } from '../js/config.js';

const DEG = Math.PI / 180;
const G = 9.81;
const close = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-9, `${msg}: ${a} vs ${b}`);

/**
 * The devicemotion rotation rate (deg/s) of a phone whose up direction in
 * its own axes is `up`, while the car turns right at `rate` deg/s: a
 * clockwise turn seen from above is a negative rotation about up.
 */
function turningRight(up, rate) {
  const len = Math.hypot(up.x, up.y, up.z);
  const w = { x: (-rate * up.x) / len, y: (-rate * up.y) / len, z: (-rate * up.z) / len };
  return { alpha: w.z, beta: w.x, gamma: w.y };
}

test('yawFromMotion: a right turn reads right however the phone sits', () => {
  const holders = {
    'flat on the seat, screen up': { x: 0, y: 0, z: G },
    'landscape in a holder, top to the left': { x: G, y: 0, z: 0 },
    'landscape in a holder, top to the right': { x: -G, y: 0, z: 0 },
    'portrait in a holder': { x: 0, y: G, z: 0 },
    'landscape, leaning back 30 degrees': { x: G * Math.cos(30 * DEG), y: 0, z: G * Math.sin(30 * DEG) },
  };
  for (const [name, up] of Object.entries(holders)) {
    close(yawFromMotion(turningRight(up, 20), up), 20 * DEG, `${name}, right`);
    close(yawFromMotion(turningRight(up, -15), up), -15 * DEG, `${name}, left`);
  }
  // Turning the phone about another axis (tilting it) is not the car turning.
  close(yawFromMotion({ alpha: 0, beta: 0, gamma: 40 }, { x: G, y: 0, z: 0 }), 0, 'a tilt is not a turn');
  assert.equal(yawFromMotion({ alpha: 10, beta: 0, gamma: 0 }, { x: 0, y: 0, z: 0 }), null, 'no gravity, no answer');
});

/** A sensor on a fake window and clock. */
function rig() {
  const target = new EventTarget();
  let now = 0;
  const sensor = new MotionSensor(target, () => now);
  const send = (up, rotation) => {
    const e = new Event('devicemotion');
    Object.assign(e, { accelerationIncludingGravity: up, rotationRate: rotation, interval: 16 });
    target.dispatchEvent(e);
  };
  return { sensor, send, tick: (ms) => (now += ms) };
}

test('MotionSensor: fresh readings only, and only while started', () => {
  const { sensor, send, tick } = rig();
  const up = { x: G, y: 0, z: 0 };
  send(up, turningRight(up, 20));
  assert.equal(sensor.current(), null, 'not listening before start');
  sensor.start();
  send(up, turningRight(up, 20));
  close(sensor.current(), 20 * DEG, 'the turn rate');
  tick(MOTION_SENSOR.staleMs + 1);
  assert.equal(sensor.current(), null, 'too old: the GPS takes over');
  send(up, turningRight(up, 5));
  close(sensor.current(), 5 * DEG, 'back');
  sensor.stop();
  assert.equal(sensor.current(), null, 'stopped');
  send(up, turningRight(up, 20));
  assert.equal(sensor.current(), null, 'not listening after stop');
});

test('MotionSensor: a phone without a gyroscope is found out', () => {
  const { sensor, send, tick } = rig();
  sensor.start();
  // Only the accelerometer answers: no rotation rate.
  send({ x: G, y: 0, z: 0 }, null);
  send({ x: G, y: 0, z: 0 }, { alpha: null, beta: null, gamma: null });
  assert.equal(sensor.current(), null);
  assert.equal(sensor.silent(), false, 'give it time');
  tick(MOTION_SENSOR.silentMs + 1);
  assert.equal(sensor.silent(), true, 'never answered');
  sensor.stop();
  assert.equal(sensor.silent(), false, 'not running, nothing to say');
});

test('MotionSensor: gravity is smoothed, so a bump does not move up', () => {
  const { sensor, send } = rig();
  sensor.start();
  const up = { x: G, y: 0, z: 0 };
  for (let i = 0; i < 100; i++) send(up, turningRight(up, 20));
  // A hard jolt sideways for one reading barely changes the answer.
  send({ x: G, y: 8, z: 0 }, turningRight(up, 20));
  assert.ok(Math.abs(sensor.current() - 20 * DEG) < 0.02 * 20 * DEG, `${sensor.current() / DEG} deg/s`);
});

test('CarMotion: with the phone turning the car, the gyroscope wins over the heading', () => {
  const DT = 1 / 30;
  const m = new CarMotion();
  let out = null;
  // A straight road on screen, but the phone feels a hard right turn.
  for (let t = 0; t < 1.5; t += DT) out = m.step(DT, 7, 0, null, 36 * DEG);
  assert.equal(out.turn, CAR_MOTION.turnSteps, 'full right');
  for (let t = 0; t < 1.5; t += DT) out = m.step(DT, 7, 0, null, -36 * DEG);
  assert.equal(out.turn, -CAR_MOTION.turnSteps, 'full left');
  // Standing still, turning the phone in your hand does nothing.
  const still = new CarMotion();
  for (let t = 0; t < 1.5; t += DT) out = still.step(DT, 0, 0, null, 36 * DEG);
  assert.equal(out.turn, 0);
  // The phone knocked in its holder is not a corner.
  const knocked = new CarMotion();
  for (let t = 0; t < 0.5; t += DT) out = knocked.step(DT, 10, 0, null, 8);
  assert.equal(out.turn, 0);
  // No reading (null): the heading turns the car as before.
  const gps = new CarMotion();
  for (let t = 0, h = 0; t < 1.5; t += DT, h += 36 * DT) out = gps.step(DT, 7, h, null, null);
  assert.equal(out.turn, CAR_MOTION.turnSteps);
});
