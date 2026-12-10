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
export const APP_VERSION = '1.0.0';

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
  watchOptions: { enableHighAccuracy: true, maximumAge: 1000, timeout: 10000 },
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
  offRouteTimeMs: 5000,
  // Never ask for a new route more often than this (ms).
  rerouteMinIntervalMs: 10000,
  // We say "Ankommet" when this close to the destination (metres).
  arrivalRadius: 40,
  // The turn icon starts blinking when the turn is closer than this (metres).
  blinkDistance: 50,
  // While GPS is lost, keep coasting at the last speed for this long (ms).
  coastMs: 10000,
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
  // Wobble: amplitude in sprite pixels and period in seconds.
  wobbleAmplitude: 2.5,
  wobblePeriod: 0.4,
};

// ---------------------------------------------------------------------------
// Default user settings (stored in localStorage under outrun.settings)
// ---------------------------------------------------------------------------
export const DEFAULT_SETTINGS = {
  theme: 'sunset',   // 'sunset' | 'midnight' | 'vaporwave'
  units: 'metric',   // 'metric' | 'imperial'
  fps: 30,           // 30 | 60
  showFps: false,
  demo: false,       // simulate GPS instead of using the real one
};

// ---------------------------------------------------------------------------
// Colour themes. `sky` is top, middle, bottom. Pairs are [light, dark]
// alternating per segment band.
// ---------------------------------------------------------------------------
export const THEMES = {
  sunset: {
    label: 'Sunset',
    sky: ['#1a0033', '#cc0066', '#ff9933'],
    sun: '#ffcc66',
    sunStripe: '#cc0066',
    road: ['#3a3a3a', '#333333'],
    stripe: ['#ffffff', '#666666'],
    rumble: ['#ff3333', '#ffffff'],
    grass: ['#009944', '#006633'],
    decoration: 'palm',
    accent: '#ffcc00',
    text: '#ffffff',
    panel: 'rgba(0, 0, 0, 0.62)',
    themeColor: '#1a0033',
  },
  midnight: {
    label: 'Midnight',
    sky: ['#000022', '#000044', '#000066'],
    sun: '#4466aa',
    sunStripe: '#000044',
    road: ['#1f1f30', '#1a1a2a'],
    stripe: ['#e0e0ff', '#444466'],
    rumble: ['#0044aa', '#ffffff'],
    grass: ['#002244', '#001133'],
    decoration: 'lamp',
    accent: '#00ffff',
    text: '#ffffff',
    panel: 'rgba(0, 0, 12, 0.66)',
    themeColor: '#000022',
  },
  vaporwave: {
    label: 'Vaporwave',
    sky: ['#ff00ff', '#00ffff', '#ffff00'],
    sun: '#ff0088',
    sunStripe: '#00ffff',
    road: ['#33003d', '#2a0033'],
    stripe: ['#ffccff', '#6633aa'],
    rumble: ['#ff00ff', '#00ffff'],
    grass: ['#330044', '#220033'],
    decoration: 'palm',
    accent: '#00ffcc',
    text: '#ffffff',
    panel: 'rgba(20, 0, 30, 0.66)',
    themeColor: '#2a0033',
  },
};

// localStorage keys (spec section 9.2).
export const STORAGE_KEYS = {
  settings: 'outrun.settings',
  history: 'outrun.history',
  activeRoute: 'outrun.activeRoute',
  lastState: 'outrun.lastState',
  geocodeCachePrefix: 'outrun.cache.photon.',
};

// Demo mode starts here when there is no route (Copenhagen, Rådhuspladsen).
export const DEMO = {
  start: { lat: 55.6756, lon: 12.5673 },
  cruiseSpeed: 13.9,  // m/s, 50 km/h
  turnSpeed: 5.5,     // m/s, 20 km/h near turns
  accel: 2.0,         // m/s^2
  noiseMetres: 2,     // random GPS jitter added to simulated fixes
};
