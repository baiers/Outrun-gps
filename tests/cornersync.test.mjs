// The gyroscope puts the car in the corner it is really in, and teaches
// the app how late the GPS is (cornersync.js, routing.js ProgressSmoother).
import test from 'node:test';
import assert from 'node:assert/strict';
import { CornerSync } from '../js/cornersync.js';
import { ProgressSmoother } from '../js/routing.js';
import { NAV } from '../js/config.js';

const DEG = Math.PI / 180;
const DT = 1 / 30;

/**
 * A route north for 100 m, then a right-angle corner, then east. Its
 * heading like world/route.js RoutePath.headingAt: the chord from 3 m
 * behind to 9 m ahead.
 */
const CORNER = 100;
function pointAt(a) {
  return a <= CORNER ? { x: 0, y: a } : { x: a - CORNER, y: CORNER };
}
function headingAt(a) {
  const p = pointAt(a - 3);
  const q = pointAt(a + 9);
  return ((Math.atan2(q.x - p.x, q.y - p.y) / DEG) % 360 + 360) % 360;
}

/**
 * The real car round that corner on an arc of radius r at speed v: its
 * distance along the route and heading at time t (s), from 60 m before.
 */
function realCar(t, v = 8, r = 10) {
  const s = CORNER - 60 + v * t; // metres along the route (polyline)
  const arc = (Math.PI / 2) * r;
  const start = CORNER - r; // the arc starts where the tangent does
  if (s < start) return { along: s, heading: 0 };
  if (s - start < arc) return { along: s, heading: ((s - start) / arc) * 90, turning: true };
  // After the arc the car is on the eastbound road; along the polyline the
  // arc was shorter than its two tangents (2r), so it gains on the route.
  return { along: s + (2 * r - arc), heading: 90 };
}

test('CornerSync: with the car shown 12 m late, the corner puts it where it really is', () => {
  const sync = new CornerSync();
  const late = 12;
  const v = 8;
  let prevHeading = 0;
  let learns = 0;
  let pushed = null; // where the last sync put the car, and when
  let firstAt = null;
  const gaps = [];
  for (let t = 0; t < 12; t += DT) {
    const car = realCar(t, v);
    const yaw = ((car.heading - prevHeading) / DT) * DEG;
    prevHeading = car.heading;
    // On screen: the late GPS position, or on from where a sync put it.
    const shown = Math.max(car.along - late, pushed ? pushed.at + v * (t - pushed.t) : -Infinity);
    const out = sync.step(DT, yaw, headingAt, shown, v);
    if (car.turning && firstAt != null) gaps.push(car.along - shown);
    if (!out) continue;
    if (out.learn) learns++;
    if (out.behind) {
      // Pushed on a little too far: that is only for learning, never a push back.
      assert.ok(out.target < shown && !out.learn, 'behind only after the push, without a second lesson');
      continue;
    }
    if (firstAt == null) firstAt = car.heading;
    assert.ok(out.target > shown, 'only forwards');
    assert.ok(out.target - car.along <= 2, `never ahead of the real car by more than 2 m (${(out.target - car.along).toFixed(1)})`);
    if (!pushed || out.target > pushed.at + v * (t - pushed.t)) pushed = { at: out.target, t };
  }
  assert.equal(learns, 1, 'one lesson per corner');
  assert.ok(firstAt != null && firstAt < 45, `found the car early in the corner (${firstAt && firstAt.toFixed(0)} degrees into it)`);
  const worst = Math.max(...gaps);
  assert.ok(worst < 5, `in the rest of the corner the car is shown less than 5 m late, not ${late} (${worst.toFixed(1)} m)`);
});

test('CornerSync: on time, or on another road, it stays out of the way', () => {
  // Shown where it really is: nothing to correct.
  const sync = new CornerSync();
  let prev = 0;
  for (let t = 0; t < 12; t += DT) {
    const car = realCar(t);
    const yaw = ((car.heading - prev) / DT) * DEG;
    prev = car.heading;
    const out = sync.step(DT, yaw, headingAt, car.along, 8);
    if (out) assert.ok(out.target - car.along < 4, `no big push when on time (${(out.target - car.along).toFixed(1)} m)`);
  }
  // Turning left where the route turns right: the car took another road.
  const other = new CornerSync();
  for (let t = 0; t < 12; t += DT) {
    const car = realCar(t);
    const out = other.step(DT, car.turning ? (-90 / ((Math.PI / 2) * 10 / 8)) * DEG : 0, headingAt, car.along - 12, 8);
    assert.equal(out, null, 'no corner on the route that way');
  }
  // A wide corner (radius 25 m): the route bends at a point, the car on a
  // long curve; better late than too far on, so it is left alone.
  const wide = new CornerSync();
  let wideHeading = 0;
  for (let t = 0; t < 20; t += DT) {
    const v = 8;
    const r = 25;
    const s = CORNER - 80 + v * t;
    const arc = (Math.PI / 2) * r;
    const heading = s < CORNER - r ? 0 : s - (CORNER - r) < arc ? ((s - (CORNER - r)) / arc) * 90 : 90;
    const yaw = ((heading - wideHeading) / DT) * DEG;
    wideHeading = heading;
    assert.equal(wide.step(DT, yaw, headingAt, s - 12, v), null, 'a wide corner is left alone');
  }
  // No gyroscope: nothing.
  assert.equal(new CornerSync().step(DT, null, headingAt, 50, 8), null);
});

test('CornerSync: with the car shown 12 m early, the lead is learnt down, the car is not moved back', () => {
  const sync = new CornerSync();
  let prev = 0;
  const outs = [];
  for (let t = 0; t < 12; t += DT) {
    const car = realCar(t);
    const yaw = ((car.heading - prev) / DT) * DEG;
    prev = car.heading;
    const out = sync.step(DT, yaw, headingAt, car.along + 12, 8, car.heading);
    if (out) outs.push({ ...out, real: car.along, shown: car.along + 12 });
  }
  assert.ok(outs.length > 0, 'the corner is found');
  assert.ok(outs.every((o) => o.behind && o.target < o.shown), 'only behind the car on screen');
  assert.equal(outs.filter((o) => o.learn).length, 1, 'one lesson per corner');
  const first = outs.find((o) => o.learn);
  assert.ok(Math.abs(first.target - first.real) < 4, `about where the real car is (${(first.target - first.real).toFixed(1)} m)`);
});

test('CornerSync: straight on past a corner the car on screen is already round, the heading stays the car\'s', () => {
  // The car on screen runs 20 m ahead; the real car goes straight on north
  // where the route turns east. Once the car on screen is on the eastbound
  // straight, the gyroscope's heading must not be set to east.
  const sync = new CornerSync();
  for (let t = 0; t < 10; t += DT) {
    const real = CORNER - 60 + 8 * t;
    sync.step(DT, 0, headingAt, real + 20, 8, 0);
  }
  assert.ok(Math.abs(sync.heading) < 1 || Math.abs(sync.heading - 360) < 1, `still north (${sync.heading.toFixed(0)})`);
  // Without a GPS heading, the gyroscope's own disagreement is enough.
  const blind = new CornerSync();
  for (let t = 0; t < 10; t += DT) blind.step(DT, 0, headingAt, CORNER - 40 + 8 * t, 8, null);
  assert.ok(Math.abs(blind.heading) < 1 || Math.abs(blind.heading - 360) < 1, `still north without GPS (${blind.heading.toFixed(0)})`);
  // On the route's own straight it is anchored as before (drift taken out).
  const drift = new CornerSync();
  drift.step(DT, 0, headingAt, 10, 8, 0);
  drift.heading = 12; // the gyroscope has drifted
  for (let t = 0; t < 2; t += DT) drift.step(DT, 0, headingAt, 20 + 8 * t, 8, 2);
  assert.equal(drift.heading, 0, 'anchored to the route');
});

test('ProgressSmoother: learns how late the GPS is, and catches up in a corner', () => {
  const s = new ProgressSmoother();
  s.onFix(100, 10, 0);
  s.position = 100;
  // 0.5 s after the fix the car was really at 112 m: 0.7 s late.
  const lead = s.learnLead(112, 500);
  assert.ok(Math.abs(lead - 0.7 * NAV.leadLearn) < 1e-9, `lead ${lead}`);
  assert.ok(Math.abs(s.predicted(500) - (100 + 10 * (0.5 + lead))) < 1e-9, 'shown that much further on');
  // Learning never goes past leadMax, nor below zero.
  for (let i = 0; i < 20; i++) s.learnLead(105 + 10 * (NAV.leadMax + 0.4), 500);
  assert.equal(s.lead, NAV.leadMax);
  for (let i = 0; i < 40; i++) s.learnLead(105 - 10 * 0.4, 500);
  assert.equal(s.lead, 0);
  // A measurement no GPS could explain is left out: far too late (pulling
  // away, where the GPS speed lags), far ahead, or too slow to tell.
  s.learnLead(200, 500);
  s.learnLead(50, 500);
  assert.equal(s.lead, 0);
  const slow = new ProgressSmoother();
  slow.onFix(10, NAV.leadLearnSpeed - 1, 0);
  assert.equal(slow.learnLead(14, 500), 0, 'too slow to learn from');

  // Catching up: fast, only forwards, and done within a second.
  const c = new ProgressSmoother();
  c.onFix(0, 10, 0);
  let now = 0;
  for (let i = 0; i < 30; i++) c.step(DT, (now += DT * 1000));
  const before = c.position;
  c.atLeast(before + 15);
  let prev = c.position;
  for (let i = 0; i < 30; i++) {
    c.step(DT, (now += DT * 1000));
    assert.ok(c.position >= prev, 'never back');
    prev = c.position;
  }
  assert.ok(c.position > before + 15, `caught up within a second (${(c.position - before).toFixed(1)} m)`);
  c.atLeast(c.position - 5);
  assert.equal(c.catchUpTo, null, 'a point behind is ignored');
});
