/*
 * cornersync.js
 * -------------
 * Puts the car in the corner when it really is in the corner.
 *
 * The GPS position reaches the app late, so on a route the road on screen
 * turns a moment after the real car does. With the setting "Bilens sving:
 * Telefonen" the gyroscope knows the car's real heading the moment it
 * turns. On a straight bit of route that heading is set to the route's
 * (the gyroscope drifts slowly); in a corner it runs ahead of the road
 * under the car on screen. The route says where the road reaches that
 * heading: that is where the car really is. The car on screen catches up
 * to it (routing.js ProgressSmoother.atLeast), and once per corner the app
 * learns from the gap how late the GPS is (learnLead), so it is shown
 * further on everywhere, also on the straights.
 *
 * Pure logic: app.js feeds it the gyroscope and the route.
 */

import { CORNER_SYNC } from './config.js';
import { wrapDeg } from './utils.js';

const DEG = Math.PI / 180;

export class CornerSync {
  constructor() {
    this.reset();
  }

  reset() {
    this.heading = null; // the car's real heading (degrees), from the gyroscope
    this.still = 0; // seconds the car has driven straight
    this.learnt = false; // this corner already taught the lead
  }

  /**
   * @param dt        seconds
   * @param yawRate   the gyroscope's turn rate (rad/s, + = right) or null
   * @param headingAt (along) => the route's heading there (degrees)
   * @param along     where the car is on screen (metres along the route)
   * @param speed     m/s
   * @returns null, or { target: metres along the route where the car really
   *          is, learn: true the first time in a corner }
   */
  step(dt, yawRate, headingAt, along, speed) {
    if (!Number.isFinite(yawRate)) {
      this.reset();
      return null;
    }
    const routeHere = headingAt(along);
    if (this.heading == null) this.heading = routeHere;
    this.heading = (((this.heading + (yawRate / DEG) * dt) % 360) + 360) % 360;

    // Driving straight on a straight bit of route: the car heads where the
    // route does (this takes out the gyroscope's drift), and the next
    // corner may teach the lead again.
    const turnRate = Math.abs(yawRate / DEG);
    this.still = turnRate < CORNER_SYNC.straightRate ? this.still + dt : 0;
    if (this.still > CORNER_SYNC.anchorAfter && isStraight(headingAt, along)) {
      this.heading = routeHere;
      this.learnt = false;
      return null;
    }
    if (speed < CORNER_SYNC.minSpeed) return null;
    // A tight corner only (see CORNER_SYNC.maxRadius).
    if (speed > CORNER_SYNC.maxRadius * Math.abs(yawRate)) return null;

    // In a corner the car has turned further than the road under it...
    const off = wrapDeg(this.heading - routeHere);
    if (Math.abs(off) < CORNER_SYNC.minTurn) return null;
    // ...so it really is where the route ahead has turned as far.
    for (let a = along + 1; a <= along + CORNER_SYNC.searchAhead; a += 1) {
      const d = wrapDeg(this.heading - headingAt(a));
      // Reached (or just passed) the car's heading; not a flip at 180
      // degrees, which is the route turning the other way.
      if (Math.abs(d) < CORNER_SYNC.tolerance || (Math.sign(d) !== Math.sign(off) && Math.abs(d) < 45)) {
        const learn = !this.learnt;
        this.learnt = true;
        return { target: a, learn };
      }
    }
    // The route ahead never turns that way: the car took another road.
    return null;
  }
}

function isStraight(headingAt, along) {
  const span = CORNER_SYNC.straightSpan;
  return Math.abs(wrapDeg(headingAt(along + span) - headingAt(along - span))) < CORNER_SYNC.straightRoute;
}
