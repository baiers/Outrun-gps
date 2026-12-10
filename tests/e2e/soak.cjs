/*
 * Soak test: drives a 35 km demo trip (Copenhagen to Roskilde) for a long
 * time with the CPU slowed down 4x (a rough stand-in for a mid-range phone
 * such as a Galaxy A52) and checks that nothing crashes, the frame rate
 * holds and memory does not keep growing.
 *
 *   NODE_PATH=$(npm root -g) node tests/e2e/soak.cjs [minutes=30] [fps=30]
 */

const { openApp, waitForState, startTrip, assert } = require('./lib.cjs');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const minutes = Number(process.argv[2] || 30);
  const fps = Number(process.argv[3] || 30);
  const t = await openApp({ demo: true, route: 'roskilde' });
  const { page, context } = t;
  try {
    await waitForState(page, 'HOME');
    await page.evaluate((f) => {
      const s = { ...window.__outrun.settings, fps: f };
      localStorage.setItem('outrun.settings', JSON.stringify(s));
    }, fps);
    await page.reload();
    await waitForState(page, 'HOME');
    const cdp = await context.newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    await cdp.send('Performance.enable');
    await startTrip(page, 'Roskilde Domkirke');

    const heap = async () => {
      await cdp.send('HeapProfiler.collectGarbage').catch(() => {});
      const { metrics } = await cdp.send('Performance.getMetrics');
      return metrics.find((m) => m.name === 'JSHeapUsedSize').value / 1e6;
    };
    const heapStart = await heap();
    const samples = [];
    const end = Date.now() + minutes * 60000;
    while (Date.now() < end) {
      await sleep(30000);
      const s = await page.evaluate(() => ({
        state: window.__outrun.machine.current,
        fps: window.__outrun.app.fps,
        pos: window.__outrun.app.smoother.position,
        res: document.getElementById('scene').height,
      }));
      samples.push(s);
      console.log(
        `${new Date().toISOString().slice(11, 19)} state=${s.state} fps=${s.fps.toFixed(1)} pos=${Math.round(s.pos)} m sceneH=${s.res} errors=${t.errors.length}`,
      );
    }
    const heapEnd = await heap();
    const fpsValues = samples.filter((s) => s.state === 'NAVIGATING').map((s) => s.fps);
    const minFps = Math.min(...fpsValues);
    const avgFps = fpsValues.reduce((a, b) => a + b, 0) / fpsValues.length;
    console.log(`heap ${heapStart.toFixed(1)} MB -> ${heapEnd.toFixed(1)} MB, fps avg ${avgFps.toFixed(1)} min ${minFps.toFixed(1)}`);
    assert(t.errors.length === 0, `no page errors: ${t.errors.slice(0, 5).join(' | ')}`);
    assert(minFps >= fps * 0.85, `frame rate held (min ${minFps.toFixed(1)})`);
    assert(heapEnd - heapStart < 15, `heap growth ${(heapEnd - heapStart).toFixed(1)} MB`);
    assert(samples.every((s) => s.state === 'NAVIGATING' || s.state === 'ARRIVED'), 'stayed in navigation');
    console.log('ok   soak');
  } catch (err) {
    console.log(`FAIL soak: ${err.message}`);
    process.exitCode = 1;
  } finally {
    await t.close();
  }
})();
