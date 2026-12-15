/*
 * sw.js (service worker)
 * ----------------------
 * Makes the app open without internet after the first visit.
 *
 * - On install, every file of the app is downloaded into a cache named
 *   after the version ("outrun-v1.0.0").
 * - Requests for the app's own files are answered from that cache first.
 * - Requests to other servers (route and address search) are NOT touched:
 *   the app handles those itself and keeps the active route in localStorage.
 * - On activate, caches from older versions are deleted.
 *
 * When you change any file: bump VERSION here and APP_VERSION in
 * js/config.js (a unit test checks they match). Phones then download the
 * new version in the background and switch to it on the next start
 * (or right away when no trip is running).
 */

const VERSION = '1.5.1';
const CACHE = `outrun-v${VERSION}`;

// Every file the app needs, relative to this file.
const APP_FILES = [
  './',
  'index.html',
  'style.css',
  'manifest.json',
  'js/app.js',
  'js/config.js',
  'js/geocode.js',
  'js/gps.js',
  'js/hud.js',
  'js/instructions.js',
  'js/carsprite.js',
  'js/motionsensor.js',
  'js/cornersync.js',
  'js/recorder.js',
  'js/renderer.js',
  'js/road.js',
  'js/routing.js',
  'js/screens.js',
  'js/sky.js',
  'js/sun.js',
  'js/carmotion.js',
  'js/sprites.js',
  'js/state.js',
  'js/utils.js',
  'js/wakelock.js',
  'js/vendor/earcut.js',
  'js/world/gl.js',
  'js/world/mesh.js',
  'js/world/osm.js',
  'js/world/pose.js',
  'js/world/route.js',
  'js/world/tiles.js',
  'js/world/worker.js',
  'js/world/world.js',
  'assets/car/peugeot405.json',
  'assets/car/peugeot405.png',
  'assets/car/peugeot405-shadow.png',
  'assets/demo-route.json',
  'assets/demo-world.json',
  'assets/fonts/PressStart2P-Regular.ttf',
  'assets/icon-192.png',
  'assets/icon-512.png',
  'assets/icon-maskable-512.png',
  'assets/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      // cache: 'reload' bypasses the browser's HTTP cache so we never store stale files.
      .then((cache) => cache.addAll(APP_FILES.map((url) => new Request(url, { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('outrun-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // routing/search APIs: network only

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      // Page loads (with or without ?query) are answered with the cached index.html.
      if (req.mode === 'navigate') {
        const page = await cache.match('index.html');
        if (page) return page;
      }
      const hit = await cache.match(req, { ignoreSearch: true });
      if (hit) return hit;
      try {
        return await fetch(req);
      } catch (err) {
        if (req.mode === 'navigate') {
          const fallback = await cache.match('index.html');
          if (fallback) return fallback;
        }
        throw err;
      }
    })(),
  );
});
