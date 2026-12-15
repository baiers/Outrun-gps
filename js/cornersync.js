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
 * further on everywhere, also on the straights. When the car on screen is
 * already past the corner as the real one turns (the lead is too big), the
 * car is not moved back, but the lead is learnt down from it.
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
   * @param gpsHeading the GPS heading (degrees) when moving fast enough for
   *          one, else null
   * @returns null, or { target: metres along the route where the car really
   *          is, learn: true the first time in a corner, behind: true when
   *          that is behind the car on screen }
   */
  step(dt, yawRate, headingAt, along, speed, gpsHeading = null) {
    if (!Number.isFinite(yawRate)) {
      this.reset();
      return null;
    }
    const routeHere = headingAt(along);
    if (this.heading == null) this.heading = Number.isFinite(gpsHeading) ? gpsHeading : routeHere;
    this.heading = (((this.heading + (yawRate / DEG) * dt) % 360) + 360) % 360;

    // Driving straight on a straight bit of route: the car heads where the
    // route does (this takes out the gyroscope's drift), and the next
    // corner may teach the lead again. Only when the car does head that
    // way: the car on screen runs ahead, so after a corner the car went
    // straight past, it is already on the route's next straight.
    const turnRate = Math.abs(yawRate / DEG);
    this.still = turnRate < CORNER_SYNC.straightRate ? this.still + dt : 0;
    if (this.still > CORNER_SYNC.anchorAfter && isStraight(headingAt, along)) {
      const agrees =
        Math.abs(wrapDeg(this.heading - routeHere)) < CORNER_SYNC.anchorMaxOff ||
        (Number.isFinite(gpsHeading) && Math.abs(wrapDeg(gpsHeading - routeHere)) < CORNER_SYNC.anchorGpsOff);
      if (agrees) {
        this.heading = routeHere;
        this.learnt = false;
        return null;
      }
    }
    if (speed < CORNER_SYNC.minSpeed) return null;
    // A tight corner only (see CORNER_SYNC.maxRadius).
    if (speed > CORNER_SYNC.maxRadius * Math.abs(yawRate)) return null;

    // In a corner the car has turned further than the road under it...
    const off = wrapDeg(this.heading - routeHere);
    if (Math.abs(off) < CORNER_SYNC.minTurn) return null;
    // ...so it really is where the route ahead has turned as far.
    const found = (a) => {
      const d = wrapDeg(this.heading - headingAt(a));
      // Reached (or just passed) the car's heading; not a flip at 180
      // degrees, which is the route turning the other way.
      return Math.abs(d) < CORNER_SYNC.tolerance || (Math.sign(d) !== Math.sign(off) && Math.abs(d) < 45);
    };
    const hit = (target, behind) => {
      const learn = !this.learnt;
      this.learnt = true;
      return behind ? { target, learn, behind } : { target, learn };
    };
    for (let a = along + 1; a <= along + CORNER_SYNC.searchAhead; a += 1) if (found(a)) return hit(a, false);
    // The road under the car on screen has turned further than the car:
    // the car is shown past where it really is, back in the corner.
    for (let a = along - 1; a >= along - CORNER_SYNC.searchAhead; a -= 1) if (found(a)) return hit(a, true);
    // The route never turns that way here: the car took another road.
    return null;
  }
}

function isStraight(headingAt, along) {
  const span = CORNER_SYNC.straightSpan;
  return Math.abs(wrapDeg(headingAt(along + span) - headingAt(along - span))) < CORNER_SYNC.straightRoute;
}
