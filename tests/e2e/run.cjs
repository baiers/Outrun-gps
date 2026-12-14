/*
 * Browser tests for the whole app.
 *
 *   NODE_PATH=$(npm root -g) node tests/e2e/run.cjs            all scenarios
 *   NODE_PATH=$(npm root -g) node tests/e2e/run.cjs journey    one scenario
 *
 * Scenarios: journey, realgps, offline, lifecycle, crash, world, display,
 * sensor, mapfail, nogl. The 30 minute soak test is separate (soak.cjs). Routing and search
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

      // Jump 9 km ahead, outside the seeded area: tiles stream from Overpass.
      const callsBefore = t.calls.overpass;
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
      assert(t.calls.overpass > callsBefore, 'map tiles downloaded');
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
            rotationRate: { alpha: 0, beta: -window.__yawRight, gamma: 0 },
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
