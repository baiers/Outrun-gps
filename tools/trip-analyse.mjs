/*
 * trip-analyse.mjs
 * ----------------
 * Reads a recording from the trip recorder (js/recorder.js) and finds what
 * went wrong on the drive, without asking the driver: the phone's
 * gyroscope is the truth for when the car really turned.
 *
 * Pure functions (no files, no browser) so they can be unit tested;
 * tools/trip.mjs is the command line around them.
 */

import { AxisLearner, yawFromMotion } from '../js/motionsensor.js';
import { MOTION_SENSOR } from '../js/config.js';

const DEG = 180 / Math.PI;
const wrap = (d) => ((((d + 180) % 360) + 360) % 360) - 180;

/**
 * The recording as one timeline. Each session counts its times from its
 * own app start; here every event gets `w`, the wall clock in ms.
 */
export function loadTrip(trip) {
  if (!trip || trip.format !== 'outrun-trip') throw new Error('Not an Outrun trip recording');
  const out = { meta: null, sessions: trip.sessions.length, fixes: [], motion: [], states: [], events: [] };
  for (const s of trip.sessions) {
    for (const e of s.events) {
      const w = s.wall0 + e[0];
      const [, type, ...d] = e;
      switch (type) {
        case 'meta':
          if (!out.meta && d[0] && d[0].app) out.meta = d[0];
          out.events.push({ w, type, data: d[0] });
          break;
        case 'fix':
          out.fixes.push({ w, lat: d[0], lon: d[1], acc: d[2], speed: d[3], heading: d[4], age: d[5], ok: !!d[6] });
          break;
        case 'mo':
          out.motion.push({ w, g: { x: d[0], y: d[1], z: d[2] }, r: { alpha: d[3], beta: d[4], gamma: d[5] } });
          break;
        case 'st':
          out.states.push({
            w, state: d[0], along: d[1], speed: d[2], lead: d[3], off: !!d[4], lat: d[5], lon: d[6], heading: d[7],
            turn: d[8], slide: d[9], sensorYaw: d[10], fps: d[11], waiting: d[12], loaded: d[13], tileUnder: d[14],
          });
          break;
        default:
          out.events.push({ w, type, data: d });
      }
    }
  }
  const tz = out.meta && Number.isFinite(out.meta.tz) ? out.meta.tz : 0;
  out.clock = (w) => new Date(Math.round((w - tz * 60000) / 1000) * 1000).toISOString().slice(11, 19);
  out.start = Math.min(...[out.fixes, out.motion, out.states, out.events].map((a) => (a.length ? a[0].w : Infinity)));
  out.end = Math.max(...[out.fixes, out.motion, out.states, out.events].map((a) => (a.length ? a[a.length - 1].w : -Infinity)));
  return out;
}

/** The accepted GPS position at wall time w (interpolated), or null. */
export function placeAt(trip, w) {
  const f = trip.fixes.filter((x) => x.ok);
  if (!f.length) return null;
  let i = f.findIndex((x) => x.w >= w);
  if (i <= 0) {
    const x = f[i === 0 ? 0 : f.length - 1];
    return { lat: x.lat, lon: x.lon };
  }
  const a = f[i - 1];
  const b = f[i];
  const t = (w - a.w) / Math.max(1, b.w - a.w);
  return { lat: a.lat + (b.lat - a.lat) * t, lon: a.lon + (b.lon - a.lon) * t };
}

/**
 * The gyroscope's turn rate (deg/s, + = right) over time, as the app
 * computes it (gravity smoothed the same way), and the heading it adds up
 * to: [{ w, yaw, heading }].
 */
export function gyroHeading(trip, order = gyroAxes(trip)) {
  const out = [];
  for (const m of upAlong(trip)) {
    const yaw = yawFromMotion(m.r, m.up, order) * DEG;
    out.push({ w: m.w, yaw, heading: (out.length ? out[out.length - 1].heading : 0) + yaw * m.dt });
  }
  return out;
}

/** The motion readings with `up` smoothed as the app does, and dt in s. */
function upAlong(trip) {
  const out = [];
  let up = null;
  let prev = null;
  for (const m of trip.motion) {
    const dt = prev ? Math.min(0.5, (m.w - prev) / 1000) : 0.1;
    prev = m.w;
    if (!up) up = { ...m.g };
    else {
      const k = 1 - Math.exp(-dt / MOTION_SENSOR.upSmoothing);
      up = { x: up.x + (m.g.x - up.x) * k, y: up.y + (m.g.y - up.y) * k, z: up.z + (m.g.z - up.z) * k };
    }
    out.push({ w: m.w, r: m.r, up, dt });
  }
  return out;
}

/**
 * The order this phone sends its gyroscope axes in (motionsensor.js),
 * learnt from the whole drive as the app learns it while driving.
 */
export function gyroAxes(trip) {
  const learnt = trip.events.filter((e) => e.type === 'axes').pop();
  const learner = new AxisLearner(learnt ? learnt.data[0] : undefined);
  let i = 0;
  for (const m of upAlong(trip)) {
    while (i < trip.fixes.length - 1 && trip.fixes[i + 1].w <= m.w) i++;
    const fix = trip.fixes[i];
    if (fix && fix.w <= m.w && fix.speed > MOTION_SENSOR.learnSpeed) learner.add(m.r, m.up, m.dt);
  }
  return learner.order;
}

/**
 * The heading the GPS gave, as { w, v }: the phone's own when it has one,
 * else the bearing from the last reading at least 6 m back (as gps.js).
 */
export function gpsHeadings(trip) {
  const out = [];
  let prev = null;
  for (const f of trip.fixes) {
    if (!f.ok) continue;
    if (f.heading != null && f.speed > 2) out.push({ w: f.w, v: f.heading });
    else if (prev && distance(prev, f) > 6) out.push({ w: f.w, v: bearingOf(prev, f) });
    if (!prev || distance(prev, f) > 6) prev = f;
  }
  return out;
}

const RAD = Math.PI / 180;
function distance(a, b) {
  const x = (b.lon - a.lon) * RAD * Math.cos(((a.lat + b.lat) / 2) * RAD);
  const y = (b.lat - a.lat) * RAD;
  return Math.hypot(x, y) * 6371008.8;
}
function bearingOf(a, b) {
  const x = (b.lon - a.lon) * Math.cos(((a.lat + b.lat) / 2) * RAD);
  const y = b.lat - a.lat;
  return (Math.atan2(x, y) / RAD + 360) % 360;
}

/** When `series` (sorted { w, v }) first passes `level` going `sign` way, after `from`. */
function crossing(series, level, sign, from, to) {
  let prev = null;
  for (const p of series) {
    if (p.w < from || p.v == null) continue;
    if (p.w > to) break;
    if (prev && (prev.v - level) * sign < 0 && (p.v - level) * sign >= 0) {
      const t = (level - prev.v) / (p.v - prev.v || 1);
      return prev.w + (p.w - prev.w) * t;
    }
    prev = p;
  }
  return null;
}

/** A heading series unwrapped (no jumps at 360), as { w, v }. */
function unwrap(points) {
  const out = [];
  let last = null;
  let acc = 0;
  for (const p of points) {
    if (p.v == null) continue;
    if (last != null) acc += wrap(p.v - last);
    else acc = p.v;
    last = p.v;
    out.push({ w: p.w, v: acc });
  }
  return out;
}

/**
 * The corners the car really drove, from the gyroscope: turns of at least
 * `minTurn` degrees. For each, how long after the real car the car on
 * screen and the GPS heading were halfway round it.
 */
export function findTurns(trip, { minTurn = 35, minRate = 6 } = {}) {
  const gyro = gyroHeading(trip);
  if (gyro.length < 20) return [];
  // Turning: the rate above minRate, gaps under 0.6 s bridged.
  const turns = [];
  let cur = null;
  for (const p of gyro) {
    if (Math.abs(p.yaw) >= minRate) {
      if (cur && p.w - cur.lastW < 600 && Math.sign(p.yaw) === cur.sign) cur.lastW = p.w;
      else {
        if (cur) turns.push(cur);
        cur = { sign: Math.sign(p.yaw), firstW: p.w, lastW: p.w };
      }
    }
  }
  if (cur) turns.push(cur);
  const at = (w) => {
    let best = gyro[0];
    for (const p of gyro) {
      if (p.w > w) break;
      best = p;
    }
    return best.heading;
  };
  const screen = unwrap(trip.states.map((s) => ({ w: s.w, v: s.heading })));
  const gps = unwrap(gpsHeadings(trip));
  const screenAt = (w) => {
    let best = null;
    for (const p of screen) {
      if (p.w > w) break;
      best = p;
    }
    return best ? best.v : null;
  };
  const out = [];
  for (const t of turns) {
    const h0 = at(t.firstW - 300);
    const h1 = at(t.lastW + 300);
    const angle = h1 - h0;
    if (Math.abs(angle) < minTurn) continue;
    const sign = Math.sign(angle);
    const half = h0 + angle / 2;
    const real = crossing(gyro.map((p) => ({ w: p.w, v: p.heading })), half, sign, t.firstW - 500, t.lastW + 500);
    // The car on screen and the GPS, against their own heading before the turn.
    const s0 = screenAt(t.firstW - 500);
    const shown = s0 == null ? null : crossing(screen, s0 + angle / 2, sign, t.firstW - 2000, t.lastW + 10000);
    const g0 = gps.filter((p) => p.w <= t.firstW).pop();
    const gpsHalf = g0 ? crossing(gps, g0.v + angle / 2, sign, t.firstW - 2000, t.lastW + 10000) : null;
    const st = trip.states.filter((s) => s.w >= t.firstW && s.w <= t.lastW);
    const speed = st.length ? st.reduce((a, s) => a + (s.speed || 0), 0) / st.length : null;
    const corner = trip.events.find((e) => e.type === 'corner' && e.w >= t.firstW - 1000 && e.w <= t.lastW + 3000);
    out.push({
      w: real ?? t.firstW,
      angle: Math.round(angle),
      seconds: (t.lastW - t.firstW) / 1000,
      speed,
      screenLate: real != null && shown != null ? (shown - real) / 1000 : null,
      gpsLate: real != null && gpsHalf != null ? (gpsHalf - real) / 1000 : null,
      synced: !!corner,
      lead: st.length ? st[st.length - 1].lead : null,
    });
  }
  return out;
}

/** Runs of state where `test` holds for at least `minMs`: [{ from, to, items }]. */
function runs(list, test, minMs, maxGap = 1500) {
  const out = [];
  let cur = null;
  for (const x of list) {
    if (test(x)) {
      if (cur && x.w - cur.to <= maxGap) {
        cur.to = x.w;
        cur.items.push(x);
      } else {
        if (cur) out.push(cur);
        cur = { from: x.w, to: x.w, items: [x] };
      }
    }
  }
  if (cur) out.push(cur);
  return out.filter((r) => r.to - r.from >= minMs);
}

const median = (a) => {
  if (!a.length) return null;
  const s = [...a].sort((x, y) => x - y);
  return s[Math.floor(s.length / 2)];
};
const pct = (a, p) => {
  if (!a.length) return null;
  const s = [...a].sort((x, y) => x - y);
  return s[Math.min(s.length - 1, Math.floor(s.length * p))];
};

/**
 * Small swerves on a straight road that look like lane changes: the
 * heading leaves and comes back by 2 to 12 degrees within 2 to 7 s, above
 * 30 km/h. Experimental: the driver has to say whether they were real.
 */
export function laneChanges(trip) {
  const gyro = gyroHeading(trip);
  const out = [];
  const speedAt = (w) => {
    const s = trip.states.filter((x) => x.w <= w).pop();
    return s ? s.speed : 0;
  };
  for (let i = 0; i < gyro.length; i++) {
    const a = gyro[i];
    if (Math.abs(a.yaw) < 2.5) continue;
    if (out.length && a.w - out[out.length - 1].to < 3000) continue;
    // Out one way, then back the other way, ending on the old heading.
    let peak = a;
    let j = i;
    for (; j < gyro.length && gyro[j].w - a.w < 7000; j++) {
      if (Math.abs(gyro[j].heading - a.heading) > Math.abs(peak.heading - a.heading)) peak = gyro[j];
    }
    const excursion = peak.heading - gyro[Math.max(0, i - 5)].heading;
    if (Math.abs(excursion) < 2 || Math.abs(excursion) > 12) continue;
    const back = gyro.slice(i, j).find((p) => p.w > peak.w && Math.abs(p.heading - gyro[Math.max(0, i - 5)].heading) < 1.5);
    if (!back || back.w - a.w < 2000) continue;
    // Straight road before and after: no corner around it.
    const before = gyro.find((p) => p.w >= a.w - 4000);
    const after = gyro.find((p) => p.w >= back.w + 3000);
    if (!before || !after || Math.abs(after.heading - before.heading) > 6) continue;
    if (speedAt(a.w) < 8.3) continue;
    out.push({ from: a.w, to: back.w, side: excursion > 0 ? 'højre' : 'venstre', degrees: Math.round(Math.abs(excursion)) });
    i = j;
  }
  return out;
}

/** Everything that went wrong, plus the facts around it. */
export function analyse(trip) {
  const fixes = trip.fixes;
  const ok = fixes.filter((f) => f.ok);
  const intervals = ok.slice(1).map((f, i) => (f.w - ok[i].w) / 1000);
  const hidden = runs(trip.events.filter((e) => e.type === 'vis').map((e) => ({ w: e.w, hidden: e.data[0] === 'hidden' })), (x) => x.hidden, 0);
  const visibleAt = (w) => {
    const last = trip.events.filter((e) => e.type === 'vis' && e.w <= w).pop();
    return !last || last.data[0] !== 'hidden';
  };
  const gpsGaps = [];
  for (let i = 1; i < ok.length; i++) {
    const gap = ok[i].w - ok[i - 1].w;
    // Not while the app was in the background (Chrome stops the GPS then).
    const hiddenDuring = trip.events.some((e) => e.type === 'vis' && e.data[0] === 'hidden' && e.w > ok[i - 1].w && e.w < ok[i].w);
    if (gap > 3000 && visibleAt(ok[i - 1].w) && !hiddenDuring) gpsGaps.push({ from: ok[i - 1].w, to: ok[i].w, seconds: gap / 1000 });
  }
  const driving = trip.states.filter((s) => s.state === 'NAVIGATING' || s.state === 'HOME');
  const noMap = runs(driving, (s) => s.tileUnder === 0, 2000).map((r) => ({
    from: r.from,
    to: r.to,
    seconds: (r.to - r.from) / 1000,
    errors: trip.events.filter((e) => e.type === 'net' && e.data[2] && e.w >= r.from - 5000 && e.w <= r.to).map((e) => e.data[2]),
  }));
  const slow = runs(driving, (s) => s.fps > 0 && s.fps < 25, 3000).map((r) => ({
    from: r.from, to: r.to, seconds: (r.to - r.from) / 1000, fps: Math.min(...r.items.map((s) => s.fps)),
  }));
  // Server (index in WORLD.overpass) and tiles per request since 1.5.2.
  const net = trip.events.filter((e) => e.type === 'net').map((e) => ({ w: e.w, ms: e.data[0], ahead: !!e.data[1], error: e.data[2], server: e.data[3] ?? null, tiles: e.data[4] ?? null, detail: e.data[5] || '' }));
  const routes = trip.events.filter((e) => e.type === 'osrm').map((e) => ({ w: e.w, ms: e.data[0].ms, error: e.data[0].error || null }));
  const offs = trip.events.filter((e) => e.type === 'off').map((e) => {
    const next = trip.events.find((x) => x.type === 'nav' && /^reroute/.test(x.data[0]) && x.w >= e.w);
    return { w: e.w, ...e.data[0], newRouteAfter: next ? (next.w - e.w) / 1000 : null, failed: next ? next.data[0] === 'reroute-failed' : null };
  });
  const errors = trip.events.filter((e) => e.type === 'err' || (e.type === 'log' && e.data[0] === 'error'))
    .map((e) => ({ w: e.w, text: e.type === 'err' ? e.data[0] : e.data[1] }));
  const warnings = trip.events.filter((e) => e.type === 'log' && e.data[0] === 'warn').map((e) => ({ w: e.w, text: e.data[1] }));
  const fps = driving.map((s) => s.fps).filter((x) => x > 0);
  return {
    gps: {
      readings: fixes.length,
      rejected: fixes.length - ok.length,
      interval: median(intervals),
      accuracy: { median: median(ok.map((f) => f.acc)), p90: pct(ok.map((f) => f.acc), 0.9) },
      age: { median: median(ok.map((f) => f.age)), p90: pct(ok.map((f) => f.age), 0.9) },
      chipSpeed: ok.filter((f) => f.speed != null).length,
      chipHeading: ok.filter((f) => f.heading != null).length,
      gaps: gpsGaps,
    },
    turns: findTurns(trip),
    laneChanges: laneChanges(trip),
    offs,
    routes,
    map: {
      downloads: net.length,
      wanted: { median: median(net.filter((n) => !n.ahead && !n.error).map((n) => n.ms)), p90: pct(net.filter((n) => !n.ahead && !n.error).map((n) => n.ms), 0.9) },
      errors: net.filter((n) => n.error).map((n) => ({ w: n.w, error: n.error, ahead: n.ahead, server: n.server, detail: n.detail })),
      tiles: net.filter((n) => !n.error && n.tiles != null).reduce((sum, n) => sum + n.tiles, 0),
      servers: [...new Set(net.filter((n) => n.server != null).map((n) => n.server))].sort().map((server) => {
        const mine = net.filter((n) => n.server === server);
        return { server, requests: mine.length, failed: mine.filter((n) => n.error).length };
      }),
      missing: noMap,
    },
    fps: { median: median(fps), p10: pct(fps, 0.1), slow },
    hidden: hidden.map((r) => ({ from: r.from, to: r.to })),
    errors,
    warnings,
    leadEnd: trip.states.length ? trip.states[trip.states.length - 1].lead : null,
  };
}

/** The analysis as a report for people (Danish, like the app). */
export function report(trip, a = analyse(trip)) {
  const c = trip.clock;
  const where = (w) => {
    const p = placeAt(trip, w);
    return p ? `${p.lat.toFixed(5)},${p.lon.toFixed(5)}` : '?';
  };
  const s1 = (x) => (x == null ? '?' : x.toFixed(1));
  const L = [];
  const m = trip.meta || {};
  L.push(`# Tur ${c(trip.start)} til ${c(trip.end)} (${Math.round((trip.end - trip.start) / 60000)} min)`);
  L.push('');
  L.push(`* App ${m.app || '?'}, ${trip.sessions} session(er). Bilens sving: ${m.settings ? m.settings.turnSource : '?'}, kamera ${m.settings ? m.settings.camera : '?'}.`);
  if (trip.motion.length) {
    const learnt = trip.events.filter((e) => e.type === 'axes').pop();
    L.push(`* Gyroskopets akser: ${gyroAxes(trip)} (appen brugte ${learnt ? learnt.data[0] : 'sin standard, ingen lært'}).`);
  }
  L.push(`* Telefon: ${m.ua || '?'}`);
  L.push('');
  L.push('## Problemer');
  const problems = [];
  // A turn off the route: the road on screen did not turn, it was not late.
  const offRoute = (t) => a.offs.some((o) => o.w >= t.w && o.w - t.w < 10000);
  for (const t of a.turns) {
    if (t.screenLate != null && t.screenLate > 0.7 && !offRoute(t)) {
      problems.push([t.w, `Sving ${t.angle > 0 ? 'til højre' : 'til venstre'} (${Math.abs(t.angle)}°): bilen på skærmen drejede ${s1(t.screenLate)} s efter den rigtige${t.synced ? ' (svinget blev synkroniseret)' : ''}`]);
    }
  }
  for (const g of a.gps.gaps) problems.push([g.from, `Ingen GPS i ${s1(g.seconds)} s`]);
  for (const n of a.map.missing) problems.push([n.from, `Intet kort under bilen i ${s1(n.seconds)} s${n.errors.length ? ` (fejl: ${[...new Set(n.errors)].join(', ')})` : ''}`]);
  for (const o of a.offs) {
    if (o.newRouteAfter == null || o.failed || o.newRouteAfter > 4) {
      problems.push([o.w, `Kørt fra ruten (${o.fast ? 'retning' : 'afstand'}, ${s1(o.distance)} m): ${o.failed ? 'ny rute fejlede' : o.newRouteAfter == null ? 'ingen ny rute' : `ny rute efter ${s1(o.newRouteAfter)} s`}`]);
    }
  }
  for (const r of a.routes) if (r.error || r.ms > 3000) problems.push([r.w, `Ruteserveren: ${r.error || `${s1(r.ms / 1000)} s`}`]);
  for (const s of a.fps.slow) problems.push([s.from, `Billedrate ned til ${s.fps} i ${s1(s.seconds)} s`]);
  for (const e of a.errors) problems.push([e.w, `Fejl: ${e.text}`]);
  problems.sort((x, y) => x[0] - y[0]);
  if (!problems.length) L.push('Ingen fundet.');
  for (const [w, text] of problems) L.push(`* ${c(w)} ${text} (${where(w)})`);
  L.push('');
  L.push('## Sving (gyroskopet er facit)');
  if (!a.turns.length) L.push(trip.motion.length ? 'Ingen skarpe sving.' : 'Ingen gyroskopdata i optagelsen.');
  for (const t of a.turns) {
    L.push(`* ${c(t.w)} ${t.angle > 0 ? 'højre' : 'venstre'} ${Math.abs(t.angle)}° på ${s1(t.seconds)} s ved ${s1(t.speed == null ? null : t.speed * 3.6)} km/t: skærmen ${t.screenLate == null ? '?' : `${s1(t.screenLate)} s`} efter, GPS-retningen ${t.gpsLate == null ? '?' : `${s1(t.gpsLate)} s`} efter${t.synced ? ', synkroniseret' : ''}${offRoute(t) ? ', væk fra ruten' : ''} (${where(t.w)})`);
  }
  L.push('');
  L.push('## GPS');
  const g = a.gps;
  L.push(`* ${g.readings} målinger, ${g.rejected} afvist, hver ${s1(g.interval)} s. Nøjagtighed ${s1(g.accuracy.median)} m (90 %: ${s1(g.accuracy.p90)} m).`);
  L.push(`* Alder ved ankomst ${g.age.median ?? '?'} ms (90 %: ${g.age.p90 ?? '?'} ms). Fart fra GPS-chippen i ${g.chipSpeed} af målingerne, retning i ${g.chipHeading}.`);
  L.push(`* Lært forsinkelse ved slut: ${a.leadEnd == null ? '?' : `${a.leadEnd} s`}.`);
  L.push('');
  L.push('## Kort');
  L.push(`* ${a.map.downloads} downloads. Kortet omkring bilen: ${a.map.wanted.median ?? '?'} ms (90 %: ${a.map.wanted.p90 ?? '?'} ms). ${a.map.errors.length} fejl${a.map.errors.length ? `: ${[...new Set(a.map.errors.map((e) => e.error))].join(', ')}` : ''}.`);
  if (a.map.servers.length) {
    L.push(`* ${a.map.tiles} felter hentet. ${a.map.servers.map((s) => `Server ${s.server + 1}: ${s.requests} forespørgsler, ${s.failed} fejlede`).join('; ')}.`);
  }
  for (const d of new Set(a.map.errors.map((e) => e.detail).filter(Boolean))) L.push(`* Serveren skrev: "${d}"`);
  L.push('');
  L.push('## Sporskift (forsøg: passer de?)');
  if (!a.laneChanges.length) L.push('Ingen fundet.');
  for (const l of a.laneChanges) L.push(`* ${c(l.from)} mod ${l.side}, ${l.degrees}° ud og tilbage på ${s1((l.to - l.from) / 1000)} s (${where(l.from)})`);
  L.push('');
  L.push('## Andet');
  L.push(`* Billedrate ${a.fps.median ?? '?'} (10 %: ${a.fps.p10 ?? '?'}). Appen i baggrunden ${a.hidden.length} gange.`);
  L.push(`* ${a.warnings.length} advarsler${a.warnings.length ? `, fx: ${[...new Set(a.warnings.map((x) => x.text))].slice(0, 5).join(' | ')}` : ''}.`);
  return L.join('\n');
}
