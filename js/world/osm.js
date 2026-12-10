/*
 * world/osm.js
 * ------------
 * Turns raw OpenStreetMap data into compact "tile data": the few facts the
 * 3D world needs, cut into the fixed tiles of tiles.js.
 *
 * Input is the standard OSM JSON element list, as returned by Overpass
 * (`out body; >; out skel qt;`) or the OSM API: nodes with lat/lon, ways with
 * node ids and tags, relations with members.
 *
 * Output per tile (plain arrays, so it can be stored in IndexedDB, sent to
 * the page and saved as JSON):
 *   roads      [{ id, k, cls, lanes, fw, bw, w, lw, y, pts, n, jr }]
 *              k kind: 'c' car, 'f' foot, 'b' bike, 'p' pedestrian street
 *              lanes total lanes, fw/bw lanes with/against the way direction
 *              (fw = bw = 0 for a narrow road with one shared lane)
 *              w carriageway width and lw lane width in metres, y layer
 *              pts [lat, lon, lat, lon, ...] in micro degrees
 *              n   OSM node id per point (matches OSRM's route nodes)
 *              jr  per point: 0, or the radius (m) of the junction there
 *   buildings  [{ id, h, mh, rings }]  height and min height in metres,
 *              rings[0] outline, the rest courtyards (micro degrees)
 *   areas      [{ k, rings }]  k: 'farm' | 'grass' | 'park' | 'wood' | 'pave'
 *              | 'water', clipped to the tile
 *   trees      [lat, lon, height in dm, ...]
 *
 * Where OSM has no lanes, width or height we use sensible Danish defaults
 * per road class or building type (see the tables below).
 */

import { WORLD } from '../config.js';
import { tileBoundsMicro, tileKey } from './tiles.js';

const M_PER_DEG = 111320;

// ---------------------------------------------------------------------------
// Roads
// ---------------------------------------------------------------------------

// Car roads: [lane width (m), default lanes two-way, default lanes one-way, rank]
const CAR_ROADS = {
  motorway: [3.75, 4, 2, 9],
  trunk: [3.5, 2, 2, 8],
  primary: [3.5, 2, 2, 7],
  secondary: [3.25, 2, 2, 6],
  tertiary: [3.25, 2, 1, 5],
  unclassified: [3.0, 2, 1, 4],
  residential: [3.0, 2, 1, 4],
  living_street: [3.0, 1, 1, 3],
  service: [3.0, 1, 1, 2],
  busway: [3.25, 2, 1, 3],
  motorway_link: [3.5, 2, 1, 8],
  trunk_link: [3.5, 2, 1, 7],
  primary_link: [3.25, 2, 1, 6],
  secondary_link: [3.25, 2, 1, 5],
  tertiary_link: [3.0, 2, 1, 4],
};

// Other ways drawn on the ground: [kind, width (m)]
const OTHER_WAYS = {
  pedestrian: ['p', 5.0],
  footway: ['f', 1.8],
  path: ['f', 1.5],
  cycleway: ['b', 2.0],
};

export const HIGHWAY_TYPES = [...Object.keys(CAR_ROADS), ...Object.keys(OTHER_WAYS)];

function parseNumber(value) {
  if (value == null) return NaN;
  const m = /^\s*(-?\d+(?:[.,]\d+)?)\s*(m)?\s*(?:;.*)?$/.exec(String(value));
  return m ? Number(m[1].replace(',', '.')) : NaN;
}

function parseInteger(value) {
  const n = parseInt(value, 10);
  return Number.isFinite(n) ? n : NaN;
}

/** 1 = one way along the way, -1 = against it, 0 = both ways. */
export function onewayOf(tags) {
  const o = tags.oneway;
  if (o === 'yes' || o === 'true' || o === '1') return 1;
  if (o === '-1' || o === 'reverse') return -1;
  if (o === 'no' || o === 'false' || o === '0') return 0;
  if (tags.junction === 'roundabout' || tags.junction === 'circular') return 1;
  if (tags.highway === 'motorway' || tags.highway === 'motorway_link') return 1;
  return 0;
}

/**
 * Lanes and widths of a car road from its tags, with defaults.
 * Returns { lanes, fw, bw, w, lw, rank, oneway } or null if not a car road.
 */
export function roadProfile(tags) {
  const def = CAR_ROADS[tags.highway];
  if (!def) return null;
  const [laneW, twoWayLanes, oneWayLanes, rank] = def;
  const oneway = onewayOf(tags);
  let lanes = parseInteger(tags.lanes);
  if (!(lanes >= 1 && lanes <= 12)) lanes = oneway ? oneWayLanes : twoWayLanes;

  let fw;
  let bw;
  if (oneway) {
    fw = lanes;
    bw = 0;
  } else if (lanes === 1) {
    fw = 0; // one shared lane: no centre line, drive in the middle
    bw = 0;
  } else {
    const f = parseInteger(tags['lanes:forward']);
    const b = parseInteger(tags['lanes:backward']);
    fw = f >= 1 ? f : Math.ceil(lanes / 2);
    bw = b >= 1 ? b : Math.max(1, lanes - fw);
    lanes = fw + bw;
  }

  let w = parseNumber(tags.width);
  let lw;
  if (w >= 2 && w <= 60) {
    lw = Math.min(4.5, Math.max(2.3, w / lanes));
  } else {
    lw = laneW;
    w = lanes * laneW;
    if (lanes === 1 && !oneway) w = Math.max(w, 3.5); // room to meet someone
  }
  return { lanes, fw, bw, w: round1(w), lw: round1(lw), rank, oneway };
}

function isTunnel(tags) {
  const t = tags.tunnel;
  return t && t !== 'no' && t !== 'building_passage';
}

// ---------------------------------------------------------------------------
// Buildings
// ---------------------------------------------------------------------------

const SKIP_BUILDINGS = new Set(['no', 'roof', 'carport', 'canopy', 'ruins', 'construction', 'demolished']);

// Default heights in metres by building type.
const BUILDING_HEIGHTS = {
  house: 7, detached: 7, semidetached_house: 7, terrace: 8, bungalow: 5, cabin: 4, farm: 7,
  apartments: 15, dormitory: 14, hotel: 18,
  garage: 3, garages: 3, shed: 3, hut: 3, kiosk: 3, toilets: 3, service: 3, transformer_tower: 6,
  industrial: 8, warehouse: 9, hangar: 10, barn: 8, farm_auxiliary: 6, greenhouse: 4,
  commercial: 14, retail: 9, office: 16, supermarket: 7,
  church: 18, cathedral: 30, chapel: 9,
  school: 11, university: 15, college: 12, kindergarten: 5, hospital: 18,
  public: 14, civic: 14, government: 16, train_station: 12, transportation: 9,
  parking: 10, sports_hall: 10, stadium: 15,
};

/** Height and min height (m) of a building. `area` is the footprint (m2). */
export function buildingHeight(tags, area, id) {
  let mh = parseNumber(tags.min_height);
  if (!(mh >= 0)) {
    const minLevel = parseNumber(tags['building:min_level']);
    mh = minLevel > 0 ? minLevel * 3 : 0;
  }
  let h = parseNumber(tags.height);
  if (!(h > 0 && h < 400)) {
    const levels = parseNumber(tags['building:levels']);
    if (levels > 0 && levels < 120) {
      const roofLevels = parseNumber(tags['roof:levels']);
      h = levels * 3 + (roofLevels > 0 ? roofLevels * 1.8 : 0) + 0.6;
    } else {
      let base = BUILDING_HEIGHTS[tags.building];
      if (!base) {
        // Unknown type ("yes"): guess from the footprint.
        if (area < 30) base = 3;
        else if (area < 130) base = 6.5;
        else if (area < 450) base = 10;
        else if (area < 1500) base = 14;
        else base = 16;
      }
      // A little variety so a street of defaults is not one flat block.
      h = base * (0.88 + 0.24 * hash1(id));
    }
  }
  if (mh >= h) mh = 0;
  return { h: round1(h), mh: round1(mh) };
}

// ---------------------------------------------------------------------------
// Areas
// ---------------------------------------------------------------------------

/** What kind of ground an area is, or null. */
export function areaKind(t) {
  if (t.natural === 'water' || t.landuse === 'reservoir' || t.landuse === 'basin' || t.waterway === 'riverbank') {
    return 'water';
  }
  if (t.natural === 'wood' || t.landuse === 'forest') return 'wood';
  if (
    t.leisure === 'park' || t.leisure === 'garden' || t.leisure === 'playground' ||
    t.landuse === 'village_green' || t.landuse === 'recreation_ground' || t.landuse === 'cemetery'
  ) {
    return 'park';
  }
  if (
    t.landuse === 'grass' || t.landuse === 'meadow' || t.leisure === 'pitch' ||
    t.natural === 'grassland' || t.natural === 'scrub'
  ) {
    return 'grass';
  }
  if (t.landuse === 'farmland' || t.landuse === 'orchard' || t.landuse === 'allotments') return 'farm';
  if (
    (t.highway === 'pedestrian' && t.area === 'yes') ||
    t.place === 'square' ||
    (t.amenity === 'parking' && !t.building && t.parking !== 'multi-storey' && t.parking !== 'underground')
  ) {
    return 'pave';
  }
  return null;
}

// Painting order of the areas (low first).
export const AREA_ORDER = { farm: 0, grass: 1, park: 1, wood: 2, pave: 3, water: 4 };

// ---------------------------------------------------------------------------
// Overpass query
// ---------------------------------------------------------------------------

/**
 * One Overpass query for several tiles. `boundsList` is [{south, west,
 * north, east}] in degrees. Asks only for what the world draws.
 */
export function buildOverpassQuery(boundsList) {
  const hw = `^(${HIGHWAY_TYPES.join('|')})$`;
  const body = boundsList
    .map((b) => {
      const bb = `(${b.south.toFixed(5)},${b.west.toFixed(5)},${b.north.toFixed(5)},${b.east.toFixed(5)})`;
      return [
        `way["highway"~"${hw}"]${bb};`,
        `way["highway"="pedestrian"]["area"="yes"]${bb};`,
        `way["building"]${bb};`,
        `relation["building"]["type"="multipolygon"]${bb};`,
        `node["natural"="tree"]${bb};`,
        `way["natural"~"^(tree_row|water|wood|grassland|scrub)$"]${bb};`,
        `way["landuse"~"^(forest|grass|meadow|village_green|recreation_ground|cemetery|farmland|orchard|allotments|reservoir|basin)$"]${bb};`,
        `way["leisure"~"^(park|garden|pitch|playground)$"]${bb};`,
        `way["waterway"="riverbank"]${bb};`,
        `way["place"="square"]${bb};`,
        `way["amenity"="parking"]${bb};`,
        `relation["type"="multipolygon"]["natural"~"^(water|wood)$"]${bb};`,
        `relation["type"="multipolygon"]["landuse"~"^(forest|reservoir|basin|grass|meadow)$"]${bb};`,
        `relation["type"="multipolygon"]["leisure"="park"]${bb};`,
      ].join('');
    })
    .join('');
  return `[out:json][timeout:30];(${body});out body;>;out skel qt;`;
}

// ---------------------------------------------------------------------------
// Parsing
// ---------------------------------------------------------------------------

/**
 * Parses OSM elements into tile data for the given tiles.
 * @param elements  OSM JSON elements
 * @param tiles     [{ key?, ty, tx }]
 * @returns Map key -> tile data
 */
export function parseOsm(elements, tiles) {
  // --- index ---
  const nodes = new Map(); // id -> [latµ, lonµ]
  const treeNodes = [];
  const ways = new Map();
  const relations = [];
  for (const e of elements) {
    if (e.type === 'node') {
      if (!Number.isFinite(e.lat) || !Number.isFinite(e.lon)) continue;
      const c = [Math.round(e.lat * 1e6), Math.round(e.lon * 1e6)];
      nodes.set(e.id, c);
      if (e.tags && e.tags.natural === 'tree') treeNodes.push({ c, tags: e.tags });
    } else if (e.type === 'way') {
      if (Array.isArray(e.nodes)) ways.set(e.id, { id: e.id, nodes: e.nodes, tags: e.tags || {} });
    } else if (e.type === 'relation') {
      if (Array.isArray(e.members)) relations.push(e);
    }
  }

  // --- the output tiles ---
  const out = new Map();
  const boxes = [];
  for (const t of tiles) {
    const key = t.key || tileKey(t.ty, t.tx);
    const data = { key, v: WORLD.dataVersion, roads: [], buildings: [], areas: [], trees: [] };
    out.set(key, data);
    boxes.push({ key, data, b: tileBoundsMicro(t.ty, t.tx) });
  }
  const boxAt = (lat, lon) => {
    for (const x of boxes) {
      if (lat >= x.b.south && lat < x.b.north && lon >= x.b.west && lon < x.b.east) return x;
    }
    return null;
  };

  // --- roads ---
  const roads = [];
  for (const w of ways.values()) {
    const t = w.tags;
    if (!t.highway || t.area === 'yes' || isTunnel(t)) continue;
    let kind;
    let profile = null;
    let width;
    if (CAR_ROADS[t.highway]) {
      kind = 'c';
      profile = roadProfile(t);
      width = profile.w;
    } else if (OTHER_WAYS[t.highway]) {
      kind = OTHER_WAYS[t.highway][0];
      width = OTHER_WAYS[t.highway][1];
      if (t.highway === 'footway' && t.footway === 'sidewalk') width = 2.0;
      const tw = parseNumber(t.width);
      if (tw >= 1 && tw <= 30) width = tw;
    } else {
      continue;
    }
    let ids = w.nodes;
    if (profile && profile.oneway === -1) {
      ids = ids.slice().reverse(); // store every one-way road in its driving direction
    }
    const coords = ids.map((id) => nodes.get(id));
    if (coords.some((c) => !c) || coords.length < 2) continue;
    const layer = parseInteger(t.layer);
    roads.push({
      id: w.id,
      kind,
      cls: t.highway,
      profile,
      width,
      layer: (Number.isFinite(layer) ? layer : 0) + (t.bridge && t.bridge !== 'no' && !(layer > 0) ? 1 : 0),
      ids,
      coords,
    });
  }

  // Junctions: nodes shared by two or more car roads. The lane markings stop
  // short of them so they do not cross the other road.
  const nodeUse = new Map();
  const nodeHalfWidth = new Map();
  for (const r of roads) {
    if (r.kind !== 'c') continue;
    r.ids.forEach((id, i) => {
      // A closed way (roundabout) visits its first node twice; count it once.
      if (i === r.ids.length - 1 && id === r.ids[0]) return;
      nodeUse.set(id, (nodeUse.get(id) || 0) + 1);
      nodeHalfWidth.set(id, Math.max(nodeHalfWidth.get(id) || 0, r.width / 2));
    });
  }

  for (const r of roads) {
    const jr = r.ids.map((id) => (r.kind === 'c' && nodeUse.get(id) > 1 ? round1(nodeHalfWidth.get(id) + 1.5) : 0));
    // Split the way into runs of segments whose midpoint lies in one tile.
    let run = null;
    for (let i = 0; i < r.coords.length - 1; i++) {
      const a = r.coords[i];
      const b = r.coords[i + 1];
      const box = boxAt((a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
      if (!run || run.box !== box) {
        if (run && run.box) pushRoad(run, r);
        run = { box, from: i, to: i + 1, jr };
      } else {
        run.to = i + 1;
      }
    }
    if (run && run.box) pushRoad(run, r);
  }

  // --- buildings ---
  const relationOuterWays = new Set();
  for (const rel of relations) {
    if (rel.tags && rel.tags.building) {
      for (const m of rel.members) if (m.type === 'way' && m.role !== 'inner') relationOuterWays.add(m.ref);
    }
  }
  const addBuilding = (id, tags, rings) => {
    if (!rings.length) return;
    const outer = rings[0];
    const centre = ringCentre(outer);
    const box = boxAt(centre[0], centre[1]);
    if (!box) return;
    const { h, mh } = buildingHeight(tags, ringArea(outer), id);
    box.data.buildings.push({ id, h, mh, rings: rings.map(flatten) });
  };
  for (const w of ways.values()) {
    const t = w.tags;
    if (!t.building || SKIP_BUILDINGS.has(t.building) || relationOuterWays.has(w.id)) continue;
    const ring = closedRing(w.nodes, nodes);
    if (ring) addBuilding(w.id, t, [ring]);
  }

  // --- areas (ways and multipolygon relations) ---
  const areaShapes = []; // { kind, polygons: [[outer, ...holes]] }
  for (const w of ways.values()) {
    const kind = areaKind(w.tags);
    if (!kind) continue;
    const ring = closedRing(w.nodes, nodes);
    if (ring) areaShapes.push({ kind, polygons: [[ring]] });
  }
  for (const rel of relations) {
    const t = rel.tags || {};
    if (t.type !== 'multipolygon') continue;
    const polygons = multipolygon(rel, ways, nodes);
    if (!polygons.length) continue;
    if (t.building && !SKIP_BUILDINGS.has(t.building)) {
      polygons.forEach((p, i) => addBuilding(rel.id * 10 + i, t, p));
      continue;
    }
    const kind = areaKind(t);
    if (kind) areaShapes.push({ kind, polygons });
  }
  for (const shape of areaShapes) {
    for (const polygon of shape.polygons) {
      const bb = ringBounds(polygon[0]);
      for (const x of boxes) {
        if (bb.maxLat < x.b.south || bb.minLat > x.b.north || bb.maxLon < x.b.west || bb.minLon > x.b.east) continue;
        const rings = [];
        for (let i = 0; i < polygon.length; i++) {
          const clipped = clipRing(polygon[i], x.b);
          if (clipped.length >= 3) rings.push(clipped);
          else if (i === 0) break; // outline fully outside: nothing to draw
        }
        if (rings.length) x.data.areas.push({ k: shape.kind, rings: rings.map(flatten) });
      }
    }
  }

  // --- trees ---
  for (const tn of treeNodes) {
    const box = boxAt(tn.c[0], tn.c[1]);
    if (!box) continue;
    let h = parseNumber(tn.tags.height);
    if (!(h >= 2 && h <= 50)) h = 8 + 4 * hash2(tn.c[0], tn.c[1]);
    box.data.trees.push(tn.c[0], tn.c[1], Math.round(h * 10));
  }
  for (const w of ways.values()) {
    if (w.tags.natural !== 'tree_row') continue;
    const coords = w.nodes.map((id) => nodes.get(id));
    if (coords.some((c) => !c)) continue;
    for (const c of samplePolyline(coords, 9)) {
      const box = boxAt(c[0], c[1]);
      if (box) box.data.trees.push(c[0], c[1], Math.round((8 + 3 * hash2(c[0], c[1])) * 10));
    }
  }
  // Woods get dense trees, parks a few, unless the park's trees are mapped.
  for (const x of boxes) {
    let woodBudget = 1400;
    let parkBudget = 400;
    for (const a of x.data.areas) {
      if (a.k !== 'wood' && a.k !== 'park') continue;
      const rings = a.rings.map(unflatten);
      if (a.k === 'park' && hasTreeInside(x.data.trees, rings)) continue;
      const spacing = a.k === 'wood' ? 11 : 28;
      const budget = a.k === 'wood' ? woodBudget : parkBudget;
      const placed = scatterTrees(rings, spacing, budget, x.data.trees);
      if (a.k === 'wood') woodBudget -= placed;
      else parkBudget -= placed;
    }
  }

  // Draw order inside a tile: areas by kind, roads by layer then importance.
  for (const x of boxes) {
    x.data.areas.sort((a, b) => AREA_ORDER[a.k] - AREA_ORDER[b.k]);
    x.data.roads.sort((a, b) => a.y - b.y || rankOf(a) - rankOf(b));
  }
  return out;
}

function rankOf(r) {
  if (r.k !== 'c') return 0;
  return CAR_ROADS[r.cls] ? CAR_ROADS[r.cls][3] : 1;
}

function pushRoad(run, r) {
  const pts = [];
  const n = [];
  const jr = [];
  for (let i = run.from; i <= run.to; i++) {
    pts.push(r.coords[i][0], r.coords[i][1]);
    n.push(r.ids[i]);
    jr.push(run.jr[i]);
  }
  const road = { id: r.id, k: r.kind, cls: r.cls, w: round1(r.width), y: r.layer, pts, n, jr };
  if (r.profile) {
    road.lanes = r.profile.lanes;
    road.fw = r.profile.fw;
    road.bw = r.profile.bw;
    road.lw = r.profile.lw;
    road.o = r.profile.oneway ? 1 : 0;
  }
  run.box.data.roads.push(road);
}

// ---------------------------------------------------------------------------
// Geometry helpers (micro degrees)
// ---------------------------------------------------------------------------

function closedRing(ids, nodes) {
  if (ids.length < 4 || ids[0] !== ids[ids.length - 1]) return null;
  const ring = [];
  for (let i = 0; i < ids.length - 1; i++) {
    const c = nodes.get(ids[i]);
    if (!c) return null;
    ring.push(c);
  }
  return ring.length >= 3 ? ring : null;
}

/** Builds [[outer, ...holes]] polygons from a multipolygon relation. */
export function multipolygon(rel, ways, nodes) {
  const outerLists = [];
  const innerLists = [];
  for (const m of rel.members) {
    if (m.type !== 'way') continue;
    const w = ways.get(m.ref);
    if (!w) continue;
    (m.role === 'inner' ? innerLists : outerLists).push(w.nodes);
  }
  const toCoords = (ids) => {
    const ring = [];
    for (let i = 0; i < ids.length - 1; i++) {
      const c = nodes.get(ids[i]);
      if (!c) return null;
      ring.push(c);
    }
    return ring.length >= 3 ? ring : null;
  };
  const outers = joinRings(outerLists).map(toCoords).filter(Boolean);
  const inners = joinRings(innerLists).map(toCoords).filter(Boolean);
  const polygons = outers.map((o) => [o]);
  for (const inner of inners) {
    const p = polygons.find((poly) => pointInRing(inner[0], poly[0]));
    if (p) p.push(inner);
  }
  return polygons;
}

/** Joins way node lists end to end into closed rings. Open leftovers are dropped. */
export function joinRings(lists) {
  const open = lists.filter((l) => l.length >= 2).map((l) => l.slice());
  const rings = [];
  while (open.length) {
    let cur = open.pop();
    let guard = 0;
    while (cur[0] !== cur[cur.length - 1] && guard++ < 10000) {
      const last = cur[cur.length - 1];
      const i = open.findIndex((l) => l[0] === last || l[l.length - 1] === last);
      if (i < 0) break;
      const next = open.splice(i, 1)[0];
      if (next[0] !== last) next.reverse();
      cur = cur.concat(next.slice(1));
    }
    if (cur.length >= 4 && cur[0] === cur[cur.length - 1]) rings.push(cur);
  }
  return rings;
}

export function pointInRing(p, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i];
    const b = ring[j];
    if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) {
      inside = !inside;
    }
  }
  return inside;
}

function ringBounds(ring) {
  let minLat = Infinity;
  let minLon = Infinity;
  let maxLat = -Infinity;
  let maxLon = -Infinity;
  for (const [lat, lon] of ring) {
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
    if (lon < minLon) minLon = lon;
    if (lon > maxLon) maxLon = lon;
  }
  return { minLat, minLon, maxLat, maxLon };
}

function ringCentre(ring) {
  let lat = 0;
  let lon = 0;
  for (const c of ring) {
    lat += c[0];
    lon += c[1];
  }
  return [lat / ring.length, lon / ring.length];
}

/** Footprint area in square metres. */
function ringArea(ring) {
  const kx = (M_PER_DEG / 1e6) * Math.cos((ring[0][0] / 1e6) * (Math.PI / 180));
  const ky = M_PER_DEG / 1e6;
  let a = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    a += ring[j][1] * kx * (ring[i][0] * ky) - ring[i][1] * kx * (ring[j][0] * ky);
  }
  return Math.abs(a / 2);
}

/**
 * Sutherland-Hodgman clipping of a ring against a tile box (micro degrees).
 * Concave shapes may get zero-width bridges along the edge, which is harmless
 * when the result is only filled.
 */
export function clipRing(ring, b) {
  const edges = [
    [(p) => p[0] >= b.south, (p, q) => crossLat(p, q, b.south)],
    [(p) => p[0] <= b.north, (p, q) => crossLat(p, q, b.north)],
    [(p) => p[1] >= b.west, (p, q) => crossLon(p, q, b.west)],
    [(p) => p[1] <= b.east, (p, q) => crossLon(p, q, b.east)],
  ];
  let poly = ring;
  for (const [inside, cross] of edges) {
    if (!poly.length) break;
    const next = [];
    for (let i = 0; i < poly.length; i++) {
      const cur = poly[i];
      const prev = poly[(i + poly.length - 1) % poly.length];
      const curIn = inside(cur);
      const prevIn = inside(prev);
      if (curIn) {
        if (!prevIn) next.push(cross(prev, cur));
        next.push(cur);
      } else if (prevIn) {
        next.push(cross(prev, cur));
      }
    }
    poly = next;
  }
  return poly;
}

function crossLat(p, q, lat) {
  const t = (lat - p[0]) / (q[0] - p[0]);
  return [lat, Math.round(p[1] + (q[1] - p[1]) * t)];
}

function crossLon(p, q, lon) {
  const t = (lon - p[1]) / (q[1] - p[1]);
  return [Math.round(p[0] + (q[0] - p[0]) * t), lon];
}

function flatten(ring) {
  const out = new Array(ring.length * 2);
  for (let i = 0; i < ring.length; i++) {
    out[i * 2] = ring[i][0];
    out[i * 2 + 1] = ring[i][1];
  }
  return out;
}

function unflatten(flat) {
  const out = [];
  for (let i = 0; i < flat.length; i += 2) out.push([flat[i], flat[i + 1]]);
  return out;
}

/** Points every `spacing` metres along a polyline. */
function samplePolyline(coords, spacing) {
  const out = [];
  const kx = (M_PER_DEG / 1e6) * Math.cos((coords[0][0] / 1e6) * (Math.PI / 180));
  const ky = M_PER_DEG / 1e6;
  let carry = 0;
  for (let i = 0; i < coords.length - 1; i++) {
    const a = coords[i];
    const b = coords[i + 1];
    const len = Math.hypot((b[0] - a[0]) * ky, (b[1] - a[1]) * kx);
    let s = carry;
    while (s <= len) {
      const t = len > 0 ? s / len : 0;
      out.push([Math.round(a[0] + (b[0] - a[0]) * t), Math.round(a[1] + (b[1] - a[1]) * t)]);
      s += spacing;
    }
    carry = s - len;
  }
  return out;
}

function inPolygon(p, rings) {
  if (!pointInRing(p, rings[0])) return false;
  for (let i = 1; i < rings.length; i++) if (pointInRing(p, rings[i])) return false;
  return true;
}

function hasTreeInside(trees, rings) {
  for (let i = 0; i < trees.length; i += 3) {
    if (inPolygon([trees[i], trees[i + 1]], rings)) return true;
  }
  return false;
}

/** Scatters trees on a jittered grid inside a polygon. Returns the count. */
function scatterTrees(rings, spacing, budget, trees) {
  if (budget <= 0) return 0;
  const bb = ringBounds(rings[0]);
  const ky = M_PER_DEG / 1e6;
  const kx = ky * Math.cos((bb.minLat / 1e6) * (Math.PI / 180));
  const stepLat = spacing / ky;
  const stepLon = spacing / kx;
  let placed = 0;
  for (let lat = Math.ceil(bb.minLat / stepLat) * stepLat; lat < bb.maxLat; lat += stepLat) {
    for (let lon = Math.ceil(bb.minLon / stepLon) * stepLon; lon < bb.maxLon; lon += stepLon) {
      const gi = Math.round(lat / stepLat);
      const gj = Math.round(lon / stepLon);
      const p = [
        Math.round(lat + (hash2(gi, gj) - 0.5) * stepLat * 0.8),
        Math.round(lon + (hash2(gj, gi) - 0.5) * stepLon * 0.8),
      ];
      if (!inPolygon(p, rings)) continue;
      trees.push(p[0], p[1], Math.round((7 + 6 * hash2(gi + 7, gj)) * 10));
      if (++placed >= budget) return placed;
    }
  }
  return placed;
}

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

function round1(x) {
  return Math.round(x * 10) / 10;
}

/** Deterministic pseudo random number in [0, 1) from integers. */
export function hash2(a, b) {
  let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function hash1(id) {
  return hash2(id % 2147483647, Math.floor(id / 2147483647));
}
