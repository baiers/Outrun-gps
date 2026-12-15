# Outrun GPS

A turn-by-turn car navigator drawn as a 16-bit, Outrun-style racer, with a white Peugeot 405 seen from behind. The world around you is real: roads with their real shape, width and number of lanes, buildings at their real places and heights, and trees where OpenStreetMap has them, all in chunky low resolution pixels. The car keeps to the right-hand lane. It is a Progressive Web App (PWA): plain HTML, JavaScript, WebGL and Canvas, no build step, no server code, no accounts, no tracking. It plays no sound; the car stereo does that.

Version 1.5.3. Primary platform: Chrome on Android 10+, landscape.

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

* **Home screen:** the car drives through the real streets around you, snapped to the road you are on. Speed is bottom left. **Sæt destination** bottom right, settings (gear) top right. The map data for the area is downloaded as you go (badge **HENTER KORT...**; **INGEN KORTDATA** when offline or the map server fails, then only the route road is drawn).
* **Search:** type an address or place; results appear as you type. Recent destinations are listed when the field is empty.
* **Confirm:** shows the route on a neon map with distance and time. **Start navigation**.
* **Driving:** top left shows the next manoeuvre, its distance and the street; it blinks under 50 m. Roundabouts show the exit number. Top right shows time left, distance left and arrival time. The route is shown as a thin stripe in your lane, a floating arrow over the next junction, or both (Settings → Rute).
* **Tap anywhere** to show **Stop navigation** (and a gear button) for 5 seconds. **Long press** opens settings.
* **REC** under the time left means the trip recorder is on (Settings → Optag ture).
* If you leave the route, a new route is calculated automatically: about 2 seconds after you turn onto another road, or after 3 seconds more than 40 m from the route.
* At the destination: **ANKOMMET**, a chequered finish line and confetti.
* If you switch apps, take a call or Android closes the app, the trip resumes when you come back.

### Demo mode

Settings → Demo → Til. A simulated car drives a recorded route in Odense (Banegården to Odense Zoo, 3.8 km). The map data for that route ships with the app, so demo mode works offline. Destinations you search for are driven by the simulated car from its current position. Useful at the desk and for showing the app.

### Settings

* **Tema:** Realtid (default), Sunset, Midnight, Vaporwave. **Realtid** follows the real sun where you are: night, dawn, daylight and sunset colours blend by the sun's height, and the sun stands at its true compass direction and height, so you only see it when you drive towards it (and buildings can hide a low sun). Sunset and Midnight are fixed retro palettes with the classic sun always ahead; Vaporwave is a neon grid world.
* **Kamera:** Lav, Mellem (default, the car is about a fifth of the screen width), Høj (overview) or Arkade (the proportions of the arcade racers, measured on the original: about two thirds of the screen is sky, clouds and hills, the car sits at the very bottom and fills about a fifth of the screen height, and the road shows as a strip above its roof; the price is that the first 40 m of road straight ahead hide behind the car).
* **Rute:** Streg (default, a thin stripe in your lane), Pil (a pixel arrow floating over the junction of the next turn, visible from about 350 m, pointing the way to turn) or Begge.
* **Kantsten:** Rød/hvid (default, the curbs alternate red and white every 3 m like a race track) or Normal (plain grey curbs). Vaporwave keeps its neon curbs either way.
* **Bilens sving:** GPS (default) or Telefonen. What turns the car on screen in a bend. With GPS it is how fast the heading turns, which lags a second or so behind the real car and wobbles with GPS noise when you drive without a route. With Telefonen it is the phone's gyroscope, which feels the car turn the moment you turn the wheel, however the phone sits in its holder (gravity tells the app which way is up). Browsers do not agree on the order the gyroscope's three axes come in (Chrome on Android sends them in another order than the standard says, which 1.5.1 found on a real drive: right turns read at a third of their size), so the app learns the phone's order in the first corners of a drive, only while driving, and keeps it. Only the car's turning follows the phone; the road, the camera and the navigation still follow the GPS. In a parked car turning the phone does nothing (no speed, no turn). If the phone has no gyroscope or refuses access, the app says so and the GPS turns the car. Not used in demo mode. On a route the gyroscope also puts the car in the corner on time (1.4.4): it knows the car has turned before the late GPS does, and the route says where the road has turned that far, so the road on screen catches up there. Each sharp corner (a city junction, not a long sweep) also teaches the app how many seconds late the phone's GPS is, so it shows the car that much further on everywhere, also on the straights and also with GPS. The app keeps that number for the next trip. It is learnt both ways (1.5.1): when the car on screen is already round the corner as the real one turns, the number comes down. Numbers learnt before 1.5.1 are dropped (they came from the gyroscope read in the wrong order).
* **Optag ture:** Fra (default) or Til. The trip recorder: while it is on, the app keeps on the phone everything it sees and does (GPS readings, the motion sensor, where it shows the car, the routes, map downloads, frame rate, warnings and errors), at most the last 6 hours. **Optagelse → Gem** saves the newest 3 hours as a file (`outrun-tur-DATE-TIME.json.gz`, about 1 MB per hour) in Downloads, to send to whoever looks into a problem; **Slet** deletes it. Nothing is sent anywhere by the recorder itself. The file holds every position of the drive, so only share it with someone you would tell where you drove.
* Units (km or miles), frame rate (30 or 60 fps; 30 is the default to save battery and heat), FPS counter (1.4.4: with a line for test drives, see the checklist), demo mode, clear cache (search cache, map data and destination history). About shows version, credits and the OpenStreetMap attribution.

## Hosting

Any static HTTPS host works (GitHub Pages, Netlify, Cloudflare Pages). HTTPS is required for GPS and for installing the app.

GitHub Pages for this repository: repository **Settings → Pages → Build and deployment → Deploy from a branch**, pick the branch and folder `/ (root)`, save. All paths in the app are relative, so it works under `/Outrun-gps/`.

### Releasing a new version

Change `VERSION` in `sw.js` and `APP_VERSION` in `js/config.js` to the same new number (a unit test checks they match). Without a new version number, installed phones keep using the cached old files. Phones download the new version in the background and switch to it on the next start, or immediately if no trip is running.

## Data, privacy and the free services

Everything is stored on the phone in `localStorage`: settings, the last 10 destinations, a 24 hour search cache and the active route (and, with Optag ture on, the trip recording in IndexedDB). Nothing is sent anywhere except:

| Service | What is sent | When |
| --- | --- | --- |
| [FOSSGIS OSRM](https://routing.openstreetmap.de/about.html) (`routing.openstreetmap.de`) | start and destination coordinates | starting a route, rerouting |
| [Photon by Komoot](https://photon.komoot.io) (`photon.komoot.io`) | the search text and your position rounded to about 100 m | searching |
| [Overpass API](https://wiki.openstreetmap.org/wiki/Overpass_API) (`overpass-api.de`, fallback `overpass.private.coffee`) | the corners of the map tiles needed (about 550 x 500 m each), which reveals the area you drive in | driving into an area without cached map data |

All are free, run by volunteers or companies on a fair-use basis, and allow light, non-commercial use only (FOSSGIS: max 1 request per second). Overpass is overloaded since 2025: its operators ask an app that uses it regularly for about 50 requests a day or less, all its users together, and ban addresses that use much more. So the app asks for up to 12 tiles in one request and keeps them: map tiles stay on the phone in IndexedDB (at most 1500, about 100 kB each); after 60 days a tile is still shown at once but downloaded again in the background, so a commute you drive often costs a few requests every two months. A trip into a new area costs a request per 12 tiles (about 3 km of route). A typical trip in town fetches a few hundred kB to a few MB of map data; with the route download (below) a long trip can fetch a few tens of MB, also on mobile data. The app rate limits itself, caches searches and only asks for a new route when you leave the route (at most every 10 seconds, with back-off). This is fine for a personal app. **For a wider release you need a routing and search provider with a commercial agreement** (for example GraphHopper or Stadia Maps). The routing code is isolated in `js/routing.js` (`fetchRoute` + `normalizeOsrm`) and search in `js/geocode.js`, so the provider can be swapped there.

Map data © OpenStreetMap contributors, ODbL. The attribution and a "fix the map" link are shown on the search and route screens and in About.

## How it works (short)

* **Map data:** `js/world/worker.js` (a Web Worker, so the screen never stutters) downloads OpenStreetMap data in fixed tiles of 0.005° x 0.008° (about 550 x 500 m) from Overpass: the tiles along the route corridor (250 m each side, 2.5 km ahead) or within 650 m when you drive without a route. While navigating it also downloads the map for the next 50 km of the route in the background (at most 250 tiles, nearest first, one request every 3 seconds at most, always after the tiles the car needs right now) into the phone's cache only, so a tunnel or a stretch without coverage further on does not leave the world empty; the 50 km horizon moves on every 5 km driven. The map the car needs now always comes first (1.4.4): a background download that is under way is stopped for it and done later. One request carries up to 12 tiles (1.5.2): the ones the car needs, nearest first, topped up with old tiles to refresh and the route further on; tiles side by side are asked for as one box. A real drive showed why: the overloaded server took 30 to 40 seconds for a request of two tiles and as long for a bigger one, so two at a time could not keep up with a car in town. The main server is `overpass-api.de`; while it waits out a failure (5, 15, 30, then 60 seconds) the fallback is tried, and a fallback that fails (on that drive it answered every request with an error page) is left alone for 15 minutes, so it no longer makes the wait for the main server longer. When only the background download fails, it waits 30 seconds to 2 minutes and the map around the car is not held up. After an answer the background download waits as long as that request took (1.5.3): the server keeps a client's slot closed for a while after each request, and asked again at once it often answers 502 (4 of 10 times on the recorded drives) or lets the request wait until it times out. The trip recording keeps the start of a server's error page (without IP addresses), so a recording shows whether the server was at capacity or refused the app. Only about 40 tiles are ever on the GPU. `js/world/osm.js` turns it into roads (class, lanes, lanes per direction, one way, width, layer), buildings (footprints with courtyards; height from `height`, else `building:levels` x 3 m, else a default by building type and footprint, which is what most Danish buildings get), areas (parks, water, woods, grass) and trees (mapped trees, plus sparse pixel trees inside woods and parks that have none mapped).
* **3D:** `js/world/mesh.js` builds road surfaces, curbs, lane markings (centre line, dashed lane lines, edge lines on motorways), extruded buildings and tree billboards; `js/world/gl.js` draws them with WebGL at about 270 pixels tall and scales up with hard pixel edges. That is the 16-bit look and it is cheap to draw. If the frame rate drops below 28 fps for 3 seconds the resolution steps down to 0.75x, then 0.5x. The world is flat (no elevation data).
* **Right lane:** OSRM returns the OSM node ids along the route, so each route segment is matched exactly to its OSM way and its lanes and width. The car drives in the centre of the rightmost lane in its direction (a two-lane street: 1.6 m right of the centre line; a one lane one-way street: the middle). Lane changes are eased over a second or two. Which real lane you are in cannot be known from phone GPS (its error is 3 to 10 m, a lane is 3 m wide).
* **Turn lanes (1.5):** before a junction where only some lanes go the route's way (OSM `turn:lanes`, which OSRM passes on per junction), the car moves into the rightmost lane that does: a left turn lane before a left turn, or the left lane where the right one only turns right. It moves over in 30 m, at most 150 m before the junction and never before the junction before it, and back to the right 20 m after it; the route stripe does the same. Only where the map says how many lanes go the route's way, so the car never ends up on the other side of the road; where the map has no turn lanes it stays right.
* **Camera and car:** a chase camera follows the car (Lav, Mellem, Høj, Arkade). The car is a sheet of 42 pixel art frames of the 405 round it (every 5 degrees up to 30 degrees from straight behind, every 10 beyond), rendered from a 3D model (see "The car" below), so it looks the same from every angle. It is sized from the 3D projection of a 1.72 m wide 405, so it matches the world, scaled by whole pixels so it stays crisp, and the picture is shifted so the car stands at the bottom of the screen. The frames are rendered from just 5° above, low behind the car like the arcade racers draw their cars, while the cameras look at the road from higher up (Arkade about 9°, Lav 17°, Mellem 22°). Arkade (camera 2.0 m up, 8 m behind, 44° lens, car at the very bottom edge) is tuned so the horizon, car size and road strip match frames measured from the arcade original; because a 405 is taller for its width than an arcade sports car, the car there is capped at a quarter of the screen height (`carMaxHeight`), a little smaller than its lane, so the road stays visible above its roof.
* **Arcade feel (1.3, 1.4):** `js/carmotion.js` turns speed and the rate of turning into sprite frames: in a bend the car yaws against the camera in steps of 5°, up to 30° in a city corner, so you see its side (the right side in a right turn), the body sinks a pixel over bumps while its shadow stays on the road, the car swings a little to the outside of the bend (harder in a tight city corner than in a long motorway sweep), the tail lights light up and glow on the paint round them when you slow down hard, and in a hard corner above about 16 km/h the rear tyres kick up puffs of dust. On a route the app knows where the road turns, so the car throws itself into a corner 0.4 s before it gets there and drifts round it, instead of reacting once it has turned. Roads and curbs carry their distance along the road to the GPU, so the asphalt gets alternating light and dark bands and the curbs alternate colours (red and white by day and at sunset) every 3 m. Both are fixed to the road, so they rush towards you like in the arcade racers, and fade out in the distance where they would only flicker. The HUD floats over the scene without boxes (black outlined text) with a segment speed bar, and the sky has pixel clouds and a band of distant hills at fixed compass directions.
* **Realtime sky:** `js/sun.js` computes the sun's elevation and compass direction from the clock and your position (NOAA formulas, accurate to a fraction of a degree) and blends the palettes; `js/sky.js` draws the sky and sun on a canvas behind the 3D world.
* Without WebGL the app falls back to the classic pseudo-3D road (`js/road.js`).
* `js/routing.js` snaps each GPS fix to the route (searching near the last position first, so roads that pass close to themselves do not cause jumps) and predicts movement between fixes, so the road moves smoothly at 30 or 60 fps from 1 Hz GPS. The car on screen never jumps or reverses because of GPS noise: a gap to the GPS position is closed by driving a little faster or slower, noise within a few metres is ignored (8 m when standing still, so the car does not creep at a red light), and only a gap of more than 80 m (a reroute) is jumped. Free driving without a route works the same way: the car drives along the trail the GPS position leaves on the map's roads, a steady 3 m plus half a second behind it, because between fixes that position is only a guess straight on; when the next fix shows the road turned earlier, the guessed points past the corner are dropped and the car eases onto the new road instead of driving back. In a tunnel it keeps rolling for 10 seconds, then slows to a stop.
* **Leaving the route (1.5.1):** off the route when more than 40 m from it for 3 s, or sooner (1.5 s) when 20 m from it and heading more than 50° away from it, by the gyroscope's heading or the GPS's, either is enough. The gyroscope's heading is set to the route's on straights to take out its drift, but only when the car really heads that way: the car on screen runs a little ahead, and after a junction the driver went straight past, it is already on the route's next straight.
* **GPS lag (1.4.4):** a phone hands over each GPS position a moment after it measured it, and the app does not take old cached positions. Each position counts from the time the GPS measured it, not when it arrived, and the car on screen is shown a learnt number of seconds (at most 2) further on than the GPS says. `js/cornersync.js` learns that number in sharp corners with the gyroscope (Bilens sving: Telefonen); it is only learnt at a steady speed above 18 km/h, and a measurement no GPS could explain is left out.
* `js/gps.js` filters GPS glitches (impossible jumps), derives speed and heading when the phone does not report them, and restarts the location watch when positions stop arriving.

## Files

```
index.html, style.css, manifest.json, sw.js
js/app.js            boot, main loop, glue between all parts
js/config.js         every constant: colours, speeds, thresholds, URLs
js/state.js          screen state machine + localStorage persistence
js/renderer.js       canvases, adaptive resolution, car placement
js/sky.js            sky gradient, sun, clouds and hills behind the 3D world
js/sun.js            sun position and the realtime theme
js/world/world.js    which map tiles are needed, talks to the worker
js/world/worker.js   downloads (Overpass), parses and caches (IndexedDB) tiles
js/world/osm.js      OSM elements to roads, buildings, areas, trees
js/world/tiles.js    the tile grid
js/world/mesh.js     3D geometry for one tile
js/world/gl.js       WebGL renderer: shaders, theme styles, turn arrow
js/world/route.js    the route in the world: lane matching, stripe, finish
js/world/pose.js     car position, lane offset, chase camera, road snapping
js/vendor/earcut.js  polygon triangulation (ISC licence, by Mapbox)
js/road.js           classic pseudo-3D road (fallback without WebGL)
js/sprites.js        pixel icons (arrows, gear) and roadside objects as text
js/carsprite.js      the car: draws a frame of the car sheet, brake lights, dust
js/carmotion.js      bumps, turn frames and sliding in corners
js/motionsensor.js   the phone's gyroscope as the source of the car's turning
js/recorder.js       the trip recorder (Settings → Optag ture)
js/cornersync.js     the car into the corner on time, and how late the GPS is
js/hud.js            turn instruction, ETA, speedometer and speed bar, badges
js/screens.js        splash, permission, search, confirm map, settings, dialogs
js/gps.js            real GPS wrapper and the demo GPS
js/geocode.js        address search (Photon) with cache and rate limit
js/routing.js        route fetching, preparation, snapping, smoothing
js/instructions.js   OSRM manoeuvres to Danish text and icons
js/wakelock.js       keeps the screen on while driving
js/utils.js          geo maths, formatting, storage, fetch with timeout
assets/              icons, font (Press Start 2P, SIL OFL), the car sheet, demo route and its map data
tests/               unit tests (node:test) and browser tests (Playwright)
tools/               dev scripts: pack the car sheet, make icons, convert a demo route, build the demo map,
                     and look at recorded drives (trip.mjs, trip-replay.cjs, aerial.py, street-photo.py)
```

### The car

The car is `assets/car/peugeot405.png`: 42 frames of 192 × 88 pixels, 6 to a row, ordered by angle: every 5 degrees up to 30 degrees either side of straight behind (0 is the rear facing the camera, 90 the car pointing right), every 10 degrees beyond, with its shadow in `peugeot405-shadow.png` (50 % black, drawn under the car so it stays on the road when the body bumps) and what the app needs to know about the frames in `peugeot405.json`: where the tyres meet the road, how wide the body is, where the tail lights and rear tyres are in each frame. The brake light frames are made in the browser by lighting up the reds of the sheet.

The frames are rendered from the 3D model ["Peugeot 405 GLX 1987"](https://skfb.ly/oIq8R) by Mpgs.studio3DModels on Sketchfab, licensed [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), repainted white with a blank number plate and drawn as pixel art. The licence asks for this credit; it is also at the bottom of the settings screen and in the JSON.

To use a new render: put `car_AAA.png` and `shadow_AAA.png` for each angle AAA (000 to 355) in a folder (all the same size, any size, transparent background, the car centred, the same camera for every frame, and a frame for every `turnStepDeg` step the car can turn to: 000, 005 to 030 and 330 to 355 today) and run `python3 tools/pack-car-sheet.py <folder>` (needs Pillow). It packs both sheets losslessly as indexed PNGs and measures the JSON; bump the version in `sw.js` so phones fetch the new car. The unit tests check the sheet against the JSON.

The app icons show the same car from straight behind on a pixel sunset road: after packing a new sheet, run `python3 tools/make-icons.py` too.

## Development

```sh
python3 -m http.server 8080          # then open http://localhost:8080
```

URL switches: `?nosw` skips the service worker (no stale cache while editing), `?debug` enables info logging and exposes `window.__outrun`, `?clock=2026-06-21T21:30` runs the realtime sky from that time.

`tests/e2e/preview/world.html` renders the demo map without the app (query `along`, `theme`, `cam`), handy when changing the 3D code.

### Looking at a recorded drive

A drive recorded with Settings → Optag ture and saved with Gem can be looked at here:

```sh
node tools/trip.mjs report outrun-tur-2026-12-14-1530.json.gz          # what went wrong
NODE_PATH=$(npm root -g) node tools/trip-replay.cjs FILE [--at 15:32:10 ...] [--aerial] [--photo]
```

* `report` finds problems without being told where: the phone's gyroscope is the truth for when the car really turned, so for each corner it says how many seconds later the car on screen and the GPS heading turned. Also GPS gaps and accuracy, how old positions were on arrival, stretches without map under the car (with the download errors), leaving the route and how long the new route took, slow frames, errors and warnings, and (an experiment) swerves that look like lane changes.
* `trip-replay.cjs` plays the drive back through today's app in a headless browser: from 45 s before each moment (default: the problems the report finds), or from when the driver started the route if that was later with the settings, route and GPS lead it had then, fed the recorded GPS readings and motion sensor at their recorded times, with real map data from the OpenStreetMap API (cached in the system temp folder). It saves a sheet of screenshots around each moment (`replay/HHMMSS.png`) and the app's state at each (`.json`).
* `--aerial` puts the app's picture at the moment next to an aerial photo of the spot, turned so the car's heading points up, with on top: the app's car and the path it drew it along (magenta), the raw GPS readings with their accuracy (yellow, the one the app had at the moment ringed, readings the app threw away as glitches crossed out in red) and the route (cyan). Under it: how far the GPS was from the car's path, sideways and along, and how far right of the route's line (the road's middle in OSM) the app put the car. So it shows at a glance whether the car was drawn on the real road and in the real lane, and whether the route follows the road. `tools/aerial.py`, also runs on its own with `--lat --lon --heading`. Photos from Esri World Imagery: no account and no key, about 8 cm a pixel all over Denmark, credited under the picture; for looking at here only, never in the app or the repository.
* `--photo` puts the app's picture at the moment next to a real street photo from where the app's camera stood, turned the same way with the same lens (`tools/street-photo.py`, also runs on its own with `--lat --lon --heading`). Only free sources:
  * [Panoramax](https://panoramax.xyz) (`api.panoramax.xyz`): open street photos, no account and no key. 360° panoramas are turned to the app's view; a flat photo is used only when it points within 40° of the car's heading and no panorama is near. Coverage in Denmark is spotty: parts of Copenhagen, Aarhus and Odense, little elsewhere.
  * [Mapillary](https://www.mapillary.com) (`graph.mapillary.com`): free and covers much more, but needs a free account and its client token. The token is added by the network of the environment the tool runs in (header `Authorization: Bearer`), never written in a file. Without it the tool says "Mapillary: ikke sat op" and uses Panoramax alone.

  The tool takes the photo nearest the camera (newer wins a close call) and writes source, date, distance, photographer and licence under it. A panorama's direction comes from the photo's metadata, often from where the next photo was taken, so in a turn it can be 10 to 20° off. The photos are their photographers' (CC BY-SA 4.0): for looking at only, never in the repository.

### Tests

```sh
node --test tests/*.test.mjs                                   # unit tests, Node 20+
NODE_PATH=$(npm root -g) node tests/e2e/run.cjs                # browser scenarios
NODE_PATH=$(npm root -g) node tests/e2e/soak.cjs 30 30         # 30 min soak at 30 fps
```

The browser tests need Playwright with Chromium installed globally (it is not a dependency of the app). They serve the app locally and answer routing and search requests with recorded Odense fixtures from `tests/fixtures`, and map requests with a made-up street grid (`tests/e2e/lib.cjs`), so they never call the public servers.

| Scenario | What it checks |
| --- | --- |
| `journey` | demo mode: search, confirm, navigate, tap for stop button, arrival, history, settings survive a restart |
| `realgps` | emulated GPS: permission, snapping, 60 s GPS loss with "Søger GPS", recovery, off-route reroute |
| `offline` | 60 s offline during a trip, then a restart without internet (served by the service worker, trip resumed) |
| `lifecycle` | page frozen for 20 s like Android in the background, then resumed; reload resumes the trip |
| `crash` | an error in the main loop shows the crash screen; Genstart resumes the trip |
| `world` | WebGL world: demo map under the car, right lane, route matched to OSM ways, tiles stream when driving out of the demo area, camera setting, Arkade framing (horizon, car size and road above the roof), Kantsten setting, GPU context loss and restore |
| `display` | Rute: Pil shows the arrow for the next turn and hides the stripe; Realtid gives a night sky at night |
| `sensor` | Bilens sving: Telefonen: refused access falls back to GPS with a notice, a browser without a gyroscope gets a notice, a played gyroscope turns the car right, left and straight, a silent one hands back to the GPS |
| `cornersync` | GPS 1.5 s late, gyroscope on time, two sharp corners: the lead is learnt and kept, and in the second corner the car on screen is within a few metres of the real one (15 m behind on GPS alone) |
| `mapslow` | a map server that takes 8 s: the map where the car is now does not wait behind the background download (which is stopped and goes on later), and the diagnostics line knows the download time |
| `mapserver` | the main map server at capacity (quick 502) and the fallback broken (error page), as on a real drive: the fallback is asked once, the main one again after 5 s and 15 s, 12 tiles per request; then all the map on the phone is made 100 days old: shown at once after a restart, downloaded again in the background |
| `record` | Optag ture: REC badge, a drive is recorded (GPS, motion sensor at 10 Hz, state at 4 Hz, route answer, navigation, map tiles), Gem saves a gzip file in the right format, Slet empties it |
| `mapfail` | the map server keeps failing: INGEN KORTDATA, the trip goes on |
| `nogl` | no WebGL: the classic road takes over |
| `soak.cjs` | 30 min trip with the CPU slowed 4x: frame rate, memory growth, no errors |

## Changes from the original v1.0 spec, and why

1. **Real routing (OSRM) instead of line-of-sight.** Turn icons, street names and distance to the next turn need a real route.
2. **Overpass in tiles (since v1.1).** v1.0 had no map data; v1.1 draws the real world. Instead of polling Overpass every 100 m (against its usage policy) the app fetches fixed tiles a dozen at a time along the route, keeps them on the phone (refreshed after 60 days) and backs off when the server is busy. The car is placed on the route (exact, from OSRM), not matched to arbitrary ways.
3. **Photon instead of Nominatim for search.** Nominatim's policy forbids autocomplete from the client, and browsers cannot set a User-Agent anyway.
4. **Landscape only, HUD as an arcade overlay**, with large driving text (the distance is at least 26 px) because 16 px is too small at arm's length.
5. **Screen Wake Lock** (missing in the spec): without it the screen sleeps and GPS stops.
6. **Bundled pixel font with Æ Ø Å** (Press Start 2P, SIL Open Font License).
7. **Full set of manoeuvre icons** including roundabout exit numbers, in Danish.
8. **Automatic rerouting** when off the route.
9. **The car is a real 405** rendered from a 3D model in 42 angles, low from behind (since 1.4), white, with a blank plate.
10. **Service worker caches only the app**; API calls are handled by the app. Relative `start_url` so it works on GitHub Pages.
11. **Confirm screen draws the route as a neon vector map** instead of map tiles (no tile usage policy, fits the style).
12. **No kiosk mode**: it runs as a normal app on your everyday phone. GPS is stopped when the app is hidden and no trip is running.
13. **30 fps default**, 60 fps selectable.
14. **Flat world** (no elevation data; v1.0 had cosmetic hills).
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

New in 1.5:

* Music (1.5.3): does your music still dip now and then while the app is open? The app makes no sound, but the distance on the driving screen was marked for screen readers, so a speaking accessibility service could read every change aloud and turn the music down meanwhile. If it still dips, note when (at turns, every few seconds, at random) and whether it also happens without the app.
* The map (1.5.2): with Optag ture on, drive somewhere you have not driven for a while. Is there map under the car most of the way? The recording now says which server answered and how many tiles each request carried. Then drive the same way again: the map should be there at once all the way.
* With Bilens sving → Telefonen (1.5.1): does the car turn as much in right turns as in left turns? Turn the diagnostics on (Settings → Vis FPS): after a few corners the `forud` number should settle where it belongs on your phone (your last drive says near 0 s, it was 1.15 s). Leave the route on purpose: is the new route there within 2 to 3 seconds?
* Settings → Optag ture → Til before a drive (1.5.0). Afterwards Settings → Optagelse → Gem, and send me the file from Downloads. I find the problems in it myself, can play the drive back and compare it with aerial photos and street photos. Say if something felt wrong that the file may not show ("the road looked too narrow at the roundabout").
* Turn lanes (1.5.0): before a junction where you have to be in a certain lane (a left turn lane, or the left lane where the right one only turns right), does the car move into it in good time, and back afterwards? Where the map has no turn lanes it stays right.

New in 1.4:

* Turn on Settings → Vis FPS for these drives (1.4.4). Next to the frame rate it shows a line like `GPS 0.4s · forud 1.1s · kort 0 3.2s`: how old each GPS position is when it arrives, how many seconds further on than the GPS the car is shown (learnt in sharp corners), and for the map how many tiles are waiting, how long the last download took and, if it failed, why (`timeout`, `HTTP 429` and so on). A screenshot of that line after a drive tells me where the time goes.
* With Bilens sving → Telefonen (1.4.4): on a route, does the road on screen turn when you do at a junction, instead of a moment later? After a few corners, is the car also on time on the straights (the `forud` number should settle around 1 s)?
* Turn off the route on purpose (1.4.4): is the new route there within a few seconds, and the map around you soon after?
* Settings → Bilens sving → Telefonen (1.4.3): does the car turn with you the moment you turn the wheel, the right way (right side in a right turn)? Does it stay straight on a straight road, also over bumps? Try with the phone in its holder and lying on the seat. If it turns the wrong way or not at all, tell me which phone.
* With GPS (1.4.3): on a steady bend, does the car hold its angle without flicking between two frames?
* The app icon (1.4.3) now shows the new car. Android can take a day or so to update an installed app's icon; reinstalling updates it at once.

* Does the new car look right from behind and in turns? It turns up to 30° in steps of 5°, with its real side, both wheels and its shadow. Does it turn smoothly, without flicking between two frames on a steady bend?
* Brake hard: do the tail lights light up and glow?
* The car is drawn low from behind (5°) while you see the road from higher up. Does it look planted on the road with Lav and Mellem? With Arkade, is the car big enough?

New in 1.3:

* Does it feel faster? Watch the curbs and asphalt bands, and the car swinging out in roundabouts and corners.
* Settings → Kamera → Arkade: two thirds sky, the car at the bottom edge. Can you still see where the road goes in a city turn?
* Settings → Kantsten → Normal: grey curbs instead of red and white.
* Is the HUD text readable without the dark boxes, also against a bright sky in the sun?
* In a turn, do you see the side of the car on the side you turn to? Does it switch back cleanly when the road straightens? Does the car glide smoothly without jerking back and forth, also on real GPS?
* Without a route (1.3.5): does the car turn where the road turns, instead of running on past the corner first?
* On a route (1.3.5): does the car throw itself into the corner just before it and drift round it, without looking too early?
* Route download (1.3.8): start a longer trip, then turn on flight mode after a minute or two. Does the world keep its buildings and roads further along the route?

New in 1.1 and 1.2:

* Does the road ahead have the shape you see through the windscreen, with the right number of lanes, and is the car in the right-hand lane?
* Are the buildings in the right places? Heights are mostly estimated (few Danish buildings have heights in OSM).
* Settings → Rute → Pil: does the arrow over the junction point into the right street?
* Settings → Tema → Realtid: does the sky match the time of day, and is the sun where it really is?
* Check the frame rate in the city centre (Settings → Vis FPS) and how warm the phone gets.

From 1.0:

1. Install, allow location, check the app opens full screen in landscape.
2. Settings → Vis FPS → Til. Drive a few minutes and check it stays at 30 (or 60 if selected).
3. Navigate somewhere with several turns and a roundabout. Check the arrow, distance and exit number against reality.
4. Miss a turn on purpose: a new route should appear within about 10 seconds.
5. Drive through a tunnel or a parking garage: "Søger GPS" appears, the road keeps rolling briefly, and recovers afterwards.
6. Switch to another app for a minute during navigation and come back: the trip continues.
7. Turn on flight mode during navigation for a minute: OFFLINE shows, navigation continues on the stored route.
8. Leave it running for 30 minutes on the charger and check that the phone does not get too hot.
