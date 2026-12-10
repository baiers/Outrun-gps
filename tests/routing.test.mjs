import { test } from 'node:test';
import assert from 'node:assert/strict';
import { followSpeed, normalizeOsrm, nextManeuver, prepareRoute, ProgressSmoother, remaining, RouteTracker } from '../js/routing.js';
import { haversine } from '../js/utils.js';
import { makeRoute, offset, readJson } from './helpers.mjs';

const demo = () => prepareRoute(readJson('assets/demo-route.json'));

test('demo route prepares with consistent numbers', () => {
  const p = demo();
  assert.ok(Math.abs(p.length - p.route.distance) / p.route.distance < 0.02, 'geometry length ~ OSRM distance');
  for (let i = 1; i < p.stepAlong.length; i++) assert.ok(p.stepAlong[i] >= p.stepAlong[i - 1], 'steps in order');
  assert.equal(p.curves.length, Math.ceil(p.length / 2));
});

test('nextManeuver and remaining count down along the route', () => {
  const p = demo();
  const first = nextManeuver(p, 0);
  assert.equal(first.index, 1);
  assert.ok(Math.abs(first.distance - p.stepAlong[1]) < 1e-6);
  const a = remaining(p, 100);
  const b = remaining(p, 2000);
  assert.ok(a.metres > b.metres && a.seconds > b.seconds);
  const end = remaining(p, p.length);
  assert.equal(end.metres, 0);
  assert.ok(end.seconds < 1);
  assert.equal(nextManeuver(p, p.length).step.type, 'arrive');
});

test('pointAt walks along the route', () => {
  const p = demo();
  const start = p.pointAt(0);
  assert.ok(haversine(start, p.pts[0]) < 0.5);
  const mid = p.pointAt(1000);
  // 1000 m along must be <= 1000 m away in a straight line
  assert.ok(haversine(start, mid) <= 1001);
});

test('tracker snaps noisy fixes to the right distance along', () => {
  const p = demo();
  const tracker = new RouteTracker(p);
  for (const along of [50, 400, 900, 1500, 2500, 3500]) {
    const pt = p.pointAt(along);
    const noisy = offset(pt, 8, (pt.bearing + 90) % 360); // 8 m to the side
    const res = tracker.update({ ...noisy, speed: 12, heading: pt.bearing, accuracy: 8 });
    assert.ok(Math.abs(res.along - along) < 15, `at ${along} got ${res.along}`);
    assert.ok(res.offDistance < 12);
  }
});

test('tracker does not jump to the return leg of an out-and-back route', () => {
  // East 600 m, a U-turn, then back west 12 m further north (a parallel lane).
  const s = { lat: 55.7, lon: 12.5 };
  const pts = [];
  for (let i = 0; i <= 30; i++) pts.push(offset(s, i * 20, 90));
  const turnNorth = offset(pts[30], 12, 0);
  for (let i = 0; i <= 30; i++) pts.push(offset(turnNorth, i * 20, 270));
  const route = makeRoute(pts, [
    [0, 'depart', null, 'Ud'],
    [30, 'turn', 'uturn', 'Hjem'],
    [61, 'arrive', null, ''],
  ]);
  const p = prepareRoute(route);
  const tracker = new RouteTracker(p);
  // Drive east, with GPS noise 7 m to the north (towards the other lane).
  let last = 0;
  for (let along = 20; along < 560; along += 20) {
    const pt = p.pointAt(along);
    const fix = { ...offset(pt, 7, 0), speed: 13, heading: 90, accuracy: 10 };
    const res = tracker.update(fix);
    assert.ok(res.along < 620, `jumped to the return leg at ${along}: ${res.along}`);
    assert.ok(res.along >= last - 5);
    last = res.along;
  }
});

test('tracker reports off-route distance', () => {
  const p = demo();
  const tracker = new RouteTracker(p);
  const pt = p.pointAt(500);
  tracker.update({ ...pt, speed: 10, heading: pt.bearing, accuracy: 5 });
  const away = offset(pt, 120, (pt.bearing + 90) % 360);
  const res = tracker.update({ ...away, speed: 10, heading: pt.bearing, accuracy: 5 });
  assert.ok(res.offDistance > 60);
});

test('normalizeOsrm joins legs and drops via-point arrivals', () => {
  const step = (type, modifier, loc, name = 'Vej', distance = 100) => ({
    maneuver: { type, modifier, location: loc },
    name,
    distance,
    duration: distance / 10,
  });
  const json = {
    code: 'Ok',
    routes: [
      {
        distance: 300,
        duration: 30,
        geometry: { coordinates: [[12, 55], [12.001, 55], [12.002, 55], [12.003, 55]] },
        legs: [
          { steps: [step('depart', 'right', [12, 55]), step('arrive', null, [12.001, 55], 'Via', 0)] },
          { steps: [step('depart', 'straight', [12.001, 55]), step('roundabout', 'right', [12.002, 55]), step('arrive', 'left', [12.003, 55], 'Mål', 0)] },
        ],
      },
    ],
  };
  json.routes[0].legs[1].steps[1].maneuver.exit = 2;
  const r = normalizeOsrm(json);
  assert.deepEqual(r.steps.map((s) => s.type), ['depart', 'continue', 'roundabout', 'arrive']);
  assert.equal(r.steps[2].exit, 2);
  assert.equal(r.geometry.length, 4);
});

test('smoother moves smoothly between fixes and coasts when GPS is lost', () => {
  const s = new ProgressSmoother();
  let t = 0;
  let pos = 100;
  // 5 s of fixes, one per second, at 10 m/s.
  for (let sec = 0; sec < 5; sec++) {
    s.onFix(100 + sec * 10, 10, sec * 1000);
    for (let i = 0; i < 60; i++) {
      t += 1000 / 60;
      const next = s.step(1 / 60, t);
      assert.ok(next >= pos - 0.01, 'never goes backwards while driving');
      pos = next;
    }
  }
  assert.ok(Math.abs(pos - 150) < 3, `after 5 s at 10 m/s expected ~150, got ${pos}`);
  // No more fixes for 20 s: it should slow down to a stop eventually.
  for (let i = 0; i < 20 * 30; i++) {
    t += 1000 / 30;
    s.step(1 / 30, t);
  }
  assert.ok(s.speed < 0.5, `speed after losing GPS: ${s.speed}`);
});

// A small seeded random generator, so noisy runs are repeatable.
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

test('smoother never reverses or jerks on noisy GPS', () => {
  const rand = rng(7);
  const s = new ProgressSmoother();
  const fps = 30;
  let t = 0;
  let pos = null;
  let speed = null;
  let maxChange = 0;
  // 60 s at 12 m/s, one fix per second, +-4 m of noise along the road.
  for (let sec = 0; sec < 60; sec++) {
    s.onFix(sec * 12 + (rand() - 0.5) * 8, 12, sec * 1000);
    for (let i = 0; i < fps; i++) {
      t += 1000 / fps;
      const next = s.step(1 / fps, t);
      if (pos != null) assert.ok(next >= pos, `went backwards at ${t} ms: ${pos} -> ${next}`);
      if (speed != null) maxChange = Math.max(maxChange, Math.abs(s.speed - speed));
      pos = next;
      speed = s.speed;
    }
  }
  // At most about 5 m/s^2 between two frames: no visible jerks.
  assert.ok(maxChange * fps < 5, `speed changed by ${maxChange.toFixed(2)} m/s in one frame`);
  assert.ok(Math.abs(pos - 720) < 8, `ends near the truth: ${pos}`);
});

test('smoother stops without creeping or reversing at a red light', () => {
  const rand = rng(3);
  const s = new ProgressSmoother();
  let t = 0;
  let pos = null;
  // Brake at 1 m/s^2 from 10 m/s to a stop at 50 m, then stand for 35 s
  // with +-5 m of GPS noise.
  for (let sec = 0; sec < 45; sec++) {
    const v = Math.max(0, 10 - sec);
    const b = Math.min(sec, 10);
    const truth = b * 10 - (b * b) / 2;
    s.onFix(truth + (rand() - 0.5) * 10, v, sec * 1000);
    for (let i = 0; i < 30; i++) {
      t += 1000 / 30;
      const next = s.step(1 / 30, t);
      if (pos != null) assert.ok(next >= pos, `went backwards at ${t} ms`);
      pos = next;
    }
  }
  assert.ok(s.speed < 0.05, `standing still: ${s.speed}`);
  assert.ok(Math.abs(pos - 50) < 9, `stopped near the light: ${pos}`);
});

test('followSpeed closes gaps beyond the noise and never goes negative', () => {
  assert.equal(followSpeed(10, 2), 10, 'noise is ignored');
  assert.ok(followSpeed(10, 13) > 10, 'catch up when behind');
  assert.ok(followSpeed(10, -13) < 10, 'ease off when ahead');
  assert.equal(followSpeed(2, -100), 0, 'never reverses');
  assert.equal(followSpeed(0, 6), 0, 'no creeping when standing still');
});
