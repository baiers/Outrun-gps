// Unit tests for the arcade feel: the car's motion (carmotion.js), its
// sheet of frames (carsprite.js, assets/car), the speed bar (hud.js) and
// the distant hills (sky.js). Run with: node --test tests/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CAR_MOTION } from '../js/config.js';
import { CarMotion, bumpHash, stepLevel } from '../js/carmotion.js';
import { readFileSync } from 'node:fs';
import { brakeColour, frameForAngle, isLight, lightUp } from '../js/carsprite.js';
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
  assert.equal(last.turn, 0);
  assert.equal(last.slide, 0);
});

test('CarMotion: a right turn shows the right side and swings the car out left', () => {
  const m = new CarMotion();
  // City corner: 25 km/h, 90 degrees in 2.5 s (about 0.63 rad/s, 4.4 m/s^2).
  const { last } = drive(m, 1.5, 7, 36);
  assert.equal(last.turn, CAR_MOTION.turnSteps, 'turned as far as it goes: the right side shows');
  assert.ok(last.slide <= -CAR_MOTION.slidePixels + 1, `slide ${last.slide}`);
  // And a left turn the other way.
  const left = drive(new CarMotion(), 1.5, 7, -36).last;
  assert.equal(left.turn, -CAR_MOTION.turnSteps);
  assert.ok(left.slide >= CAR_MOTION.slidePixels - 1);
});

test('CarMotion: a gentle sweep leans less than a sharp corner', () => {
  // Motorway bend: 110 km/h on a 1 km radius is about 1.7 deg/s.
  const { last } = drive(new CarMotion(), 3, 30.5, 1.75);
  assert.equal(last.turn * CAR_MOTION.turnStepDeg, 10, '10 degrees from behind, a third of a sharp corner');
});

test('CarMotion: a jump in heading is not a corner', () => {
  const m = new CarMotion();
  drive(m, 1, 10, 0);
  const out = m.step(DT, 10, 120); // the route changed under the car
  assert.equal(out.turn, 0);
  assert.equal(m.yawRate, 0);
});

test('CarMotion: heading across north (359 -> 1) is a small right turn', () => {
  const m = new CarMotion();
  drive(m, 1, 10, 0, 359);
  m.step(DT, 10, 359.5);
  m.step(DT, 10, 0.5);
  assert.ok(m.yawRate > 0 && m.yawRate < 1, `yaw ${m.yawRate}`);
});

test('CarMotion: standing still, nothing moves', () => {
  const parked = drive(new CarMotion(), 2, 0, 0).frames;
  assert.ok(parked.every((f) => f.turn === 0 && f.bounce === 0 && f.dust === 0 && f.slide === 0));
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
  assert.ok(out.turn >= CAR_MOTION.turnSteps - 1, 'already showing the right side, one step short of full lock');
  assert.ok(out.dust > 0, 'and kicking up dust');
  for (let t = 0; t < 0.2; t += DT) out = m.step(DT, 5.5, 0, 4);
  assert.equal(out.turn, CAR_MOTION.turnSteps, 'full lock a moment later');
  // Without a route nothing happens until the heading turns.
  const free = drive(new CarMotion(), 0.6, 5.5, 0).last;
  assert.equal(free.turn, 0);
  // A gentle bend ahead does not beat a sharp corner the car is in.
  const sharp = new CarMotion();
  for (let t = 0, h = 0; t < 1; t += DT, h += 60 * DT) out = sharp.step(DT, 7, h, -0.5);
  assert.equal(out.turn, CAR_MOTION.turnSteps, 'the corner it is in wins');
});

test('stepLevel only changes frame once clearly past the halfway mark', () => {
  assert.equal(stepLevel(0, 0.6, 0.15), 0, 'just past half: stay');
  assert.equal(stepLevel(0, 0.7, 0.15), 1, 'clearly past: next frame');
  assert.equal(stepLevel(1, 0.4, 0.15), 1, 'just below half on the way back: stay');
  assert.equal(stepLevel(1, 0.3, 0.15), 0);
  assert.equal(stepLevel(0, -1.8, 0.15), -2);
  assert.equal(stepLevel(2, 9, 0.15), 2, 'clamped');
  assert.ok(!Object.is(stepLevel(-1, -0.2, 0.15), -0), 'no minus zero');
  assert.equal(stepLevel(2, 9, 0.15, 3), 3, 'clamped to the steps asked for');
  assert.equal(stepLevel(0, -2.8, 0.15, 3), -3);
});

test('CarMotion: a lean hovering at a frame boundary does not flick', () => {
  // A lean right between two frames, with a little wobble in the turn rate:
  // 8 m/s at 9.3 deg/s is 1.3 m/s^2, half of lateralFull.
  const m = new CarMotion();
  let heading = 0;
  const turns = [];
  for (let i = 0; i < 300; i++) {
    const rate = 9.3 + Math.sin(i / 3) * 1.1; // deg/s at 8 m/s
    heading += rate / 30;
    turns.push(m.step(1 / 30, 8, heading).turn);
  }
  const changes = turns.slice(60).filter((t, i, a) => i > 0 && t !== a[i - 1]).length;
  assert.ok(changes <= 1, `frame changed ${changes} times`);
});

test('the car sheet: frames round the car, laid out as the JSON says', () => {
  const meta = JSON.parse(readFileSync(new URL('../assets/car/peugeot405.json', import.meta.url), 'utf8'));
  const png = readFileSync(new URL('../assets/car/peugeot405.png', import.meta.url));
  const shadow = readFileSync(new URL('../assets/car/peugeot405-shadow.png', import.meta.url));
  const size = (buf) => [buf.readUInt32BE(16), buf.readUInt32BE(20)]; // PNG IHDR
  const rows = Math.ceil(meta.frames.length / meta.columns);
  assert.deepEqual(size(png), [meta.columns * meta.frameWidth, rows * meta.frameHeight]);
  assert.deepEqual(size(shadow), size(png), 'the shadows share the layout');
  assert.equal(meta.frames[0].angle, 0, 'straight behind comes first');
  meta.frames.forEach((f, i) => {
    if (i) assert.ok(f.angle > meta.frames[i - 1].angle && f.angle < 360, 'by angle');
    assert.equal(f.x, (i % meta.columns) * meta.frameWidth);
    assert.equal(f.y, Math.floor(i / meta.columns) * meta.frameHeight);
  });
  assert.ok(meta.groundRow > meta.carHeight && meta.groundRow <= meta.frameHeight, 'the car stands inside the frame');
  assert.ok(meta.bodyWidth > 40 && meta.bodyWidth < meta.frameWidth / 2, `body ${meta.bodyWidth}`);
  assert.match(meta.credit.license, /CC BY/, 'the model is credited');
  assert.match(meta.credit.source_url, /^https:\/\//, 'with a link to it');
  // Every turn level has its own frame at exactly its angle, and shows
  // both tail lights and both rear tyres (for the brake glow and the dust).
  for (let turn = -CAR_MOTION.turnSteps; turn <= CAR_MOTION.turnSteps; turn++) {
    const angle = (turn * CAR_MOTION.turnStepDeg + 360) % 360;
    const f = meta.frames[frameForAngle(turn * CAR_MOTION.turnStepDeg, meta.frames)];
    assert.equal(f.angle, angle, `turn ${turn}: a frame at ${angle} degrees`);
    assert.equal(f.lights.length, 2, `turn ${turn}: two tail lights`);
    assert.equal(f.dust.length, 2, `turn ${turn}: two rear tyres`);
  }
});

test('frameForAngle: a right turn shows the car with its nose to the right', () => {
  const meta = JSON.parse(readFileSync(new URL('../assets/car/peugeot405.json', import.meta.url), 'utf8'));
  const { frames } = meta;
  const at = (angle) => frames[frameForAngle(angle, frames)].angle;
  assert.equal(at(0), 0);
  assert.equal(at(-5), 355, 'negative angles wrap round');
  assert.equal(at(361), 0);
  assert.equal(at(44), 40, 'the nearest frame where there is none at the angle');
  // Turning right the rear swings left: the tail lights sit left of centre.
  const step = CAR_MOTION.turnStepDeg;
  const centre = (turn) => {
    const f = frames[frameForAngle(turn * step, frames)];
    const xs = f.lights.flatMap(([x0, , x1]) => [x0, x1]);
    return (Math.min(...xs) + Math.max(...xs)) / 2;
  };
  const mid = meta.frameWidth / 2;
  assert.ok(Math.abs(centre(0) - mid) <= 2, 'straight: the rear is centred');
  assert.ok(centre(1) < centre(0) && centre(-1) > centre(0), 'one step turns it');
  assert.ok(centre(CAR_MOTION.turnSteps) < mid - 10, 'turning right, the rear swings left');
  assert.ok(centre(-CAR_MOTION.turnSteps) > mid + 10, 'turning left, the rear swings right');
  assert.ok(CAR_MOTION.turnSteps * step <= 40, 'no more than 40 degrees from behind');
});

test('brake lights: the reds of the sheet light up, nothing else does', () => {
  assert.ok(isLight(242, 60, 51), 'the tail light red');
  assert.ok(isLight(185, 85, 76), 'its darker edge');
  assert.ok(!isLight(238, 192, 129), 'not the amber indicator');
  assert.ok(!isLight(220, 225, 228), 'not the white paint');
  const lamp = brakeColour(242, 60, 51);
  const edge = brakeColour(185, 85, 76);
  assert.ok(lamp[0] === 255 && lamp[1] > 60, 'the lamp glows hotter');
  assert.ok(edge[0] > 185 && edge[1] < 85, 'its edge turns a fuller red');

  // A 9 x 3 strip: road, white paint, a light, white paint far off.
  const W = 9;
  const H = 3;
  const px = new Uint8ClampedArray(W * H * 4);
  for (let i = 0; i < W * H; i++) px.set([220, 225, 228, 255], i * 4);
  px.set([0, 0, 0, 0], (1 * W + 0) * 4); // bare road next to the light
  px.set([242, 60, 51, 255], (1 * W + 1) * 4); // the light
  const before = Uint8ClampedArray.from(px);
  lightUp(px, W, H);
  const at = (x, y) => Array.from(px.subarray((y * W + x) * 4, (y * W + x) * 4 + 4));
  assert.deepEqual(at(1, 1), [...brakeColour(242, 60, 51), 255], 'the light is lit');
  assert.ok(at(2, 1)[1] < 225 && at(2, 1)[0] >= 220, 'the paint next to it glows red');
  assert.ok(at(3, 1)[1] < 225 && at(3, 1)[1] > at(2, 1)[1], 'less so a pixel further');
  assert.ok(at(0, 1)[3] > 0 && at(0, 1)[3] < 255, 'a faint glow on the road behind it');
  for (let x = 4; x < W; x++) {
    for (let y = 0; y < H; y++) assert.deepEqual(at(x, y), Array.from(before.subarray((y * W + x) * 4, (y * W + x) * 4 + 4)), `(${x}, ${y}) untouched`);
  }
});
