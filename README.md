# Outrun GPS

A turn-by-turn car navigator that draws the road ahead as a 16-bit, Outrun-style pseudo-3D racetrack, with a white Peugeot 405 seen from behind. It is a Progressive Web App (PWA): plain HTML, JavaScript and Canvas, no build step, no server code, no accounts, no tracking. It plays no sound; the car stereo does that.

Version 1.0.0. Primary platform: Chrome on Android 10+, landscape.

## Install on your phone (Android, Chrome)

1. Open the app URL in Chrome (for GitHub Pages: `https://baiers.github.io/Outrun-gps/`).
2. Chrome menu (⋮) → **Install app** (or **Add to Home screen**).
3. Start it from the home screen icon. It opens full screen, in landscape, without browser bars.
4. Tap **Giv adgang** and allow location ("While using the app").
5. Mount the phone in landscape and keep it on a charger. The screen stays on while you navigate, and GPS plus a 30 fps animation uses a lot of battery.

### iPhone (secondary, works with less polish)

Safari → Share → **Add to Home Screen**. Known iOS limits: no true full screen, the landscape lock from the manifest is ignored (turn the phone yourself), the keep-screen-on feature needs iOS 16.4 or newer, and iOS stops GPS for web apps when the screen locks.

### Desktop (for development)

Open the URL in Chrome, Edge or Firefox. Desktop GPS is often missing or IP based, so turn on **Demo** in settings. Press F11 for full screen.

## Using it

* **Home screen:** the road follows your driving. Speed is bottom left. **Sæt destination** bottom right, settings (gear) top right.
* **Search:** type an address or place; results appear as you type. Recent destinations are listed when the field is empty.
* **Confirm:** shows the route on a neon map with distance and time. **Start navigation**.
* **Driving:** top left shows the next manoeuvre, its distance and the street; it blinks under 50 m. Roundabouts show the exit number. Top right shows time left, distance left and arrival time. The road ahead bends like the real route ahead.
* **Tap anywhere** to show **Stop navigation** (and a gear button) for 5 seconds. **Long press** opens settings.
* If you leave the route, a new route is calculated automatically.
* At the destination: **ANKOMMET**, a chequered finish line and confetti.
* If you switch apps, take a call or Android closes the app, the trip resumes when you come back.

### Demo mode

Settings → Demo → Til. A simulated car drives a recorded route in Copenhagen (Rådhuspladsen to Valby). Destinations you search for are driven by the simulated car from its current position. Useful at the desk and for showing the app.

### Settings

Theme (Sunset, Midnight, Vaporwave), units (km or miles), frame rate (30 or 60 fps; 30 is the default to save battery and heat), FPS counter, demo mode, clear cache (search cache and destination history). About shows version, credits and the OpenStreetMap attribution.

## Hosting

Any static HTTPS host works (GitHub Pages, Netlify, Cloudflare Pages). HTTPS is required for GPS and for installing the app.

GitHub Pages for this repository: repository **Settings → Pages → Build and deployment → Deploy from a branch**, pick the branch and folder `/ (root)`, save. All paths in the app are relative, so it works under `/Outrun-gps/`.

### Releasing a new version

Change `VERSION` in `sw.js` and `APP_VERSION` in `js/config.js` to the same new number (a unit test checks they match). Without a new version number, installed phones keep using the cached old files. Phones download the new version in the background and switch to it on the next start, or immediately if no trip is running.

## Data, privacy and the free services

Everything is stored on the phone in `localStorage`: settings, the last 10 destinations, a 24 hour search cache and the active route. Nothing is sent anywhere except:

| Service | What is sent | When |
| --- | --- | --- |
| [FOSSGIS OSRM](https://routing.openstreetmap.de/about.html) (`routing.openstreetmap.de`) | start and destination coordinates | starting a route, rerouting |
| [Photon by Komoot](https://photon.komoot.io) (`photon.komoot.io`) | the search text and your position rounded to about 100 m | searching |

Both are free, run by volunteers or companies on a fair-use basis, and allow light, non-commercial use only (FOSSGIS: max 1 request per second). The app rate limits itself, caches searches and only asks for a new route when you leave the route (at most every 10 seconds, with back-off). This is fine for a personal app. **For a wider release you need a routing and search provider with a commercial agreement** (for example GraphHopper or Stadia Maps). The routing code is isolated in `js/routing.js` (`fetchRoute` + `normalizeOsrm`) and search in `js/geocode.js`, so the provider can be swapped there.

Map data © OpenStreetMap contributors, ODbL. The attribution and a "fix the map" link are shown on the search and route screens and in About.

## How it works (short)

* `js/road.js` draws the road the way 1980s arcade racers did: the road is a chain of 2 m segments, projected one screen row at a time. Curves come from the real route geometry ahead (bearing change per 2 m, smoothed over about 16 m and softly capped, because pseudo-3D cannot show a 90° city corner literally). Without a destination the road bends with your current turning rate. Hills are cosmetic.
* The scene is drawn at about 270 pixels tall and scaled up with hard pixel edges. That is the 16-bit look and it is very cheap to draw. If the frame rate drops below 28 fps for 3 seconds the scene resolution steps down to 0.75x, then 0.5x.
* `js/routing.js` snaps each GPS fix to the route (searching near the last position first, so roads that pass close to themselves do not cause jumps) and predicts movement between fixes, so the road moves smoothly at 30 or 60 fps from 1 Hz GPS. In a tunnel it keeps rolling for 10 seconds, then slows to a stop.
* `js/gps.js` filters GPS glitches (impossible jumps), derives speed and heading when the phone does not report them, and restarts the location watch when positions stop arriving.

## Files

```
index.html, style.css, manifest.json, sw.js
js/app.js            boot, main loop, glue between all parts
js/config.js         every constant: colours, speeds, thresholds, URLs
js/state.js          screen state machine + localStorage persistence
js/renderer.js       canvases, adaptive resolution, car placement
js/road.js           pseudo-3D road, curve sources, hills
js/sprites.js        pixel icons (arrows, gear) and roadside objects as text
js/peugeot.js        the car sprite as text (edit it pixel by pixel)
js/hud.js            turn box, ETA, speedometer, badges
js/screens.js        splash, permission, search, confirm map, settings, dialogs
js/gps.js            real GPS wrapper and the demo GPS
js/geocode.js        address search (Photon) with cache and rate limit
js/routing.js        route fetching, preparation, snapping, smoothing
js/instructions.js   OSRM manoeuvres to Danish text and icons
js/wakelock.js       keeps the screen on while driving
js/utils.js          geo maths, formatting, storage, fetch with timeout
assets/              icons, font (Press Start 2P, SIL OFL), demo route
tests/               unit tests (node:test) and browser tests (Playwright)
tools/               dev scripts: make icons, convert a demo route
```

### Editing the car

`js/peugeot.js` contains the car as 56 text rows of 96 characters, one character per pixel, with a colour legend at the top. Change characters and reload. To regenerate the app icons from the sprite afterwards: `python3 tools/make-icons.py` (needs Pillow).

## Development

```sh
python3 -m http.server 8080          # then open http://localhost:8080
```

URL switches: `?nosw` skips the service worker (no stale cache while editing), `?debug` enables info logging and exposes `window.__outrun`.

### Tests

```sh
node --test tests/*.test.mjs                                   # unit tests, Node 20+
NODE_PATH=$(npm root -g) node tests/e2e/run.cjs                # browser scenarios
NODE_PATH=$(npm root -g) node tests/e2e/soak.cjs 30 30         # 30 min soak at 30 fps
```

The browser tests need Playwright with Chromium installed globally (it is not a dependency of the app). They serve the app locally and answer routing and search requests with recorded fixtures from `tests/fixtures`, so they never call the public servers.

| Scenario | What it checks |
| --- | --- |
| `journey` | demo mode: search, confirm, navigate, tap for stop button, arrival, history, settings survive a restart |
| `realgps` | emulated GPS: permission, snapping, 60 s GPS loss with "Søger GPS", recovery, off-route reroute |
| `offline` | 60 s offline during a trip, then a restart without internet (served by the service worker, trip resumed) |
| `lifecycle` | page frozen for 20 s like Android in the background, then resumed; reload resumes the trip |
| `crash` | an error in the main loop shows the crash screen; Genstart resumes the trip |
| `soak.cjs` | 30 min trip with the CPU slowed 4x: frame rate, memory growth, no errors |

## Changes from the original v1.0 spec, and why

1. **Real routing (OSRM) instead of line-of-sight.** Turn icons, street names and distance to the next turn need a real route.
2. **No Overpass.** The road shape comes from the route itself. Polling Overpass every 100 m would break its usage policy and matching GPS to arbitrary ways is fragile.
3. **Photon instead of Nominatim for search.** Nominatim's policy forbids autocomplete from the client, and browsers cannot set a User-Agent anyway.
4. **Landscape only, HUD as an arcade overlay**, with large driving text (the distance is at least 26 px) because 16 px is too small at arm's length.
5. **Screen Wake Lock** (missing in the spec): without it the screen sleeps and GPS stops.
6. **Bundled pixel font with Æ Ø Å** (Press Start 2P, SIL Open Font License).
7. **Full set of manoeuvre icons** including roundabout exit numbers, in Danish.
8. **Automatic rerouting** when off the route.
9. **The sprite follows the real car** in the photos (no spoiler, ribbed panel, Danish plate).
10. **Service worker caches only the app**; API calls are handled by the app. Relative `start_url` so it works on GitHub Pages.
11. **Confirm screen draws the route as a neon vector map** instead of map tiles (no tile usage policy, fits the style).
12. **No kiosk mode**: it runs as a normal app on your everyday phone. GPS is stopped when the app is hidden and no trip is running.
13. **30 fps default**, 60 fps selectable.
14. **Cosmetic hills** (OSRM has no elevation data).
15. **Splash only while loading**, not a fixed 2 seconds.
16. **Speedometer** in the HUD (GPS speed).
17. **Arrival at 40 m** from the end of the route (or the place), not 100 m.

## Acceptance checklist (v1.0)

Verified here = by the automated tests in a headless Chromium. On device = needs a real phone and a real drive.

| # | Criterion | Status |
| --- | --- | --- |
| 1 | Installs as PWA on Android 10+ Chrome/Edge | manifest and service worker verified here; install on device |
| 2 | Installs on iOS 16+ Safari | on device |
| 3 | Runs in desktop Chrome/Edge/Firefox | Chromium verified here; Firefox on device |
| 4 | Opens full screen without browser UI on Android | on device (manifest `display: fullscreen`) |
| 5 | Works offline after first load | verified here (`offline`) |
| 6 | GPS updates at least 1 per second | follows the phone's GPS; on device |
| 7 | Road bends with the movement | verified here (route curves, demo drive) |
| 8 | Peugeot 405 sprite recognisable and animated | verified here (screenshots) |
| 9 | Set destination with search | verified here (`journey`, mocked API); live API checked manually |
| 10 | Turn icon and distance update correctly | verified here; real streets on device |
| 11 | ETA calculated and shown | verified here |
| 12 | Settings saved and loaded on restart | verified here (`journey`) |
| 13 | Three colour themes | verified here |
| 14 | No crash in 30 minutes | verified here (`soak.cjs`) |
| 15 | No crash with 60 s GPS loss | verified here (`realgps`) |
| 16 | No crash with 60 s network loss | verified here (`offline`) |
| 17 | Stable above 30 fps on a Galaxy A52 | approximated here with 4x CPU throttling; confirm on device (Settings → Vis FPS) |
| 18 | Code commented and readable | every file has a header and inline comments |
| 19 | README explains installation and use | this file |
| 20 | No sound, no audio APIs | verified here (unit test scans the code) |

### Test drive checklist (on your phone)

1. Install, allow location, check the app opens full screen in landscape.
2. Settings → Vis FPS → Til. Drive a few minutes and check it stays at 30 (or 60 if selected).
3. Navigate somewhere with several turns and a roundabout. Check the arrow, distance and exit number against reality.
4. Miss a turn on purpose: a new route should appear within about 10 seconds.
5. Drive through a tunnel or a parking garage: "Søger GPS" appears, the road keeps rolling briefly, and recovers afterwards.
6. Switch to another app for a minute during navigation and come back: the trip continues.
7. Turn on flight mode during navigation for a minute: OFFLINE shows, navigation continues on the stored route.
8. Leave it running for 30 minutes on the charger and check that the phone does not get too hot.
