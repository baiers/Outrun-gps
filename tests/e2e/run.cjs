/*
 * Browser tests for the whole app.
 *
 *   NODE_PATH=$(npm root -g) node tests/e2e/run.cjs            all scenarios
 *   NODE_PATH=$(npm root -g) node tests/e2e/run.cjs journey    one scenario
 *
 * Scenarios: journey, realgps, offline, lifecycle. The 30 minute soak test
 * is separate (soak.cjs). Routing and search answers are recorded fixtures,
 * so the tests never call the public servers.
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
      assert(await page.isVisible('#btn-set-destination'), 'home shows SÆT DESTINATION');
      assert((await page.textContent('#hud-badges')).includes('DEMO'), 'DEMO badge');

      await startTrip(page, 'Valby Langgade');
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
      await page.evaluate(() => {
        const a = window.__outrun.app;
        a.gps.along = a.nav.prepared.length - 70;
      });
      await waitForState(page, 'ARRIVED', 30000);
      assert(await page.isVisible('#screen-arrived'), 'arrival screen');
      await page.click('#btn-arrived-ok');
      await waitForState(page, 'HOME');
      assert((await page.evaluate(() => localStorage.getItem('outrun.activeRoute'))) === null, 'active route cleared');

      // History
      await page.click('#btn-set-destination');
      await page.waitForSelector('#search-results .result');
      assert((await page.textContent('#search-results')).includes('Valby Langgade'), 'destination in history');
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
    const pts = routePoints('valby', 12); // one point per second at 12 m/s
    const t = await openApp({ demo: false, geolocation: pts[0] });
    const { page, context } = t;
    const move = (p) => context.setGeolocation({ latitude: p.lat, longitude: p.lon, accuracy: 8 });
    try {
      await waitForState(page, 'HOME');
      await startTrip(page, 'Valby Langgade');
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
      await startTrip(page, 'Valby Langgade');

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
      await startTrip(page, 'Valby Langgade');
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

  /** A crash in the main loop shows the crash screen; GENSTART resumes the trip. */
  async crash() {
    const t = await openApp({ demo: true });
    const { page } = t;
    try {
      await waitForState(page, 'HOME');
      await startTrip(page, 'Valby Langgade');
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
