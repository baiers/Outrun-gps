/*
 * carmotion.js
 * ------------
 * Makes the car sprite feel alive, the way arcade racers do it:
 *
 *   tread   the tyres roll: two tread frames swap faster the faster you go
 *   bounce  the body sinks a pixel on its springs over bumps in the road
 *           (the tyres stay on the ground)
 *   roll    in a corner the body leans out of the bend, 0 to 2 pixels
 *   slide   and the whole car swings a little towards the outside
 *   dust    and in a hard corner the rear tyres kick up puffs of dust
 *
 * Everything is worked out from the speed and from how fast the heading
 * turns (the sideways force you feel in a bend), so it follows the real
 * road: a roundabout at 30 km/h leans harder than a long sweep at 80.
 *
 * Pure logic, no drawing: peugeot.js draws the frame, renderer.js places it.
 */

import { CAR_MOTION } from './config.js';
import { approach, clamp, wrapDeg } from './utils.js';

const DEG = Math.PI / 180;

export class CarMotion {
  constructor() {
    this.reset();
  }

  reset() {
    this.prevHeading = null;
    this.yawRate = 0; // rad/s, positive = turning right
    this.lean = 0; // -1..1, positive = pushed to the left (a right turn)
    this.tread = 0;
    this.travel = 0;
    this.slide = 0;
    this.dustTime = 0;
  }

  /**
   * Advances by `dt` seconds.
   * @param speed    metres per second
   * @param heading  degrees (0 = north, clockwise) or null when unknown
   * @returns { roll (-2..2, + = roof to the right), tread (0/1),
   *            bounce (0/1), slide (sprite pixels, + = right),
   *            dust (0 = none, 1..3 = puff animation frame) }
   */
  step(dt, speed, heading) {
    const v = Math.max(0, speed || 0);
    if (dt > 0) {
      let rate = 0;
      if (heading != null && this.prevHeading != null) rate = (wrapDeg(heading - this.prevHeading) * DEG) / dt;
      // A jump (a new route, a teleport in demo mode) is not a corner.
      if (Math.abs(rate) > CAR_MOTION.maxYawRate) rate = 0;
      this.yawRate += (rate - this.yawRate) * (1 - Math.exp(-dt / CAR_MOTION.yawSmoothing));
    }
    this.prevHeading = heading;

    // Sideways force in a bend: speed times turn rate (m/s^2).
    const lateral = v * this.yawRate;
    const target = clamp(lateral / CAR_MOTION.lateralFull, -1, 1);
    this.lean = approach(this.lean, target, CAR_MOTION.leanRate, dt);
    this.slide = -this.lean * CAR_MOTION.slidePixels;

    // Tyres: half a tread cycle per frame swap, capped so it never strobes.
    this.tread += dt * Math.min(v * CAR_MOTION.treadPerMetre, CAR_MOTION.treadMaxRate);

    // Bumps: the road is cut into short cells; some of them have a bump,
    // more of them the faster you drive.
    this.travel += v * dt;
    const cell = Math.floor(this.travel / CAR_MOTION.bumpEvery);
    const inCell = this.travel / CAR_MOTION.bumpEvery - cell;
    const chance = clamp(v / CAR_MOTION.bumpSpeed, 0, CAR_MOTION.bumpMax);
    const bounce = v > 1 && inCell < 0.45 && bumpHash(cell) < chance ? 1 : 0;

    const drifting = v > CAR_MOTION.dustSpeed && Math.abs(this.lean) > CAR_MOTION.dustLean;
    this.dustTime = drifting ? this.dustTime + dt : 0;
    const dust = drifting ? 1 + (Math.floor(this.dustTime * CAR_MOTION.dustRate) % 3) : 0;

    return {
      dust,
      roll: -Math.round(this.lean * 2) || 0, // || 0: no minus zero
      tread: Math.floor(this.tread) % 2,
      bounce,
      slide: Math.round(this.slide) || 0,
    };
  }
}

/** A repeatable pseudo random number in [0, 1) for a bump cell. */
export function bumpHash(n) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}
