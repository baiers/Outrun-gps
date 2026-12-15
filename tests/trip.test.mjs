// Trip recordings: the recorder's bookkeeping and the analysis in
// tools/trip-analyse.mjs (corners against the gyroscope, gaps, map).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { recordedMs, trace } from '../js/recorder.js';
import { analyse, findTurns, gpsHeadings, laneChanges, loadTrip, report } from '../tools/trip-analyse.mjs';

/**
 * A made-up drive: north at 10 m/s, a 90 degree right turn from 20 s to
 * 22 s, then east. The phone lies in a landscape holder (up is its +x
 * axis; Chrome's axis order, so a right turn is a negative alpha). The car on screen turns
 * `screenLate` s after the real one, the GPS readings `gpsLate` s after.
 */
function drive({ screenLate = 1, gpsLate = 1.5, swerveAt = null } = {}) {
  const events = [[0, 'meta', { app: 'test', tz: -60, settings: { turnSource: 'phone', camera: 'medium' } }]];
  const turnFrom = 20000;
  const turnTo = 22000;
  const headingAt = (t) => (t < turnFrom ? 0 : t > turnTo ? 90 : (90 * (t - turnFrom)) / (turnTo - turnFrom));
  // Position along the drive (metres north, east) by integrating the heading.
  const pos = [];
  let x = 0;
  let y = 0;
  for (let t = 0; t <= 40000; t += 100) {
    const h = (headingAt(t) * Math.PI) / 180;
    x += Math.sin(h);
    y += Math.cos(h);
    pos.push({ t, x, y });
  }
  const latlon = (t) => {
    const p = pos[Math.max(0, Math.min(pos.length - 1, Math.round(t / 100)))];
    return [55.4 + p.y / 111320, 10.38 + p.x / (111320 * Math.cos((55.4 * Math.PI) / 180))];
  };
  for (let t = 1000; t <= 40000; t += 1000) {
    const [lat, lon] = latlon(t - gpsLate * 1000);
    events.push([t, 'fix', lat, lon, 5, 10, null, 0, 1]);
  }
  for (let t = 0; t <= 40000; t += 100) {
    let yaw = (headingAt(t + 50) - headingAt(t - 50)) / 0.1; // deg/s
    if (swerveAt != null && t >= swerveAt && t < swerveAt + 4000) {
      // A lane change: 1.5 s out to the left, 1.5 s back, straight again.
      const k = t - swerveAt;
      yaw = k < 1000 ? -5 : k < 2000 ? 0 : k < 3000 ? 5 : 0;
    }
    events.push([t, 'mo', 9.81, 0, 0, -yaw, 0, 0]);
  }
  for (let t = 0; t <= 40000; t += 250) {
    const [lat, lon] = latlon(t);
    events.push([t, 'st', 'NAVIGATING', t / 100, 10, 0.5, 0, lat, lon, Math.round(headingAt(t - screenLate * 1000)), 0, 0, null, 30, 0, 12, 1]);
  }
  events.sort((a, b) => a[0] - b[0]);
  return { format: 'outrun-trip', v: 1, sessions: [{ wall0: Date.UTC(2026, 11, 14, 14, 0, 0), events }] };
}

test('a corner: the gyroscope says when, the screen and the GPS how late', () => {
  const trip = loadTrip(drive({ screenLate: 1, gpsLate: 1.5 }));
  const turns = findTurns(trip);
  assert.equal(turns.length, 1);
  const [t] = turns;
  assert.ok(Math.abs(t.angle - 90) <= 3, `angle ${t.angle}`);
  assert.ok(Math.abs(t.screenLate - 1) < 0.3, `screen late ${t.screenLate}`);
  // The GPS heading from bearings between readings: late by the GPS delay
  // plus part of a second for the bearing to swing.
  assert.ok(t.gpsLate > 1.2 && t.gpsLate < 2.8, `GPS late ${t.gpsLate}`);
  const halfway = Date.UTC(2026, 11, 14, 14, 0, 21);
  assert.ok(Math.abs(t.w - halfway) < 300, `halfway round at ${t.w - halfway} ms`);
  assert.equal(trip.clock(halfway), '15:00:21', 'the trip\'s own clock (UTC+1)');
  const text = report(trip);
  assert.match(text, /Sving til højre \(90°\): bilen på skærmen drejede 1\.[01] s efter/);
  assert.ok(gpsHeadings(trip).length > 30);
});

test('on time: no problem reported', () => {
  const trip = loadTrip(drive({ screenLate: 0.1 }));
  const a = analyse(trip);
  assert.equal(a.turns.length, 1);
  assert.ok(Math.abs(a.turns[0].screenLate) < 0.4);
  assert.match(report(trip, a), /## Problemer\nIngen fundet\./);
});

test('a lane change is spotted, a corner is not one', () => {
  const swerve = laneChanges(loadTrip(drive({ swerveAt: 5000 })));
  assert.equal(swerve.length, 1, JSON.stringify(swerve));
  assert.equal(swerve[0].side, 'venstre');
  assert.equal(laneChanges(loadTrip(drive())).length, 0);
});

test('gaps, missing map and errors are found', () => {
  const raw = drive();
  const ev = raw.sessions[0].events;
  // No GPS from 30 s to 36 s, no map under the car from 5 s to 9 s, a crash.
  raw.sessions[0].events = ev.filter((e) => !(e[1] === 'fix' && e[0] > 30000 && e[0] < 36000)).map((e) => {
    if (e[1] === 'st' && e[0] >= 5000 && e[0] <= 9000) {
      const c = [...e];
      c[16] = 0;
      return c;
    }
    return e;
  });
  raw.sessions[0].events.push([7000, 'net', 15000, 0, 'timeout'], [38000, 'err', 'Boom', '']);
  const trip = loadTrip(raw);
  const a = analyse(trip);
  assert.equal(a.gps.gaps.length, 1);
  assert.equal(a.gps.gaps[0].seconds, 6);
  assert.equal(a.map.missing.length, 1);
  assert.deepEqual(a.map.missing[0].errors, ['timeout']);
  assert.equal(a.errors[0].text, 'Boom');
  const text = report(trip, a);
  assert.match(text, /Ingen GPS i 6\.0 s/);
  assert.match(text, /Intet kort under bilen i 4\.0 s \(fejl: timeout\)/);
});

test('recorder: time covered and the silent trace', () => {
  const chunks = [
    { wall0: 1, events: [[0, 'a'], [10000, 'b']] },
    { wall0: 1, events: [[12000, 'a'], [20000, 'b']] },
    { wall0: 2, events: [[500, 'a'], [1500, 'b']] },
  ];
  // 10 s + a 2 s gap + 8 s, then a new session of 1 s.
  assert.equal(recordedMs(chunks), 21000);
  const got = [];
  trace.add('fix', 1); // nobody listening: nothing happens
  trace.sink = (type, data) => got.push([type, ...data]);
  trace.add('fix', 1, 2);
  trace.sink = null;
  assert.deepEqual(got, [['fix', 1, 2]]);
});
