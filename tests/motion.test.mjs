// Unit tests for the arcade feel: the car's motion (carmotion.js), its
// animation frames (peugeot.js), the speed bar (hud.js) and the distant
// hills (sky.js). Run with: node --test tests/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CAR_MOTION } from '../js/config.js';
import { CarMotion, bumpHash, stepLevel } from '../js/carmotion.js';
import { PEUGEOT_ROWS, SPRITE_HEIGHT, SPRITE_WIDTH, TURN_PAD, TYRE_TOP, carRows, frameRows, glassShift, rearWidth, squeezeRows, turnRows, turnShift } from '../js/peugeot.js';
import { revSegmentsLit } from '../js/hud.js';
import { hillHeight } from '../js/sky.js';

const DT = 1 / 30;

/** Runs the motion for `seconds` at a speed (m/s) and turn rate (deg/s). */
function drive(motion, seconds, speed, degPerSecond, start = 0) {
  let heading = start;
  let out = null;
  const frames = [];
  for (let t = 0; t < seconds; t += DT) {
    out = motion.step(DT, speed, heading);
    frames.push(out);
    heading += degPerSecond * DT;
  }
  return { last: out, frames, heading };
}

test('CarMotion: straight road, no lean, no slide', () => {
  const m = new CarMotion();
  const { last } = drive(m, 3, 14, 0);
  assert.equal(last.roll, 0);
  assert.equal(last.slide, 0);
});

test('CarMotion: a right turn leans the roof left and swings the car out left', () => {
  const m = new CarMotion();
  // City corner: 25 km/h, 90 degrees in 2.5 s (about 0.63 rad/s, 4.4 m/s^2).
  const { last } = drive(m, 1.5, 7, 36);
  assert.equal(last.roll, -2, 'full lean to the left');
  assert.equal(last.turn, 2, 'the right flank shows');
  assert.ok(last.slide <= -CAR_MOTION.slidePixels + 1, `slide ${last.slide}`);
  // And a left turn the other way.
  const left = drive(new CarMotion(), 1.5, 7, -36).last;
  assert.equal(left.roll, 2);
  assert.equal(left.turn, -2);
  assert.ok(left.slide >= CAR_MOTION.slidePixels - 1);
});

test('CarMotion: a gentle sweep leans less than a sharp corner', () => {
  // Motorway bend: 110 km/h on a 1 km radius is about 1.7 deg/s.
  const { last } = drive(new CarMotion(), 3, 30.5, 1.75);
  assert.equal(last.roll, -1);
});

test('CarMotion: a jump in heading is not a corner', () => {
  const m = new CarMotion();
  drive(m, 1, 10, 0);
  const out = m.step(DT, 10, 120); // the route changed under the car
  assert.equal(out.roll, 0);
  assert.equal(m.yawRate, 0);
});

test('CarMotion: heading across north (359 -> 1) is a small right turn', () => {
  const m = new CarMotion();
  drive(m, 1, 10, 0, 359);
  m.step(DT, 10, 359.5);
  m.step(DT, 10, 0.5);
  assert.ok(m.yawRate > 0 && m.yawRate < 1, `yaw ${m.yawRate}`);
});

test('CarMotion: tyres roll only when moving, and never strobe', () => {
  const parked = drive(new CarMotion(), 2, 0, 0).frames;
  assert.ok(parked.every((f) => f.tread === 0 && f.bounce === 0), 'standing still: nothing moves');
  const fast = drive(new CarMotion(), 2, 40, 0).frames;
  let swaps = 0;
  for (let i = 1; i < fast.length; i++) if (fast[i].tread !== fast[i - 1].tread) swaps++;
  assert.ok(swaps > 0, 'tread rolls');
  assert.ok(swaps <= CAR_MOTION.treadMaxRate * 2 + 1, `at most treadMaxRate swaps a second (${swaps} in 2 s)`);
});

test('CarMotion: bumps come and go, more of them at speed', () => {
  const count = (speed) => drive(new CarMotion(), 20, speed, 0).frames.filter((f) => f.bounce).length;
  const slow = count(4);
  const fast = count(25);
  assert.ok(fast > slow, `fast ${fast} > slow ${slow}`);
  assert.ok(fast < 600 * 0.5, 'the body is not down all the time');
  for (let n = 0; n < 50; n++) {
    const h = bumpHash(n);
    assert.ok(h >= 0 && h < 1);
    assert.equal(h, bumpHash(n), 'repeatable');
  }
});

test('frameRows: every frame keeps the sprite size', () => {
  for (const roll of [-2, -1, 0, 1, 2]) {
    for (const tread of [0, 1]) {
      for (const bounce of [0, 1]) {
        const rows = frameRows({ roll, tread, bounce });
        assert.equal(rows.length, SPRITE_HEIGHT);
        assert.ok(rows.every((r) => r.length === SPRITE_WIDTH), `width ${roll}/${tread}/${bounce}`);
      }
    }
  }
  assert.deepEqual(frameRows(), PEUGEOT_ROWS, 'frame 0 is the plain car');
});

test('frameRows: bounce lowers the body, the tyres stay', () => {
  const rows = frameRows({ bounce: 1 });
  assert.equal(rows[0], '.'.repeat(SPRITE_WIDTH));
  assert.equal(rows[1], PEUGEOT_ROWS[0]);
  for (let y = TYRE_TOP; y < SPRITE_HEIGHT; y++) assert.equal(rows[y], PEUGEOT_ROWS[y]);
});

test('frameRows: tread swaps the tyre stripes', () => {
  const rows = frameRows({ tread: 1 });
  assert.notEqual(rows[TYRE_TOP], PEUGEOT_ROWS[TYRE_TOP]);
  assert.equal(rows[TYRE_TOP], PEUGEOT_ROWS[TYRE_TOP + 1]);
  assert.equal(rows[TYRE_TOP + 1], PEUGEOT_ROWS[TYRE_TOP]);
  for (let y = 0; y < TYRE_TOP; y++) assert.equal(rows[y], PEUGEOT_ROWS[y]);
});

test('frameRows: roll moves the roof most and the bumper not at all', () => {
  const rows = frameRows({ roll: 2 });
  const firstSolid = (r) => r.search(/[^.]/);
  assert.equal(firstSolid(rows[2]) - firstSolid(PEUGEOT_ROWS[2]), 2, 'roof 2 px right');
  assert.equal(firstSolid(rows[30]) - firstSolid(PEUGEOT_ROWS[30]), 1, 'boot 1 px right');
  assert.equal(rows[50], PEUGEOT_ROWS[50], 'bumper stays');
  const one = frameRows({ roll: -1 });
  assert.equal(firstSolid(one[2]) - firstSolid(PEUGEOT_ROWS[2]), -1, 'roof 1 px left');
  assert.equal(one[30], PEUGEOT_ROWS[30], 'boot stays at a small lean');
});

test('revSegmentsLit fills the speed bar with speed', () => {
  assert.equal(revSegmentsLit(null), 0);
  assert.equal(revSegmentsLit(0), 0);
  assert.equal(revSegmentsLit(-3), 0);
  const city = revSegmentsLit(50 / 3.6);
  const motorway = revSegmentsLit(110 / 3.6);
  assert.ok(city > 0 && motorway > city);
  assert.equal(revSegmentsLit(200 / 3.6), revSegmentsLit(130 / 3.6), 'full at 130 km/h');
});

test('hillHeight: low hills, all the way round', () => {
  for (let az = -180; az <= 540; az += 7) {
    for (const layer of [0, 1]) {
      const h = hillHeight(az, layer);
      assert.ok(h > 0 && h < 0.08, `layer ${layer} at ${az}: ${h}`);
      // Periodic: the same hills when you come back round.
      assert.ok(Math.abs(h - hillHeight(az + 360, layer)) < 1e-9);
    }
  }
});

test('cloudShape: flat bottom, two tones, cached', async () => {
  const { cloudShape } = await import('../js/sky.js');
  const a = cloudShape(120, 3);
  assert.equal(a, cloudShape(120, 3), 'same object from the cache');
  assert.ok(a.runs.length > 20);
  assert.ok(a.runs.every(([y, x0, x1]) => y >= 0 && y < a.height && x0 >= 0 && x1 <= a.width && x1 > x0));
  assert.ok(a.runs.some((r) => r[3]) && a.runs.some((r) => !r[3]), 'lit top and shaded bottom');
  const bottom = Math.max(...a.runs.map((r) => r[0]));
  assert.ok(bottom < a.height, 'room under the flat bottom');
  assert.notDeepEqual(cloudShape(120, 4).runs, a.runs, 'another seed, another cloud');
});

test('CarMotion: dust only in a hard corner at speed', () => {
  const straight = drive(new CarMotion(), 2, 20, 0).frames;
  assert.ok(straight.every((f) => f.dust === 0), 'no dust on a straight');
  const crawl = drive(new CarMotion(), 2, 3, 40).frames;
  assert.ok(crawl.every((f) => f.dust === 0), 'no dust when crawling round a corner');
  const corner = drive(new CarMotion(), 2, 8, 40).frames;
  const puffs = corner.filter((f) => f.dust > 0);
  assert.ok(puffs.length > 10, `dust in a hard corner (${puffs.length})`);
  assert.ok(puffs.every((f) => f.dust >= 1 && f.dust <= 3));
  assert.ok(new Set(puffs.map((f) => f.dust)).size === 3, 'the puffs animate');
});

test('CarMotion: on a route the car drifts into a corner before it turns', () => {
  // 20 km/h on a straight, with a right-hand corner coming up.
  const m = new CarMotion();
  let out = null;
  for (let t = 0; t < 0.6; t += DT) out = m.step(DT, 5.5, 0, 4);
  assert.equal(out.turn, 2, 'already showing the right flank');
  assert.ok(out.dust > 0, 'and kicking up dust');
  // Without a route nothing happens until the heading turns.
  const free = drive(new CarMotion(), 0.6, 5.5, 0).last;
  assert.equal(free.turn, 0);
  // A gentle bend ahead does not beat a sharp corner the car is in.
  const sharp = new CarMotion();
  for (let t = 0, h = 0; t < 1; t += DT, h += 60 * DT) out = sharp.step(DT, 7, h, -0.5);
  assert.equal(out.turn, 2, 'the corner it is in wins');
});

test('stepLevel only changes frame once clearly past the halfway mark', () => {
  assert.equal(stepLevel(0, 0.6, 0.15), 0, 'just past half: stay');
  assert.equal(stepLevel(0, 0.7, 0.15), 1, 'clearly past: next frame');
  assert.equal(stepLevel(1, 0.4, 0.15), 1, 'just below half on the way back: stay');
  assert.equal(stepLevel(1, 0.3, 0.15), 0);
  assert.equal(stepLevel(0, -1.8, 0.15), -2);
  assert.equal(stepLevel(2, 9, 0.15), 2, 'clamped');
  assert.ok(!Object.is(stepLevel(-1, -0.2, 0.15), -0), 'no minus zero');
});

test('CarMotion: a lean hovering at a frame boundary does not flick', () => {
  // About 0.25 lean (half a frame level), with a little wobble in the turn rate.
  const m = new CarMotion();
  let heading = 0;
  const turns = [];
  for (let i = 0; i < 300; i++) {
    const rate = 12.3 + Math.sin(i / 3) * 1.5; // deg/s at 8 m/s
    heading += rate / 30;
    turns.push(m.step(1 / 30, 8, heading).turn);
  }
  const changes = turns.slice(60).filter((t, i, a) => i > 0 && t !== a[i - 1]).length;
  assert.ok(changes <= 1, `frame changed ${changes} times`);
});

test('turn frames show the flank on the side the car turns to, the car centred', () => {
  const opaque = (rows) => rows.join('').replace(/\./g, '').length;
  const edges = (rows) => {
    let left = Infinity;
    let right = -1;
    for (const r of rows) {
      const a = r.search(/[^.]/);
      if (a >= 0) left = Math.min(left, a);
      for (let x = r.length - 1; x >= 0; x--) if (r[x] !== '.') { right = Math.max(right, x); break; }
    }
    return { left, right, centre: (left + right) / 2 };
  };
  const straight = carRows();
  assert.ok(straight.every((r) => r.length === SPRITE_WIDTH + 2 * TURN_PAD), 'padded width');
  assert.deepEqual(straight.map((r) => r.slice(TURN_PAD, TURN_PAD + SPRITE_WIDTH)), PEUGEOT_ROWS, 'turn 0 is the plain car');
  const plate = 52;
  const plateText = PEUGEOT_ROWS[plate].slice(39, 65); // B...B: the number plate
  for (const turn of [-2, -1, 1, 2]) {
    const rows = carRows({ roll: -turn, turn });
    assert.equal(rows.length, SPRITE_HEIGHT);
    assert.ok(rows.every((r) => r.length === SPRITE_WIDTH + 2 * TURN_PAD), `width ${turn}`);
    assert.ok(opaque(rows) > opaque(straight), `turn ${turn} adds the side`);
    assert.ok(Math.abs(edges(rows).centre - edges(straight).centre) <= 2, `turn ${turn} keeps the car centred`);
    // The rear moves away from the flank, the plate with it, not mirrored.
    const at = rows[plate].indexOf(plateText);
    assert.ok(at >= 0, `turn ${turn}: the plate is whole`);
    assert.ok(Math.sign(at - straight[plate].indexOf(plateText)) === -Math.sign(turn), `turn ${turn}: the rear moves`);
    assert.ok(Math.sign(turnShift(turn)) === -Math.sign(turn));
    assert.ok(rearWidth(turn) < SPRITE_WIDTH, 'seen at an angle the rear is narrower');
  }
  assert.ok(edges(carRows({ turn: 2 })).right > edges(carRows({ turn: 1 })).right, 'harder turn, more side');
  assert.ok(edges(carRows({ turn: -2 })).left < edges(carRows({ turn: -1 })).left, 'harder turn left, more side');
  // The full turn shows about twice the side of half a turn.
  const side = (turn) => edges(carRows({ turn })).right - edges(straight).right;
  assert.ok(side(2) >= 2 * side(1) - 4, `side ${side(1)} then ${side(2)}`);
});

test('squeezeRows: the rear gets narrower without losing any small detail', () => {
  const runs = (row) => row.match(/(.)\1*/g);
  for (const turn of [-2, -1, 1, 2]) {
    const rows = squeezeRows(PEUGEOT_ROWS, turn);
    assert.equal(rows[0].length, rearWidth(turn), `turn ${turn} width`);
    rows.forEach((row, y) => {
      const before = runs(PEUGEOT_ROWS[y]);
      const after = runs(row);
      assert.deepEqual(after.map((r) => r[0]), before.map((r) => r[0]), `turn ${turn} row ${y}: same pixels in the same order`);
      before.forEach((r, i) => {
        if (r.length <= 4) assert.equal(after[i].length, r.length, `turn ${turn} row ${y}: a small detail keeps its size`);
      });
    });
  }
  // The far half loses most: turning right that is the left one, measured
  // from the number plate in the middle.
  const plate = PEUGEOT_ROWS[52].slice(39, 65);
  const halves = (row) => [row.indexOf(plate), row.length - row.indexOf(plate) - plate.length];
  const [left0, right0] = halves(PEUGEOT_ROWS[52]);
  const [left2, right2] = halves(squeezeRows(PEUGEOT_ROWS, 2)[52]);
  assert.ok(left0 - left2 > right0 - right2, 'turning right, the left half loses most');
  const [left3, right3] = halves(squeezeRows(PEUGEOT_ROWS, -2)[52]);
  assert.ok(right0 - right3 > left0 - left3, 'turning left, the right half loses most');
  assert.equal(squeezeRows(PEUGEOT_ROWS, 0), PEUGEOT_ROWS);
});

test('the car flares out towards the bottom, tyres inside the body', () => {
  const span = (y) => {
    const r = PEUGEOT_ROWS[y];
    const a = r.search(/[^.]/);
    let b = r.length - 1;
    while (r[b] === '.') b--;
    return { a, b, w: b - a + 1 };
  };
  const roof = span(1);
  const boot = span(25);
  const lights = span(35);
  const bumper = span(45);
  assert.ok(roof.w < boot.w && boot.w < lights.w && lights.w < bumper.w, 'wider towards the bottom');
  // Like the real 405, the boot lid and the tail lights are almost as wide
  // as the bumper: the flare is in the glasshouse, not the rear end.
  assert.ok(bumper.w - lights.w <= 2, `bumper ${bumper.w} vs lights ${lights.w}`);
  assert.ok(bumper.w - boot.w <= 4, `bumper ${bumper.w} vs boot ${boot.w}`);
  assert.ok(boot.w - roof.w >= 40, `boot ${boot.w} vs roof ${roof.w}`);
  const mirrors = span(19);
  assert.ok(bumper.w > mirrors.w, 'the bumper reaches past the mirrors');
  const tyres = span(66);
  assert.ok(tyres.a >= span(52).a && tyres.b <= span(52).b, 'tyres under the body');
  assert.equal(PEUGEOT_ROWS[66][Math.floor(SPRITE_WIDTH / 2)], '.', 'a gap between the tyres');
});

test('in a turn the glasshouse moves towards the turn, the roof most', () => {
  const left = (r) => r.search(/[^.]/);
  const right = (r) => r.length - 1 - [...r].reverse().join('').search(/[^.]/);
  for (const bounce of [0, 1]) {
    const straight = turnRows(frameRows({ bounce }), 0, bounce);
    const turnRight = turnRows(frameRows({ roll: -2, turn: 2, bounce }), 2, bounce);
    const turnLeft = turnRows(frameRows({ roll: 2, turn: -2, bounce }), -2, bounce);
    const roof = 1 + bounce;
    const base = 16 + bounce;
    const bumper = 45 + bounce;
    // Measured against the bumper, which keeps still on the rear.
    const moved = (rows, y, edge) => edge(rows[y]) - edge(rows[bumper]) - (edge(straight[y]) - edge(straight[bumper]));
    assert.equal(moved(turnRight, roof, left), glassShift(2, 1), 'the roof moves right');
    assert.equal(moved(turnRight, base, left), glassShift(2, 16), 'the rear window moves right');
    assert.equal(moved(turnLeft, roof, right), -glassShift(2, 1), 'turning left, the roof moves left');
    assert.ok(glassShift(2, 1) > glassShift(2, 20) && glassShift(2, 20) >= 3, 'the roof moves most');
    // The rear window is whole: the flank only comes after it.
    for (let y = roof; y <= base; y++) {
      const plain = straight[y].replace(/^\.+|\.+$/g, '');
      assert.equal(turnRight[y].slice(left(turnRight[y]), left(turnRight[y]) + plain.length), plain, `row ${y} kept whole turning right`);
      const r = right(turnLeft[y]) + 1;
      assert.equal(turnLeft[y].slice(r - plain.length, r), plain, `row ${y} kept whole turning left`);
    }
  }
  assert.equal(glassShift(0, 5), 0);
  assert.ok(glassShift(1, 5) > 0 && glassShift(1, 5) < glassShift(2, 5), 'half a turn, less shift');
});

test('a turn frame shows the whole side, bonnet and both wheels included', () => {
  for (const turn of [2, -2]) {
    const rows = carRows({ roll: -turn, turn });
    // Reading each row from the car's rear corner outwards on the flank side.
    const out = rows.map((r) => (turn > 0 ? r : [...r].reverse().join('')));
    const reach = (y) => {
      let x = out[y].length - 1;
      while (x >= 0 && out[y][x] === '.') x--;
      return x;
    };
    const wing = Math.max(...[22, 23, 24, 25, 26, 27].map(reach));
    const bonnet = Math.max(...[13, 14, 15, 16, 17, 18].map(reach));
    assert.ok(wing - bonnet <= 1, `${turn}: the bonnet runs to the front (${bonnet} vs ${wing})`);
    // The far end of the side rises (it is further away): the sill ends higher.
    const corner = reach(30) - 27;
    const sillAt = (x) => out.findIndex((r, y) => y > 50 && r[x] === 'k');
    assert.ok(sillAt(corner + 24) < sillAt(corner + 8), `${turn}: the side rises towards the front`);
    // Two wheels with silver hubs: the rear one by the rear corner, the front one near the far end.
    const hubs = [];
    out.forEach((r, y) => [...r].forEach((c, x) => c === 'n' && y > 40 && hubs.push(x - corner)));
    assert.ok(hubs.some((x) => x >= -2 && x <= 6), `${turn}: the rear wheel shows (${hubs})`);
    assert.ok(hubs.some((x) => x >= 18 && x <= 28), `${turn}: the front wheel shows (${hubs})`);
  }
});
