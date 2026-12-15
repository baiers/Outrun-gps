/*
 * Browser tests for the whole app.
 *
 *   NODE_PATH=$(npm root -g) node tests/e2e/run.cjs            all scenarios
 *   NODE_PATH=$(npm root -g) node tests/e2e/run.cjs journey    one scenario
 *
 * Scenarios: journey, realgps, offline, lifecycle, crash, world, display,
 * sensor, cornersync, mapslow, mapserver, record, mapfail, nogl. The 30 minute
 * soak test is separate (soak.cjs). Routing and search
 * answers are recorded fixtures and map data comes from the seeded demo
 * world or a made-up city (lib.cjs), so the tests never call public servers.
 */

const { openApp, appState, waitForState, startTrip, routePoints, assert } = require('./lib.cjs');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const scenarios = {
  /** Demo mode: search, confirm, drive, arrive, history, settings persistence. */
  async journey() {
    const t = await openApp({ demo: true });
    const { page } = t;
    try {
      await waitForState(page, 'HOME');
      // The HUD follows the state on the next frame.
      await page.waitForSelector('#btn-set-destination', { state: 'visible', timeout: 3000 }).catch(() => {});
      assert(await page.isVisible('#btn-set-destination'), 'home shows SÆT DESTINATION');
      assert((await page.textContent('#hud-badges')).includes('DEMO'), 'DEMO badge');

      await startTrip(page, 'Fruens Bøge');
      await sleep(4000);
      assert(await page.isVisible('#hud-instr'), 'instruction visible');
      assert((await page.textContent('#hud-dist-value')).trim().length > 0, 'distance shown');
      assert(await page.isVisible('#hud-eta'), 'ETA visible');
      assert(!(await page.isVisible('#hud-gear')), 'gear hidden while navigating');

      // Tap shows the stop button for 5 s.
      await page.mouse.click(457, 250);
      await sleep(300);
      assert(await page.isVisible('#btn-stop'), 'tap shows STOP');
      await sleep(5500);
      assert(!(await page.isVisible('#btn-stop')), 'STOP hides after 5 s');

      // Jump the demo car close to the end and expect the arrival screen.
      // setPath (not a bare along change) so the GPS glitch filter does not
      // hold the jump back for its 30 s window.
      await page.evaluate(() => {
        const a = window.__outrun.app;
        a.gps.setPath(a.gps.path, a.nav.prepared.length - 70, false);
      });
      await waitForState(page, 'ARRIVED', 30000);
      assert(await page.isVisible('#screen-arrived'), 'arrival screen');
      await page.click('#btn-arrived-ok');
      await waitForState(page, 'HOME');
      assert((await page.evaluate(() => localStorage.getItem('outrun.activeRoute'))) === null, 'active route cleared');

      // History
      await page.click('#btn-set-destination');
      await page.waitForSelector('#search-results .result');
      assert((await page.textContent('#search-results')).includes('Fruens Bøge'), 'destination in history');
      await page.click('#btn-search-back');

      // Settings persist across a restart
      await page.click('#hud-gear');
      await waitForState(page, 'SETTINGS');
      await page.click('#set-theme button[data-value="midnight"]');
      await page.click('#set-units button[data-value="imperial"]');
      await page.click('#btn-settings-back');
      await page.reload();
      await waitForState(page, 'HOME');
      const s = await page.evaluate(() => window.__outrun.settings);
      assert(s.theme === 'midnight' && s.units === 'imperial', 'settings survived reload');
      assert((await page.textContent('#hud-speed-unit')).trim() === 'MPH', 'speed in mph');
      assert(t.errors.length === 0, `no page errors: ${t.errors.join(' | ')}`);
    } finally {
      await t.close();
    }
  },

  /** Real GPS (emulated): permission, snapping, GPS loss for 60 s, off-route reroute. */
  async realgps() {
    const pts = routePoints('short', 12); // one point per second at 12 m/s
    const t = await openApp({ demo: false, geolocation: pts[0] });
    const { page, context } = t;
    const move = (p) => context.setGeolocation({ latitude: p.lat, longitude: p.lon, accuracy: 8 });
    try {
      await waitForState(page, 'HOME');
      await startTrip(page, 'Fruens Bøge');
      for (let i = 1; i <= 20; i++) {
        await move(pts[i]);
        await sleep(1000);
      }
      const pos = await page.evaluate(() => window.__outrun.app.smoother.position);
      assert(Math.abs(pos - pts[20].along) < 40, `progress ${pos} vs ${pts[20].along}`);

      // GPS gone for 60 s: "Søger GPS" must show, nothing may crash.
      const lostAt = Date.now();
      let sawSearching = false;
      while (Date.now() - lostAt < 60000) {
        await sleep(2000);
        if ((await page.textContent('#hud-badges')).includes('SØGER GPS')) sawSearching = true;
      }
      assert(sawSearching, 'SØGER GPS badge appeared');
      assert((await appState(page)) === 'NAVIGATING', 'still navigating after GPS loss');

      // GPS back
      for (let i = 21; i <= 26; i++) {
        await move(pts[i]);
        await sleep(1000);
      }
      assert(!(await page.textContent('#hud-badges')).includes('SØGER GPS'), 'badge gone when GPS returns');

      // Drive 150 m away from the route for 8 s: a new route is requested.
      const before = t.calls.routing;
      const off = { lat: pts[26].lat + 0.00135, lon: pts[26].lon };
      for (let i = 0; i < 9; i++) {
        await move({ lat: off.lat + i * 0.0001, lon: off.lon });
        await sleep(1000);
      }
      await sleep(2000);
      assert(t.calls.routing > before, 'reroute requested when off route');
      assert(t.errors.length === 0, `no page errors: ${t.errors.join(' | ')}`);
    } finally {
      await t.close();
    }
  },

  /** Offline for 60 s during a trip, and a restart without internet. */
  async offline() {
    const t = await openApp({ demo: true, sw: true });
    const { page, context } = t;
    try {
      await waitForState(page, 'HOME');
      await page.evaluate(() => navigator.serviceWorker.ready);
      await page.reload(); // now controlled by the service worker
      await waitForState(page, 'HOME');
      assert(await page.evaluate(() => !!navigator.serviceWorker.controller), 'service worker in control');
      await startTrip(page, 'Fruens Bøge');

      await context.setOffline(true);
      const start = await page.evaluate(() => window.__outrun.app.smoother.position);
      await sleep(3000);
      assert((await page.textContent('#hud-badges')).includes('OFFLINE'), 'OFFLINE badge');
      await sleep(57000);
      const after = await page.evaluate(() => window.__outrun.app.smoother.position);
      assert(after > start + 100, `kept driving offline (${start} -> ${after})`);
      assert((await appState(page)) === 'NAVIGATING', 'still navigating offline');

      // Restart while offline: app loads from cache and resumes the trip.
      await page.reload();
      await waitForState(page, 'NAVIGATING', 15000);
      // The HUD follows the state on the next frames.
      await page.waitForSelector('#hud-instr', { state: 'visible', timeout: 5000 }).catch(() => {});
      assert(await page.isVisible('#hud-instr'), 'instruction after offline restart');
      await context.setOffline(false);
      assert(t.errors.length === 0, `no page errors: ${t.errors.join(' | ')}`);
    } finally {
      await t.close();
    }
  },

  /** App switching: the page is frozen (like Android in the background), then resumed. */
  async lifecycle() {
    const t = await openApp({ demo: true });
    const { page, context } = t;
    try {
      await waitForState(page, 'HOME');
      await startTrip(page, 'Fruens Bøge');
      await sleep(3000);
      const cdp = await context.newCDPSession(page);
      await cdp.send('Page.setWebLifecycleState', { state: 'frozen' });
      await sleep(20000);
      await cdp.send('Page.setWebLifecycleState', { state: 'active' });
      const p1 = await page.evaluate(() => window.__outrun.app.smoother.position);
      await sleep(4000);
      const p2 = await page.evaluate(() => window.__outrun.app.smoother.position);
      assert(p2 > p1, `moving again after resume (${p1} -> ${p2})`);
      assert((await appState(page)) === 'NAVIGATING', 'still navigating after resume');

      // Android may kill the app: a reload must resume the trip.
      await page.reload();
      await waitForState(page, 'NAVIGATING');
      assert(t.errors.length === 0, `no page errors: ${t.errors.join(' | ')}`);
    } finally {
      await t.close();
    }
  },

  /** The 3D world: seeded tiles, right lane, streaming, camera setting, GPU context loss. */
  async world() {
    const t = await openApp({ demo: true, route: 'long' });
    const { page } = t;
    const look = () => page.evaluate(() => {
      const o = window.__outrun;
      const here = o.world.proj.toLatLon(o.pose.x, o.pose.y);
      return {
        mode: o.renderer.mode,
        loaded: o.world.loaded.size,
        here: o.world.hasTileAt(here.lat, here.lon),
        offset: o.pose.offset,
        badges: document.getElementById('hud-badges').textContent,
      };
    });
    try {
      await waitForState(page, 'HOME');
      await sleep(2500);
      let w = await look();
      assert(w.mode === 'gl', 'WebGL renderer in use');
      assert(w.loaded > 0 && w.here, `seeded demo tiles under the car (${w.loaded})`);

      await startTrip(page, 'Nyborg');
      await sleep(4000);
      w = await look();
      assert(w.offset > 1, `car keeps to the right (${w.offset.toFixed(2)} m)`);
      const matched = await page.evaluate(() => window.__outrun.world.path.matched);
      assert(matched > 0, `route matched to OSM ways (${matched})`);

      // The map for the road ahead downloads in the background while the
      // car has hardly moved: tiles far beyond the 2.5 km window.
      const pre = await page.evaluate(() => ({ total: window.__outrun.world.prefetchTotal, left: window.__outrun.world.prefetchLeft }));
      assert(pre.total > 20, `route ahead queued for download (${pre.total} tiles)`);
      await page.waitForFunction((left) => window.__outrun.world.prefetchLeft <= left - 8, pre.left, { timeout: 20000 });
      const far = await page.evaluate(async () => {
        const o = window.__outrun;
        const p = o.world.prepared;
        const { tilesAlongRoute } = await import('./js/world/tiles.js');
        const keys = tilesAlongRoute(p, 0, 50000).map((x) => x.key);
        const db = await new Promise((res) => {
          const r = indexedDB.open('outrun-world', 1);
          r.onsuccess = () => res(r.result);
        });
        const have = await Promise.all(keys.map((k) => new Promise((res) => {
          const g = db.transaction('tiles').objectStore('tiles').get(k);
          g.onsuccess = () => res(!!g.result);
          g.onerror = () => res(false);
        })));
        return { along: o.app.smoother.position, beyond: keys.filter((k, i) => have[i] && tilesAlongRoute(p, 3500, 50000).some((x) => x.key === k)).length };
      });
      assert(far.beyond > 0, `tiles beyond the near window stored on the phone (${far.beyond}) at ${Math.round(far.along)} m`);

      // Jump 9 km ahead, outside the seeded area: the map is there, from
      // Overpass, downloaded right then or already by the prefetch (1.5.2:
      // big requests, so it usually got that far while the car stood still).
      await page.evaluate(() => {
        const g = window.__outrun.app.gps;
        g.along = 9000;
        g.prevFix = null; // skip the glitch filter for this jump
      });
      await page.waitForFunction(() => {
        const o = window.__outrun;
        const here = o.world.proj.toLatLon(o.pose.x, o.pose.y);
        return o.app.smoother.position > 8900 && o.world.hasTileAt(here.lat, here.lon);
      }, null, { timeout: 20000 });
      assert(t.calls.overpass > 0, 'map tiles downloaded');
      // Driving on, the tiles ahead are already there: the badge goes away.
      await page.waitForFunction(() => !document.getElementById('hud-badges').textContent.includes('KORT'), null, { timeout: 15000 })
        .catch(() => {});
      await sleep(3000);
      w = await look();
      assert(!w.badges.includes('KORT') && w.here, `map loaded under the car while driving on (${w.badges})`);

      // Camera setting through the settings screen, kept across a restart.
      await page.mouse.click(457, 250);
      await sleep(300);
      await page.click('#btn-stop');
      await page.click('#btn-stop-yes');
      await waitForState(page, 'HOME');
      await page.click('#hud-gear');
      await waitForState(page, 'SETTINGS');
      await page.click('#set-camera button[data-value="low"]');
      assert(await page.evaluate(() => window.__outrun.renderer.presetName === 'low'), 'camera preset applied');
      await page.click('#btn-settings-back');
      await page.reload();
      await waitForState(page, 'HOME');
      assert(await page.evaluate(() => window.__outrun.renderer.presetName === 'low'), 'camera preset kept');

      // Arkade: arcade proportions (two thirds sky, the car a fifth of the
      // screen height at the bottom, road visible above its roof).
      await page.click('#hud-gear');
      await waitForState(page, 'SETTINGS');
      await page.click('#set-camera button[data-value="arcade"]');
      await page.click('#set-curbs button[data-value="plain"]');
      await page.click('#btn-settings-back');
      await sleep(800);
      const frame = await page.evaluate(() => {
        const r = window.__outrun.renderer;
        // The car canvas holds a whole sheet frame, with room round the car
        // for its shadow and dust: measure the roof and the tyres.
        const box = document.getElementById('car').getBoundingClientRect();
        const { frameHeight, groundRow, carHeight } = r.car;
        const row = (y) => (box.top + (y / frameHeight) * box.height) / innerHeight;
        return {
          horizon: r.world.horizonY() / r.scene.height,
          carTop: row(groundRow - carHeight),
          carBottom: row(groundRow),
          curbs: r.world.curbStyle,
        };
      });
      assert(frame.horizon > 0.62 && frame.horizon < 0.72, `arcade horizon two thirds down (${frame.horizon})`);
      assert(frame.carBottom > 0.95, `car at the bottom (${frame.carBottom})`);
      assert(frame.carTop - frame.horizon > 0.05, `road visible above the roof (${frame.carTop} vs ${frame.horizon})`);
      assert(frame.carBottom - frame.carTop < 0.26, `car about a fifth of the height (${frame.carBottom - frame.carTop})`);
      assert(frame.curbs === 'plain', 'Kantsten: Normal applied');

      // Losing the GPU context (Android does this) must not break the app.
      await page.evaluate(() => {
        const ext = document.getElementById('scene').getContext('webgl').getExtension('WEBGL_lose_context');
        window.__lose = ext;
        ext.loseContext();
      });
      await sleep(1000);
      await page.evaluate(() => window.__lose.restoreContext());
      await sleep(2500);
      w = await look();
      assert(w.loaded > 0 && w.here, `tiles back after context restore (${w.loaded})`);
      const pixel = await page.evaluate(() => {
        const c = document.getElementById('scene');
        const gl = c.getContext('webgl');
        const px = new Uint8Array(4);
        window.__outrun.renderer.draw({ pose: window.__outrun.pose, legacy: null }, { braking: false }, 0);
        gl.readPixels(c.width >> 1, 2, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
        return Array.from(px);
      });
      assert(pixel[3] > 0, `scene drawn after restore (${pixel})`);
      assert(t.errors.length === 0, `no page errors: ${t.errors.join(' | ')}`);
    } finally {
      await t.close();
    }
  },

  /** Settings: turn arrow instead of the stripe, and the realtime sky at a set clock. */
  async display() {
    const t = await openApp({ demo: true, query: 'clock=2026-06-21T23:30:00Z' });
    const { page } = t;
    const look = () => page.evaluate(() => {
      const o = window.__outrun;
      return { themeKey: o.app.themeKey, stripe: o.renderer.world.showStripe, arrow: o.renderer.world.arrow, sun: o.renderer.sky.sun };
    });
    try {
      await waitForState(page, 'HOME');
      await page.click('#hud-gear');
      await waitForState(page, 'SETTINGS');
      await page.click('#set-route button[data-value="arrow"]');
      await page.click('#set-theme button[data-value="realtime"]');
      await page.click('#btn-settings-back');
      let v = await look();
      assert(v.themeKey.startsWith('realtime:midnight'), `night sky at 01:30 (${v.themeKey})`);
      assert(v.sun && v.sun.elevation < 0, 'sun below the horizon');
      assert(v.stripe === false, 'no stripe in arrow mode');

      await startTrip(page, 'Fruens Bøge');
      await page.waitForFunction(() => !!window.__outrun.renderer.world.arrow, null, { timeout: 10000 });
      v = await look();
      assert(v.arrow.icon === 'left', `arrow for the first turn (${v.arrow.icon})`);

      // Back to the stripe: the arrow goes away.
      await page.mouse.click(457, 250);
      await sleep(300);
      await page.click('#btn-nav-settings');
      await waitForState(page, 'SETTINGS');
      await page.click('#set-route button[data-value="line"]');
      await page.click('#btn-settings-back');
      await waitForState(page, 'NAVIGATING');
      await sleep(500);
      v = await look();
      assert(v.stripe === true && v.arrow === null, 'stripe back, arrow gone');
      const s = await page.evaluate(() => window.__outrun.settings);
      assert(s.theme === 'realtime' && s.routeStyle === 'line', 'settings saved');
      assert(t.errors.length === 0, `no page errors: ${t.errors.join(' | ')}`);
    } finally {
      await t.close();
    }
  },

  /**
   * Bilens sving: Telefonen. The phone's gyroscope turns the car, the
   * right way however the phone sits; without one, a notice and the GPS.
   */
  async sensor() {
    const pts = routePoints('short', 12); // one point per second at 12 m/s
    const t = await openApp({ demo: false, geolocation: pts[0] });
    const { page, context } = t;
    const move = (p) => context.setGeolocation({ latitude: p.lat, longitude: p.lon, accuracy: 8 });
    const turn = () => page.evaluate(() => {
      const parts = String(window.__outrun.renderer.lastBraking || '').split(':');
      return parts.length === 3 ? Number(parts[1].slice(1)) : null;
    });
    let driving = true;
    try {
      await waitForState(page, 'HOME');
      await page.click('#hud-gear');
      await waitForState(page, 'SETTINGS');
      // Access refused: the app says so and stays with the GPS.
      await page.click('#set-turns button[data-value="phone"]');
      await page.waitForFunction(() => /Ingen adgang/.test(document.getElementById('toast').textContent), null, { timeout: 5000 });
      assert(await page.evaluate(() => window.__outrun.settings.turnSource === 'gps'), 'back on the GPS without access');
      // Access given, but this browser has no motion sensor: the app says
      // so and the GPS turns the car.
      await context.grantPermissions(['accelerometer', 'gyroscope']);
      await page.click('#set-turns button[data-value="phone"]');
      await page.click('#btn-settings-back');
      await page.waitForFunction(() => {
        const el = document.getElementById('toast');
        return !el.hidden && /svarer ikke/.test(el.textContent);
      }, null, { timeout: 8000 });

      // Drive on, and play a gyroscope: the phone in a landscape holder
      // (up is its +x axis), a right turn is a negative rotation about up.
      const drive = (async () => {
        for (let i = 1; driving && i < pts.length; i++) {
          await move(pts[i]);
          await sleep(1000);
        }
      })();
      await page.evaluate(() => {
        window.__yawRight = 0;
        window.__gyro = setInterval(() => {
          window.dispatchEvent(new DeviceMotionEvent('devicemotion', {
            accelerationIncludingGravity: { x: 9.81, y: 0, z: 0 },
            rotationRate: { alpha: -window.__yawRight, beta: 0, gamma: 0 },
            interval: 16,
          }));
        }, 16);
      });
      await sleep(4000);
      await page.evaluate(() => { window.__yawRight = 30; });
      await sleep(1500);
      const right = await turn();
      assert(right > 0, `turning right on the gyroscope shows the right side (${right})`);
      await page.evaluate(() => { window.__yawRight = -30; });
      await sleep(1500);
      const left = await turn();
      assert(left < 0, `turning left on the gyroscope (${left})`);
      await page.evaluate(() => { window.__yawRight = 0; });
      await sleep(1500);
      const straight = await turn();
      assert(straight === 0, `straight on the gyroscope, whatever the GPS heading does (${straight})`);
      assert(await page.evaluate(() => window.__outrun.motionSensor.current() !== null), 'reading the sensor');
      await page.evaluate(() => clearInterval(window.__gyro));
      await sleep(1500);
      assert(await page.evaluate(() => window.__outrun.motionSensor.current() === null), 'a silent sensor hands back to the GPS');
      const s = await page.evaluate(() => window.__outrun.settings);
      assert(s.turnSource === 'phone', 'setting saved');
      assert(t.errors.length === 0, `no page errors: ${t.errors.join(' | ')}`);
      driving = false;
      await drive;
    } finally {
      driving = false;
      await t.close();
    }
  },

  /**
   * GPS 1.5 s late, gyroscope on time, through two sharp corners: the car is
   * put in the corner it really is in, and the app learns how late the GPS
   * is and keeps that.
   */
  async cornersync() {
    const lag = 1.5;
    const speed = 10;
    const pts = routePoints('short', 12);
    const t = await openApp({ demo: false, geolocation: pts[0] });
    const { page, context } = t;
    let driving = true;
    try {
      await waitForState(page, 'HOME');
      await context.grantPermissions(['accelerometer', 'gyroscope']);
      // The real car: drives the route at a steady speed and turns exactly
      // as the road does. The gyroscope reports that at 60 Hz, as a phone in
      // a landscape holder does (up is its +x axis; in Chrome's axis order
      // the rotation about x is alpha, so a right turn is -alpha).
      await page.evaluate(() => {
        window.__truth = { along: 0, speed: 0 };
        let last = performance.now();
        let heading = null;
        window.__gyro = setInterval(() => {
          const now = performance.now();
          const dt = (now - last) / 1000;
          last = now;
          const truth = window.__truth;
          truth.along += truth.speed * dt;
          const path = window.__outrun.world && window.__outrun.world.path;
          let yaw = 0;
          if (path && truth.speed > 0) {
            const h = path.headingAt(truth.along);
            if (heading != null && dt > 0) yaw = ((((h - heading) % 360) + 540) % 360 - 180) / dt;
            heading = h;
          }
          window.dispatchEvent(new DeviceMotionEvent('devicemotion', {
            accelerationIncludingGravity: { x: 9.81, y: 0, z: 0 },
            rotationRate: { alpha: -yaw, beta: 0, gamma: 0 },
            interval: 16,
          }));
        }, 16);
      });
      await page.click('#hud-gear');
      await waitForState(page, 'SETTINGS');
      await page.click('#set-turns button[data-value="phone"]');
      if (process.env.TRIP_OUT) await page.click('#set-record button[data-value="true"]'); // a trip for tools/trip.mjs
      await page.click('#btn-settings-back');
      await waitForState(page, 'HOME');
      assert(await page.evaluate(() => window.__outrun.settings.turnSource === 'phone'), 'gyroscope turns the car');
      await startTrip(page, 'Fruens Bøge');
      await page.waitForFunction(() => window.__outrun.app.nav && window.__outrun.app.nav.prepared && window.__outrun.world.path);
      await page.evaluate((v) => { window.__truth.speed = v; }, speed);

      // The GPS: once a second, where the real car was 1.5 s ago.
      const gps = (async () => {
        while (driving) {
          const p = await page.evaluate((late) => {
            const truth = window.__truth;
            return window.__outrun.app.nav.prepared.pointAt(Math.max(0, truth.along - truth.speed * late));
          }, lag);
          await context.setGeolocation({ latitude: p.lat, longitude: p.lon, accuracy: 6 });
          await sleep(1000);
        }
      })();

      // Watch how far behind the real car the car on screen is.
      const behind = [];
      const corners = [217, 496];
      const until = corners[1] + 40;
      while (true) {
        const s = await page.evaluate(() => ({ truth: window.__truth.along, shown: window.__outrun.app.smoother.position }));
        if (s.truth > until) break;
        const near = corners.findIndex((c) => Math.abs(s.truth - c) < 15);
        if (near >= 0) behind.push({ corner: near, gap: s.truth - s.shown });
        await sleep(100);
      }
      driving = false;
      await gps;
      const lead = await page.evaluate(() => window.__outrun.app.smoother.lead);
      const saved = await page.evaluate(() => Number(localStorage.getItem('outrun.gpsLead.v2')));
      const worst = (i) => Math.max(...behind.filter((b) => b.corner === i).map((b) => b.gap));
      console.log(`    lead learnt ${lead.toFixed(2)} s, saved ${saved}; worst gap first corner ${worst(0).toFixed(1)} m, second ${worst(1).toFixed(1)} m (GPS alone ${lag * speed} m)`);
      assert(lead > 0.5 && lead <= lag + 0.5, `GPS lead learnt (${lead})`);
      assert(Math.abs(saved - lead) < 0.6, `GPS lead saved (${saved})`);
      assert(worst(1) < lag * speed * 0.6, `second corner: car on screen near the real one (${worst(1)} m behind)`);
      assert(Math.min(...behind.map((b) => b.gap)) > -6, 'never far ahead of the real car');
      assert(await appState(page) === 'NAVIGATING', 'still on the route');
      assert(t.errors.length === 0, `no page errors: ${t.errors.join(' | ')}`);
      if (process.env.TRIP_OUT) {
        const file = await page.evaluate(async () => {
          const { blob } = await window.__outrun.recorder.file();
          return Array.from(new Uint8Array(await blob.arrayBuffer()));
        });
        require('fs').writeFileSync(process.env.TRIP_OUT, Buffer.from(file));
      }
    } finally {
      driving = false;
      await page.evaluate(() => clearInterval(window.__gyro)).catch(() => {});
      await t.close();
    }
  },

  /**
   * A slow map server: the map where the car is now does not wait behind the
   * download of the route further ahead, which is stopped and done later.
   * The car turns up somewhere the map has nothing yet (after 30 s without
   * GPS, so it is not taken for a glitch) and drives off there; no new route
   * comes, so the map around the car is all it needs.
   */
  async mapslow() {
    const delay = 8000;
    const pts = routePoints('long', 12);
    const t = await openApp({ demo: false, route: 'long', geolocation: pts[0] });
    const { page, context } = t;
    try {
      await waitForState(page, 'HOME');
      await startTrip(page, 'Nyborg');
      // The map along the first 2.5 km comes first...
      await page.waitForFunction(() => {
        const w = window.__outrun.world;
        return w.loaded.size > 0 && w.want.length === 0;
      }, null, { timeout: 60000 });
      // ...then the prefetch of the rest of the route, from now on slowly.
      t.state.overpassDelayMs = delay;
      const silentFrom = Date.now();
      await sleep(32000);
      const asked = t.state.overpassStarts.length;
      while (t.state.overpassStarts.length === asked) {
        assert(Date.now() - silentFrom < 32000 + 3 * delay, 'the prefetch asks for more of the route');
        await sleep(50);
      }
      // Right then: the car is 1.5 km north of the route and drives north.
      t.state.route = 'fail';
      const away = { lat: pts[0].lat + 0.0135, lon: pts[0].lon };
      await page.evaluate(async (p) => {
        const { tileOf, tileKey } = await import('./js/world/tiles.js');
        const tile = tileOf(p.lat, p.lon);
        const key = tileKey(tile.ty, tile.tx);
        window.__map = {};
        window.__mapWatch = setInterval(() => {
          const w = window.__outrun.world;
          const now = performance.now();
          if (window.__map.wanted == null && w.want.includes(key)) window.__map.wanted = now;
          if (window.__map.loaded == null && w.loaded.has(key)) window.__map.loaded = now;
        }, 20);
      }, away);
      let driving = true;
      const drive = (async () => {
        for (let i = 0; driving; i++) {
          await context.setGeolocation({ latitude: away.lat + i * 0.00009, longitude: away.lon, accuracy: 8 });
          await sleep(1000);
        }
      })();
      try {
        await page.waitForFunction(() => window.__map.loaded != null, null, { timeout: 4 * delay });
      } finally {
        driving = false;
        await drive;
      }
      const map = await page.evaluate(() => window.__map);
      const took = map.loaded - map.wanted;
      console.log(`    map where the car is ${(took / 1000).toFixed(1)} s after it was wanted (one request takes ${delay / 1000} s)`);
      assert(took < delay + 2000, `the map around the car did not wait for the prefetch (${took} ms)`);
      // The stopped prefetch goes on afterwards.
      const after = t.state.overpassStarts.length;
      const from = Date.now();
      while (t.state.overpassStarts.length === after && Date.now() - from < 3 * delay) await sleep(200);
      assert(t.state.overpassStarts.length > after, 'the prefetch carries on');
      const net = await page.evaluate(() => window.__outrun.world.net);
      assert(net && !net.error && net.ms >= delay - 500, `the diagnostics know the last map download (${JSON.stringify(net)})`);
      // The browser logs the refused route requests; nothing else.
      const unexpected = t.errors.filter((e) => !e.includes('status of 504'));
      assert(unexpected.length === 0, `no page errors: ${unexpected.join(' | ')}`);
    } finally {
      await t.close();
    }
  },

  /**
   * The map servers as they were on a real drive (1.5.2): the main one at
   * capacity (a quick 502), the fallback broken (an error page). The
   * fallback is asked once and then left alone, so the main one is asked
   * again after 5 s, then 15 s, not after ever longer waits; and a request
   * carries many tiles (an overloaded server answers a big one no later).
   * Then all the map on the phone is old: it is shown at once all the same,
   * and downloaded again in the background.
   */
  async mapserver() {
    const pts = routePoints('short', 12);
    const t = await openApp({ demo: false, route: 'short', geolocation: pts[0], seed: false });
    const { page } = t;
    const MAIN = 'overpass-api.de';
    const FALLBACK = 'overpass.private.coffee';
    t.state.overpassNext = { [MAIN]: ['502', '502'], [FALLBACK]: ['xml', 'xml', 'xml'] };
    const tileHere = (p) => window.__outrun.world.hasTileAt(p.lat, p.lon);
    try {
      await waitForState(page, 'HOME');
      await startTrip(page, 'Fruens Bøge');
      await page.waitForFunction(tileHere, pts[0], { timeout: 60000 });
      const log = t.state.overpassLog;
      const t0 = log[0].t;
      const seen = log.map((r) => `${r.host === MAIN ? 'main' : 'fallback'} +${((r.t - t0) / 1000).toFixed(1)} s (${r.tiles} tiles)`).join(', ');
      console.log(`    ${seen}`);
      assert(log[0].host === MAIN, 'the main server first');
      assert(log.filter((r) => r.host === FALLBACK).length === 1, `the broken fallback is asked once: ${seen}`);
      const main = log.filter((r) => r.host === MAIN);
      assert(main.length >= 3, `the main server is asked again: ${seen}`);
      const wait1 = main[1].t - main[0].t;
      const wait2 = main[2].t - main[1].t;
      assert(wait1 > 4500 && wait1 < 8000, `then after 5 s (${wait1} ms)`);
      assert(wait2 > 14500 && wait2 < 18000, `then after 15 s (${wait2} ms)`);
      assert(main[2].tiles >= 8, `one request carries many tiles (${main[2].tiles})`);

      // The route's map on the phone, then all of it made 100 days old.
      await page.waitForFunction(() => window.__outrun.world.prefetchLeft === 0 && window.__outrun.world.want.length === 0, null, { timeout: 60000 });
      const tiles = (days) => page.evaluate(async (days) => {
        const db = await new Promise((resolve, reject) => {
          const r = indexedDB.open('outrun-world', 1);
          r.onsuccess = () => resolve(r.result);
          r.onerror = () => reject(r.error);
        });
        const all = await new Promise((resolve) => {
          const r = db.transaction('tiles').objectStore('tiles').getAll();
          r.onsuccess = () => resolve(r.result);
        });
        if (days != null) {
          const tx = db.transaction('tiles', 'readwrite');
          for (const rec of all) tx.objectStore('tiles').put({ ...rec, ts: Date.now() - days * 864e5 });
          await new Promise((resolve) => { tx.oncomplete = resolve; });
        }
        db.close();
        return { all: all.length, fresh: all.filter((r) => Date.now() - r.ts < 864e5).length };
      }, days);
      const stored = await tiles(100);
      assert(stored.all >= 10, `the route's map is on the phone (${stored.all} tiles)`);
      assert((await tiles()).fresh === 0, 'all of it old now');
      t.state.overpassDelayMs = 15000;
      const asked = log.length;
      await page.reload();
      await waitForState(page, 'NAVIGATING');
      const from = Date.now();
      await page.waitForFunction(tileHere, pts[0], { timeout: 10000 });
      const shown = Date.now() - from;
      console.log(`    old map shown ${(shown / 1000).toFixed(1)} s after the restart (the server takes 15 s)`);
      assert(shown < 5000, `the old map is shown at once (${shown} ms)`);
      // ...and downloaded again in the background.
      let now = await tiles();
      while (now.fresh === 0 && Date.now() - from < 45000) {
        await sleep(1000);
        now = await tiles();
      }
      const again = log.slice(asked);
      console.log(`    downloaded again: ${now.fresh} of ${now.all} tiles, ${again.length} request(s) of ${again.map((r) => r.tiles).join(', ')} tiles`);
      assert(now.fresh > 0, 'the old map is downloaded again');
      assert(again.length && again[0].tiles >= 8, 'in big requests');
      assert(t.errors.length === 0, `no page errors: ${t.errors.join(' | ')}`);
    } finally {
      await t.close();
    }
  },

  /**
   * The trip recorder: on in the settings, a short drive with a gyroscope,
   * "Gem" saves a gzip file with the GPS, the sensor, the app's state, the
   * route and the map downloads. Kept at $TRIP_OUT for tools/trip.cjs.
   */
  async record() {
    const pts = routePoints('short', 12);
    const t = await openApp({ demo: false, geolocation: pts[0] });
    const { page, context } = t;
    let driving = true;
    try {
      await waitForState(page, 'HOME');
      await page.click('#hud-gear');
      await waitForState(page, 'SETTINGS');
      await page.waitForFunction(() => /Intet optaget/.test(document.getElementById('record-amount').textContent));
      assert(await page.isDisabled('#btn-record-save'), 'nothing to save yet');
      await page.click('#set-record button[data-value="true"]');
      await page.click('#btn-settings-back');
      await waitForState(page, 'HOME');
      assert((await page.textContent('#hud-badges')).includes('REC'), 'REC shows while recording');
      await page.evaluate(() => {
        window.__gyro = setInterval(() => window.dispatchEvent(new DeviceMotionEvent('devicemotion', {
          accelerationIncludingGravity: { x: 9.81, y: 0.2, z: 0.1 },
          rotationRate: { alpha: -5, beta: 0, gamma: 0 },
          interval: 16,
        })), 16);
      });
      await startTrip(page, 'Fruens Bøge');
      for (let i = 1; i <= 25; i++) {
        await context.setGeolocation({ latitude: pts[i].lat, longitude: pts[i].lon, accuracy: 6 });
        await sleep(1000);
      }
      driving = false;
      await page.evaluate(() => clearInterval(window.__gyro));
      await page.mouse.click(450, 250); // a tap shows the trip's buttons
      await page.click('#btn-nav-settings');
      await waitForState(page, 'SETTINGS');
      await page.waitForFunction(() => !document.getElementById('btn-record-save').disabled, null, { timeout: 5000 });
      const amount = await page.textContent('#record-amount');
      assert(/min/.test(amount), `recorded amount shown (${amount})`);
      const [download] = await Promise.all([page.waitForEvent('download'), page.click('#btn-record-save')]);
      const name = download.suggestedFilename();
      assert(/^outrun-tur-\d{4}-\d\d-\d\d-\d{4}\.json\.gz$/.test(name), `file name ${name}`);
      const path = require('path');
      const fs = require('fs');
      const out = process.env.TRIP_OUT || path.join(require('os').tmpdir(), name);
      await download.saveAs(out);
      const trip = JSON.parse(require('zlib').gunzipSync(fs.readFileSync(out)).toString());
      assert(trip.format === 'outrun-trip' && trip.v === 1, 'format');
      const events = trip.sessions.flatMap((s) => s.events);
      const count = (type) => events.filter((e) => e[1] === type).length;
      const counts = Object.fromEntries(['meta', 'fix', 'mo', 'st', 'osrm', 'nav', 'state', 'tile', 'net', 'set'].map((k) => [k, count(k)]));
      console.log(`    ${name}: ${(fs.statSync(out).size / 1024).toFixed(0)} kB, ${JSON.stringify(counts)}`);
      assert(counts.meta >= 1 && events.find((e) => e[1] === 'meta')[2].app, 'meta with version');
      assert(counts.fix >= 20, 'GPS readings');
      assert(counts.mo > 150, 'motion sensor at about 10 Hz');
      assert(counts.st > 80, 'app state at about 4 Hz');
      assert(counts.osrm === 1 && events.find((e) => e[1] === 'osrm')[2].json.routes, 'the route answer');
      assert(events.some((e) => e[1] === 'nav' && e[2] === 'start' && e[3].destination), 'navigation start with the destination');
      assert(counts.tile > 0, 'map tiles');
      const st = events.filter((e) => e[1] === 'st' && e[3] != null).pop();
      assert(st && st[3] > 100, `the car's place on the route (${st && st[3]})`);
      // Off: no badge, nothing more recorded; Slet empties it.
      await page.click('#set-record button[data-value="false"]');
      await page.click('#btn-record-clear');
      await page.waitForFunction(() => /Intet optaget/.test(document.getElementById('record-amount').textContent), null, { timeout: 5000 });
      await page.click('#btn-settings-back');
      await waitForState(page, 'NAVIGATING');
      assert(!(await page.textContent('#hud-badges')).includes('REC'), 'no REC when off');
      assert(t.errors.length === 0, `no page errors: ${t.errors.join(' | ')}`);
    } finally {
      driving = false;
      await t.close();
    }
  },

  /** The map server keeps failing: the trip goes on with the route road only. */
  async mapfail() {
    const t = await openApp({ demo: true, route: 'long', overpass: 'fail' });
    const { page } = t;
    try {
      await waitForState(page, 'HOME');
      await startTrip(page, 'Nyborg');
      await page.evaluate(() => {
        const g = window.__outrun.app.gps;
        g.along = 9000;
        g.prevFix = null;
      });
      await page.waitForFunction(() => document.getElementById('hud-badges').textContent.includes('INGEN KORTDATA'), null, { timeout: 20000 });
      assert(t.calls.overpass > 0, 'tried the map server');
      const p1 = await page.evaluate(() => window.__outrun.app.smoother.position);
      await sleep(3000);
      const p2 = await page.evaluate(() => window.__outrun.app.smoother.position);
      assert(p2 > p1, `still driving without map data (${p1} -> ${p2})`);
      assert((await appState(page)) === 'NAVIGATING', 'still navigating');
      assert(t.errors.length === 0, `no page errors: ${t.errors.join(' | ')}`);
    } finally {
      await t.close();
    }
  },

  /** No WebGL at all: the classic pseudo-3D road takes over. */
  async nogl() {
    const t = await openApp({ demo: true, args: ['--disable-webgl', '--disable-3d-apis'] });
    const { page } = t;
    try {
      await waitForState(page, 'HOME');
      assert(await page.evaluate(() => window.__outrun.renderer.mode === 'legacy'), 'legacy renderer');
      await startTrip(page, 'Fruens Bøge');
      await sleep(3000);
      assert(await page.isVisible('#hud-instr'), 'instruction visible');
      assert(t.errors.length === 0, `no page errors: ${t.errors.join(' | ')}`);
    } finally {
      await t.close();
    }
  },

  /** A crash in the main loop shows the crash screen; GENSTART resumes the trip. */
  async crash() {
    const t = await openApp({ demo: true });
    const { page } = t;
    try {
      await waitForState(page, 'HOME');
      await startTrip(page, 'Fruens Bøge');
      await page.evaluate(() => {
        window.__outrun.app.smoother.step = () => {
          throw new Error('Testfejl');
        };
      });
      await waitForState(page, 'ERROR');
      assert(await page.isVisible('#screen-error'), 'crash screen visible');
      assert((await page.textContent('#error-message')).includes('Testfejl'), 'error message shown');
      await Promise.all([page.waitForNavigation(), page.click('#btn-restart')]);
      await waitForState(page, 'NAVIGATING');
      const unexpected = t.errors.filter((e) => !e.includes('crash') && !e.includes('Testfejl'));
      assert(unexpected.length === 0, `only the provoked error: ${unexpected.join(' | ')}`);
    } finally {
      await t.close();
    }
  },
};

(async () => {
  const names = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(scenarios);
  let failed = 0;
  for (const name of names) {
    const t0 = Date.now();
    try {
      await scenarios[name]();
      console.log(`ok   ${name} (${Math.round((Date.now() - t0) / 1000)} s)`);
    } catch (err) {
      failed++;
      console.log(`FAIL ${name}: ${err.message}`);
    }
  }
  process.exit(failed ? 1 : 0);
})();
