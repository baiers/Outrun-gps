/*
 * config.js
 * ---------
 * Every tunable number, colour and URL in the app lives here, so you can
 * change the look or behaviour without hunting through the other files.
 *
 * Nothing in this file has side effects: it only exports constants.
 */

// Bump this when you deploy a new version. sw.js has the same number
// (a unit test checks that the two match).
export const APP_VERSION = '1.5.2';

// ---------------------------------------------------------------------------
// External services (all free, OpenStreetMap based, no API key needed)
// ---------------------------------------------------------------------------
export const API = {
  // Car routing by FOSSGIS (OSRM engine). Usage policy: max 1 request per
  // second, no heavy use, show attribution. https://routing.openstreetmap.de
  routingBase: 'https://routing.openstreetmap.de/routed-car',
  // Address search by Komoot (Photon engine). Built for search-as-you-type.
  geocodeBase: 'https://photon.komoot.io',
  // Link shown next to the attribution so people can fix map errors.
  fixTheMapUrl: 'https://www.openstreetmap.org/fixthemap',
  osmCopyrightUrl: 'https://www.openstreetmap.org/copyright',
  // Every network request is aborted after this many milliseconds.
  timeoutMs: 15000,
  // Minimum time between two requests to the same service.
  routingMinIntervalMs: 1100,
  geocodeMinIntervalMs: 1000,
};

// ---------------------------------------------------------------------------
// GPS
// ---------------------------------------------------------------------------
export const GPS = {
  // maximumAge 0: never a cached position, each one is measured fresh.
  watchOptions: { enableHighAccuracy: true, maximumAge: 0, timeout: 10000 },
  // A fix is dated by when it was measured (its own time stamp), not by when
  // it reached the app, but never older than this (a phone clock that is off).
  maxFixAgeMs: 2000,
  // Show "Søger GPS..." when no fix has arrived for this long.
  lostAfterMs: 10000,
  // After POSITION_UNAVAILABLE / TIMEOUT we restart the watch after this delay.
  retryAfterMs: 5000,
  // Fixes implying a speed above this (m/s) are treated as GPS glitches.
  maxPlausibleSpeed: 70, // 252 km/h
  // Speed used to animate the road is clamped to this (m/s). Display is not.
  maxAnimationSpeed: 36.1, // 130 km/h
  // Below this speed (m/s) GPS heading is too noisy to trust.
  minSpeedForHeading: 2.5,
  // How hard we must slow down (m/s per second) to light the brake lights.
  brakeDecel: 1.4,
};

// ---------------------------------------------------------------------------
// Navigation
// ---------------------------------------------------------------------------
export const NAV = {
  // Off route when further than this from the route line (metres)...
  offRouteDistance: 40,
  // ...for at least this long (ms). Then a new route is requested.
  offRouteTimeMs: 3000,
  // Sooner when the car clearly heads away from the route (another road at
  // a junction): this far off it (or the GPS accuracy, if worse), heading
  // more than offRouteAngle degrees from the route's direction, for this
  // long. By the gyroscope's heading (when it turns the car) or the GPS's:
  // either is enough.
  offRouteNear: 20,
  offRouteAngle: 50,
  offRouteFastMs: 1500,
  // Never ask for a new route more often than this (ms).
  rerouteMinIntervalMs: 10000,
  // We say "Ankommet" when this close to the destination (metres).
  arrivalRadius: 40,
  // The turn icon starts blinking when the turn is closer than this (metres).
  blinkDistance: 50,
  // While GPS is lost, keep coasting at the last speed for this long (ms).
  coastMs: 10000,
  // How the car on screen follows the GPS. It never jumps or drives
  // backwards: a gap to where the GPS says we are is closed by driving a
  // little faster or slower. Gaps within the dead zone are GPS noise and
  // ignored (a wider zone when standing still, so the car does not creep
  // at a red light); only a really big gap (a reroute, GPS catching up
  // after a tunnel) is jumped.
  followDeadZone: 3,       // metres
  followDeadZoneStill: 8,  // metres
  followGain: 0.5,         // extra m/s per metre of gap
  followSpeedLag: 3,       // 1/s, how quickly the speed on screen adapts
  followJump: 80,          // metres
  // The GPS position reaches the app late (the receiver filters it). With
  // the phone's gyroscope on a route (cornersync.js) the app sees each
  // corner the moment the car turns, measures how late the GPS is and
  // shows the car that much further on: the lead, learnt a share at a time,
  // at most leadMax seconds, kept on the phone for the next trip.
  leadMax: 2,              // seconds
  // Turn lanes (the route's lane data from OSM turn:lanes): the car moves
  // into a lane that goes the route's way at most this far before the
  // junction, and never before the junction before it.
  turnLaneBefore: 150,     // metres
  turnLaneShift: 30,       // metres to move over into it
  turnLaneBack: 20,        // metres after the junction to move back to the right
  leadLearn: 0.6,          // share of each corner's measurement taken on
  leadLearnSpeed: 5,       // m/s, learn only at a steady speed: slower, the GPS
                           // speed still lags a car pulling away and the
                           // measurement says more about that than the GPS
  syncRate: 6,             // 1/s, how fast the car catches up in a corner
  // An active route older than this is not resumed after a restart (ms).
  resumeMaxAgeMs: 2 * 60 * 60 * 1000,
  // Max entries kept in the destination history.
  historySize: 10,
};

// ---------------------------------------------------------------------------
// Pseudo-3D road
// ---------------------------------------------------------------------------
export const ROAD = {
  // One road segment represents this many real metres.
  segmentMetres: 2,
  // World units per segment (the classic arcade value).
  segmentLength: 200,
  // Half the road width in world units (wide, arcade style).
  roadWidth: 1100,
  // Camera height above the road in world units.
  cameraHeight: 1000,
  // Field of view in degrees.
  fieldOfView: 100,
  // Number of segments drawn ahead of the camera.
  drawDistance: 220,
  // Number of segments per light/dark colour band (rumble strips, grass).
  rumbleLength: 3,
  // Number of lanes painted on the road.
  lanes: 2,
  // Horizon height as a fraction of the screen height (from the top).
  horizon: 0.46,
  // Curves sharper than this get softly compressed (see road.js).
  maxCurve: 7,
  // Smoothing window for route curvature, in segments (8 x 2 m = 16 m).
  curveSmoothing: 8,
  // Height of the cosmetic hills in world units (0 = flat).
  hillAmplitude: 520,
  // Fog density: higher means the distance fades into the horizon sooner.
  fogDensity: 4.2,
  // Roadside decoration every N segments.
  decorationSpacing: 14,
};

// ---------------------------------------------------------------------------
// The 3D world built from OpenStreetMap (js/world/*)
// ---------------------------------------------------------------------------
export const WORLD = {
  // Map data is loaded in tiles of this size in degrees (about 550 x 500 m
  // in Denmark). A tile is the unit of download, cache and GPU upload.
  tileLat: 0.005,
  tileLon: 0.008,
  // Tiles closer than this to the route are loaded (metres).
  corridorMetres: 250,
  // How far ahead along the route tiles are loaded, and how far behind they
  // are kept (metres).
  aheadMetres: 2500,
  behindMetres: 400,
  // Without a route: tiles within this radius of the car (metres).
  freeRadiusMetres: 650,
  // While navigating, the map for this far ahead along the route is
  // downloaded to the phone in the background (also on mobile data), so a
  // tunnel or a stretch without coverage does not leave the world empty.
  // At most prefetchMaxTiles tiles, a request every prefetchIntervalMs at
  // most (the map server is a free service), and the horizon moves on
  // every prefetchStepMetres driven.
  prefetchMetres: 50000,
  prefetchMaxTiles: 250,
  prefetchIntervalMs: 3000,
  prefetchStepMetres: 5000,
  // At most this many tiles are kept on the GPU; the farthest go first.
  maxTiles: 40,
  // Tiles asked for in one Overpass request: the map the car needs now,
  // nearest first, topped up with the route further on. The public servers
  // are overloaded (a request waits 10 to 40 s however small it is) and ask
  // an app for few requests a day (about 50, all its users together), so:
  // few, big requests.
  batchTiles: 12,
  // Overpass API servers; the first is the main one, the others are only
  // asked while it is waiting out a failure. Fair use: one request at a time.
  overpass: [
    'https://overpass-api.de/api/interpreter',
    'https://overpass.private.coffee/api/interpreter',
  ],
  // A fallback server that fails (an error page, no answer) is left alone
  // this long (ms), so a broken one does not hold up the main server.
  serverDownMs: 15 * 60000,
  timeoutMs: 60000,
  minIntervalMs: 1500,
  // Waits after the main server failed (ms), the last value repeats. Only
  // its own failures count. The prefetch alone waits longer after a failure.
  retryMs: [5000, 15000, 30000, 60000],
  prefetchRetryMs: [30000, 60000, 120000],
  // Downloaded tiles are kept on the phone. Younger than freshDays they are
  // used as they are; older ones are still shown at once, and downloaded
  // again along with a request that goes anyway, or when the server has
  // nothing else to do. At most cacheMaxTiles (about 100 kB each); the
  // oldest go first.
  freshDays: 60,
  cacheMaxTiles: 1500,
  // Bump when the stored tile format changes; old cached tiles are refetched.
  dataVersion: 1,
  // Lane width used for the route road before the real road has loaded.
  defaultLaneWidth: 3.25,
  // Speed bands: asphalt and curbs alternate every this many metres along
  // the road (an arcade trick: the bands rush towards you). They fade out
  // between these distances from the camera, where they would only flicker.
  bandLength: 3,
  bandFade: [22, 60],
  // Curb strip on each side of a car road (metres).
  curbWidth: 0.45,
};

// Chase camera behind the car. Distances in metres, field of view in degrees
// (vertical). `ahead` is the point on the road the camera looks at.
export const CAMERA = {
  // Close behind the car, like the arcade racers: with 'medium' the car is about a
  // fifth of the screen width on a phone in landscape.
  presets: {
    low: { height: 1.75, back: 3.4, ahead: 26, fov: 48 },
    medium: { height: 2.3, back: 4.0, ahead: 30, fov: 48 },
    high: { height: 7, back: 10, ahead: 44, fov: 50 },
    // Arcade proportions, measured on the original arcade racers: the
    // horizon two thirds down the screen (two thirds sky), the car about a
    // fifth of the screen HEIGHT with its tyres at the bottom edge, and a
    // band of road visible between its roof and the horizon. A 405 is
    // taller for its width than an arcade sports car, so matching the
    // height makes it about an eighth of the width on a phone.
    // (The car's on-screen size follows back and fov; with the car's size
    // fixed, the horizon height depends only on the camera height.)
    // carY: where the tyres touch the road (overrides carScreenY).
    // carMaxHeight: the most of the screen height the car may take; the
    // rendered 405, seen from above, is taller for its width than the
    // arcade cars, so here it is drawn a little smaller than its lane.
    arcade: { height: 2.0, back: 8, ahead: 60, fov: 44, carY: -0.96, carMaxHeight: 0.25 },
  },
  near: 0.8,
  far: 900,
  // Fog: everything fades into the horizon colour between these distances.
  fogStart: 160,
  fogEnd: 780,
  // How quickly the camera turns after the car (seconds to catch up).
  headingLag: 0.35,
  // The car sprite is drawn the size of a 405: 1.72 m wide.
  carWidthMetres: 1.72,
  // Where the car's tyres touch the road on screen: -1 = bottom edge, 0 =
  // middle. The view is shifted to put them there. A preset may set carY.
  carScreenY: -0.94,
};

// The floating turn arrow (Indstillinger > Rute: Pil). It hangs over the
// junction of the next manoeuvre, in the world, and shows the HUD icon.
export const ARROW = {
  size: 5.5,          // metres, height and width
  lift: 2.2,          // metres from the road to its lower edge
  showWithin: 350,    // metres before the manoeuvre it appears
};

// ---------------------------------------------------------------------------
// Rendering and performance
// ---------------------------------------------------------------------------
export const RENDER = {
  // The 3D scene is drawn at this many pixels tall and scaled up with hard
  // pixel edges. Lower = chunkier pixels and faster.
  sceneHeight: 270,
  // Steps used when the frame rate drops (spec: 1x -> 0.75x -> 0.5x).
  resolutionSteps: [1, 0.75, 0.5],
  // If the measured frame rate stays below this for `slowWindowMs`, step down.
  minFps: 28,
  slowWindowMs: 3000,
  // The car sprite height as a fraction of the screen height.
  carHeight: 0.24,
};

// How the car sprite moves (carmotion.js): rolling tyres, bumps, leaning
// out of corners. Distances in metres, sizes in sprite pixels.
export const CAR_MOTION = {
  // Sideways force (m/s^2) that gives the full lean: a city corner at
  // 25 km/h is about 3, a long motorway bend 1.
  lateralFull: 2.6,
  leanRate: 5,          // how quickly the lean follows (per second)
  yawSmoothing: 0.18,   // seconds of smoothing on the turn rate
  maxYawRate: 3,        // rad/s; anything faster is a jump, not a corner
  slidePixels: 4,       // how far the car swings out at full lean
  // How far the car turns at full lean, in steps of turnStepDeg (the
  // car sheet has a frame every 5 degrees near straight behind): a city
  // corner shows it 30 degrees from behind, a long motorway bend 5 or 10.
  turnSteps: 6,
  turnStepDeg: 5,
  bumpEvery: 2.6,       // metres per road cell that may hold a bump
  bumpSpeed: 30,        // m/s at which bumpMax is reached
  bumpMax: 0.45,        // share of cells with a bump at speed
  // Dust from the rear tyres when the car leans hard in a corner.
  dustLean: 0.8,        // lean (0..1) from which it kicks up dust
  dustSpeed: 4.5,       // m/s (about 16 km/h) from which it kicks up dust
  dustRate: 10,         // puff animation frames per second
  // How far past the halfway mark between two frames the lean must go
  // before the car turns to the next frame (or back), so the frames do
  // not flick, as a share of full lean (0.05 of full lean is 0.3 of a
  // 5 degree step). In lean, not in steps, so finer steps keep the margin.
  levelHysteresis: 0.05,
  // On a route the car leans into a corner this many seconds before it
  // gets there (world/pose.js cornerForce), so it drifts round it.
  cornerLead: 0.4,
};

// ---------------------------------------------------------------------------
// The phone's motion sensor (motionsensor.js), when the car's turning should
// follow the phone (Settings → Bilens sving → Telefonen) instead of the GPS.
// ---------------------------------------------------------------------------
// Corner sync (cornersync.js): the gyroscope's heading against the route's.
export const CORNER_SYNC = {
  minSpeed: 2,        // m/s
  minTurn: 20,        // degrees the car has turned past the road under it
  tolerance: 4,       // degrees: the route ahead has the car's heading
  searchAhead: 35,    // metres of route searched for that heading
  // Only tight corners (a turn at a junction): the route bends at a point
  // there, while a car takes a wide corner on a curve that starts well
  // before that point, and would be put too far on. Radius = speed / turn rate.
  maxRadius: 12,      // metres
  straightRate: 3,    // deg/s: the car drives straight below this...
  anchorAfter: 1,     // ...for this long (s), on a straight bit of route:
  straightSpan: 12,   // the route within this many metres...
  straightRoute: 6,   // ...turns less than this (degrees); then the car's
                      // heading is set to the route's (the gyro drifts),
  anchorMaxOff: 25,   // if it is within this many degrees of it,
  anchorGpsOff: 15,   // or the GPS heading is within this many
};

export const MOTION_SENSOR = {
  upSmoothing: 1.5, // seconds of smoothing on gravity, which says where up is
  staleMs: 1000,    // older readings are not used (the GPS takes over)
  silentMs: 2500,   // no reading this long after starting: the phone has none
  // The rotation rate's axis order (motionsensor.js AXIS_ORDERS) until the
  // phone's own is learnt: Chrome on Android's.
  axes: 'xyz',
  // Learnt only above this speed (m/s), from rotations of this size (deg/s:
  // not road noise, not the phone being handled), once the two orders have
  // this much between them (deg²/s, about one corner) and one has this many
  // times the other's.
  learnSpeed: 3,
  learnMinRate: 3,
  learnMaxRate: 60,
  learnEvidence: 1000,
  learnRatio: 2,
};

// ---------------------------------------------------------------------------
// Default user settings (stored in localStorage under outrun.settings)
// ---------------------------------------------------------------------------
// ---------------------------------------------------------------------------
// Trip recorder (recorder.js, Settings → Optag ture).
// ---------------------------------------------------------------------------
export const RECORDER = {
  chunkMs: 10000,          // written to the phone this often
  keepChunks: 2160,        // 6 hours of chunks, the oldest go first
  exportMs: 3 * 3600000,   // "Gem optagelse" saves the newest 3 hours
  motionMs: 100,           // motion sensor averaged over this (10 Hz)
  stateMs: 250,            // the app's own state this often (4 Hz)
};

export const DEFAULT_SETTINGS = {
  theme: 'realtime', // 'realtime' | 'sunset' | 'midnight' | 'vaporwave'
  units: 'metric',   // 'metric' | 'imperial'
  fps: 30,           // 30 | 60
  showFps: false,
  demo: false,       // simulate GPS instead of using the real one
  camera: 'medium',  // 'low' | 'medium' | 'high' | 'arcade'
  routeStyle: 'line', // 'line' (stripe in your lane) | 'arrow' (arrow over the next turn) | 'both'
  curbs: 'arcade',   // 'arcade' (red and white bands) | 'plain' (grey curb stones)
  turnSource: 'gps', // what turns the car: 'gps' (the heading) | 'phone' (its motion sensor)
  record: false,     // the trip recorder (recorder.js)
};

// ---------------------------------------------------------------------------
// Colour themes. `sky` is top, middle, bottom. Pairs are [light, dark]
// alternating per segment band.
// ---------------------------------------------------------------------------
export const THEMES = {
  // Not a palette of its own: follows the real sun where you are, blending
  // DAY_THEME, sunset and midnight (js/sun.js). `sky` is only the swatch.
  realtime: {
    label: 'Realtid',
    realtime: true,
    sky: ['#3a7ad8', '#cc0066', '#000044'],
  },
  sunset: {
    label: 'Sunset',
    sky: ['#1a0033', '#cc0066', '#ff9933'],
    sun: '#ffcc66',
    sunStripe: '#cc0066',
    // Pixel clouds [lit top, shaded bottom] and distant hills [far, near].
    clouds: ['#ff9ab0', '#a03a78'],
    hills: ['#b2486a', '#7a2a5a'],
    road: ['#3a3a3a', '#333333'],
    stripe: ['#ffffff', '#666666'],
    rumble: ['#ff3333', '#ffffff'],
    grass: ['#009944', '#006633'],
    decoration: 'palm',
    accent: '#ffcc00',
    text: '#ffffff',
    panel: 'rgba(0, 0, 0, 0.62)',
    themeColor: '#1a0033',
    // The 3D world (js/world/gl.js). 'retro': painted city; 'neon': grid and glow.
    // curb/curbAlt alternate along the road edges and every other band of
    // asphalt is roadBand lighter (WORLD.bandLength): the arcade speed cue.
    // curbPlain: the curb with Indstillinger > Kantsten > Normal.
    world: {
      style: 'retro',
      fog: '#ff8a4a',
      ground: '#4f6e34', farmland: '#7f8a3e', grass: '#3d8a36', wood: '#2c6430',
      pavement: '#8c8492', water: '#2f5aa8', footway: '#9e98a2', cycleway: '#8e4a5e',
      curb: '#e4dee4', curbAlt: '#e0405a', curbPlain: '#b4aeb6', roadBand: 0.28,
      road: '#3a3842', marking: '#f4f0f0', route: '#ffcc00',
      goalLight: '#ffffff', goalDark: '#111111', grid: '#4f6e34',
      walls: ['#d9906a', '#c87a5a', '#e0b080', '#b86a6a'], roof: '#6a3448',
      window: '#2a2040', windowLit: '#ffd27a', litShare: 0.12,
      crowns: ['#2f7a3a', '#4c9c44'], trunk: '#5a3a2a', edges: ['#ffcc66', '#ffcc66'],
    },
  },
  midnight: {
    label: 'Midnight',
    sky: ['#000022', '#000044', '#000066'],
    sun: '#4466aa',
    sunStripe: '#000044',
    clouds: ['#1e2458', '#121640'],
    hills: ['#0a1238', '#060a26'],
    road: ['#1f1f30', '#1a1a2a'],
    stripe: ['#e0e0ff', '#444466'],
    rumble: ['#0044aa', '#ffffff'],
    grass: ['#002244', '#001133'],
    decoration: 'lamp',
    accent: '#00ffff',
    text: '#ffffff',
    panel: 'rgba(0, 0, 12, 0.66)',
    themeColor: '#000022',
    world: {
      style: 'retro',
      fog: '#000044',
      ground: '#08141f', farmland: '#0e1c22', grass: '#0c2626', wood: '#071c1c',
      pavement: '#252838', water: '#06143a', footway: '#2c3044', cycleway: '#2c2240',
      curb: '#4a4e68', curbAlt: '#2a56c8', curbPlain: '#3c4058', roadBand: 0.45,
      road: '#161622', marking: '#c8c8ff', route: '#00ffff',
      goalLight: '#e0e0ff', goalDark: '#000011', grid: '#08141f',
      walls: ['#28304c', '#222a44', '#30304a', '#263048'], roof: '#141a2c',
      window: '#0c1024', windowLit: '#ffe08a', litShare: 0.45,
      crowns: ['#0e3a3a', '#145050'], trunk: '#1a1a24', edges: ['#00ffff', '#00ffff'],
    },
  },
  vaporwave: {
    label: 'Vaporwave',
    sky: ['#ff00ff', '#00ffff', '#ffff00'],
    sun: '#ff0088',
    sunStripe: '#00ffff',
    clouds: ['#ffd0f8', '#ff66d8'],
    hills: ['#9a2ad0', '#5a0a8a'],
    road: ['#33003d', '#2a0033'],
    stripe: ['#ffccff', '#6633aa'],
    rumble: ['#ff00ff', '#00ffff'],
    grass: ['#330044', '#220033'],
    decoration: 'palm',
    accent: '#00ffcc',
    text: '#ffffff',
    panel: 'rgba(20, 0, 30, 0.66)',
    themeColor: '#2a0033',
    world: {
      style: 'neon',
      fog: '#5a0a6a',
      ground: '#12001c', farmland: '#1a0026', grass: '#1a0030', wood: '#140028',
      pavement: '#22002e', water: '#001a3a', footway: '#2a0038', cycleway: '#2a0038',
      curb: '#ff00ff', curbAlt: '#00ffff', curbPlain: '#ff00ff', roadBand: 0.5,
      road: '#1c0026', marking: '#00ffff', route: '#00ffcc',
      goalLight: '#ffffff', goalDark: '#ff00ff', grid: '#7a2a9a',
      walls: ['#1a0026', '#1a0030', '#200028', '#160022'], roof: '#24003a',
      window: '#1a0026', windowLit: '#ff66cc', litShare: 0.2,
      crowns: ['#ff4dc4', '#ff99e0'], trunk: '#6a2a8a', edges: ['#00ffff', '#ff00ff'],
    },
  },
};

// Daylight, used by the realtime theme when the sun is up (not in the list).
export const DAY_THEME = {
  label: 'Dag',
  // Saturated arcade blue, pale at the horizon.
  sky: ['#0a4fd6', '#2f8cf2', '#b4e0ff'],
  sun: '#fff4c4',
  sunStripe: '#2f8cf2',
  clouds: ['#ffffff', '#bcd8f4'],
  hills: ['#8cb4dc', '#6a9a8c'],
  road: ['#55545c', '#4e4d55'],
  stripe: ['#ffffff', '#8a8a8a'],
  rumble: ['#ff3333', '#ffffff'],
  grass: ['#3fa44a', '#33903e'],
  decoration: 'palm',
  accent: '#ffcc00',
  text: '#ffffff',
  panel: 'rgba(0, 0, 0, 0.55)',
  themeColor: '#0a4fd6',
  world: {
    style: 'retro',
    fog: '#b8dcf8',
    ground: '#5a8c3c', farmland: '#a4a24c', grass: '#4c9c44', wood: '#2e7032',
    pavement: '#a6a2aa', water: '#3a76c4', footway: '#c0bcc4', cycleway: '#b0606c',
    curb: '#eeecf0', curbAlt: '#d83c3c', curbPlain: '#d4d0d6', roadBand: 0.26,
    road: '#48464f', marking: '#ffffff', route: '#ffcc00',
    goalLight: '#ffffff', goalDark: '#111111', grid: '#5a8c3c',
    walls: ['#e6b08a', '#d69878', '#eecca4', '#c6887e'], roof: '#8a4a56',
    window: '#4a6490', windowLit: '#ffe6a0', litShare: 0,
    crowns: ['#38883c', '#5aac4a'], trunk: '#6a4630', edges: ['#ffffff', '#ffffff'],
  },
};

// localStorage keys (spec section 9.2).
export const STORAGE_KEYS = {
  settings: 'outrun.settings',
  history: 'outrun.history',
  activeRoute: 'outrun.activeRoute',
  lastState: 'outrun.lastState',
  geocodeCachePrefix: 'outrun.cache.photon.',
  // v2: leads learnt before 1.5.1 read the gyroscope in the wrong axis
  // order on Chrome, and are dropped.
  gpsLead: 'outrun.gpsLead.v2',
  gyroAxes: 'outrun.gyroAxes',
};

// Demo mode starts here when there is no route (Odense, Banegården).
export const DEMO = {
  start: { lat: 55.401149, lon: 10.386204 },
  cruiseSpeed: 13.9,  // m/s, 50 km/h
  turnSpeed: 5.5,     // m/s, 20 km/h near turns
  accel: 2.0,         // m/s^2
  noiseMetres: 2,     // random GPS jitter added to simulated fixes
};
