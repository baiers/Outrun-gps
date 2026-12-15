// Unit tests for the 3D world: tiles, OSM parsing, meshes, route matching
// and the car pose. Run with: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NAV, WORLD } from '../js/config.js';
import { normalizeOsrm, prepareRoute } from '../js/routing.js';
import {
  tileKey, parseKey, tileOf, tileBounds, tileBoundsMicro, tilesAround, tilesAlongRoute, tileBoxes,
} from '../js/world/tiles.js';
import {
  roadProfile, onewayOf, buildingHeight, areaKind, parseOsm, joinRings, clipRing, buildOverpassQuery,
} from '../js/world/osm.js';
import { makeProjection, polylineNormals, FloatList, building, buildTileMesh, MAT } from '../js/world/mesh.js';
import { RoutePath, laneOffset, pairKey, buildRouteMesh } from '../js/world/route.js';
import { CarPose, RoadIndex, chaseCamera, cornerForce, forwardOf, rightOf } from '../js/world/pose.js';
import { readJson } from './helpers.mjs';

const near = (a, b, eps, msg) => assert.ok(Math.abs(a - b) <= eps, `${msg}: ${a} vs ${b}`);

// ---------------------------------------------------------------------------
// tiles
// ---------------------------------------------------------------------------

test('tile keys round-trip and tiles contain their points', () => {
  const t = tileOf(55.6761, 12.5683);
  assert.deepEqual(parseKey(tileKey(t.ty, t.tx)), t);
  const b = tileBounds(t.ty, t.tx);
  assert.ok(b.south <= 55.6761 && 55.6761 < b.north);
  assert.ok(b.west <= 12.5683 && 12.5683 < b.east);
  near(b.north - b.south, WORLD.tileLat, 1e-9, 'tile height');
  near(b.east - b.west, WORLD.tileLon, 1e-9, 'tile width');
  // Negative coordinates (west of Greenwich) too.
  const w = tileOf(-33.9, -70.6);
  const wb = tileBounds(w.ty, w.tx);
  assert.ok(wb.south <= -33.9 && -33.9 < wb.north && wb.west <= -70.6 && -70.6 < wb.east);
});

test('tilesAround covers a circle and nothing far away', () => {
  const list = tilesAround(55.6761, 12.5683, 650);
  const centre = tileOf(55.6761, 12.5683);
  assert.ok(list.some((t) => t.ty === centre.ty && t.tx === centre.tx), 'own tile');
  assert.ok(list.length >= 4 && list.length <= 20, `count ${list.length}`);
  for (const t of list) {
    assert.ok(Math.abs(t.ty - centre.ty) <= 2 && Math.abs(t.tx - centre.tx) <= 2, 'close by');
  }
});

test('tilesAlongRoute follows the demo route in order', () => {
  const route = prepareRoute(readJson('assets/demo-route.json'));
  const list = tilesAlongRoute(route, 0, route.length, 200);
  assert.ok(list.length > 3);
  for (let i = 1; i < list.length; i++) assert.ok(list[i].along >= list[i - 1].along, 'sorted by along');
  const keys = new Set(list.map((t) => tileKey(t.ty, t.tx)));
  for (let a = 0; a < route.length; a += 100) {
    const p = route.pointAt(a);
    const t = tileOf(p.lat, p.lon);
    assert.ok(keys.has(tileKey(t.ty, t.tx)), `route point at ${a} m covered`);
  }
  // Only the stretch asked for.
  const ahead = tilesAlongRoute(route, 0, 300, 50);
  assert.ok(ahead.length < list.length);
});

// ---------------------------------------------------------------------------
// OSM tags
// ---------------------------------------------------------------------------

test('tileBoxes: tiles side by side in a row become one box, nothing more is asked for', () => {
  // A row of three, one apart in the same row, one in the next row, a duplicate.
  const keys = ['11079:1297', '11079:1298', '11079:1296', '11079:1300', '11080:1297', '11079:1297'];
  const boxes = tileBoxes(keys);
  assert.equal(boxes.length, 3);
  const area = (b) => (b.north - b.south) * (b.east - b.west);
  const tile = area(tileBounds(11079, 1297));
  near(boxes.reduce((sum, b) => sum + area(b), 0), 5 * tile, 1e-12, 'the boxes cover exactly the five tiles');
  const run = boxes.find((b) => b.east - b.west > WORLD.tileLon * 2);
  assert.deepEqual(run, { ...tileBounds(11079, 1296), east: tileBounds(11079, 1298).east });
  // Every tile's centre is in a box.
  for (const k of keys) {
    const { ty, tx } = parseKey(k);
    const c = { lat: (ty + 0.5) * WORLD.tileLat, lon: (tx + 0.5) * WORLD.tileLon };
    assert.ok(boxes.some((b) => c.lat > b.south && c.lat < b.north && c.lon > b.west && c.lon < b.east), k);
  }
  assert.deepEqual(tileBoxes([]), []);
});

test('roadProfile: lanes, one way, width and defaults', () => {
  const res = roadProfile({ highway: 'residential' });
  assert.equal(res.lanes, 2);
  assert.equal(res.fw, 1);
  assert.equal(res.bw, 1);
  assert.equal(res.oneway, 0);
  assert.ok(res.w >= 5 && res.w <= 7.5, `residential width ${res.w}`);

  const primary = roadProfile({ highway: 'primary', lanes: '4', width: '14 m' });
  assert.equal(primary.lanes, 4);
  assert.equal(primary.fw, 2);
  assert.equal(primary.w, 14);
  assert.equal(primary.lw, 3.5);

  const asym = roadProfile({ highway: 'secondary', lanes: '3', 'lanes:forward': '2', 'lanes:backward': '1' });
  assert.deepEqual([asym.fw, asym.bw, asym.lanes], [2, 1, 3]);

  const oneway = roadProfile({ highway: 'tertiary', oneway: 'yes', lanes: '2' });
  assert.deepEqual([oneway.oneway, oneway.fw, oneway.bw], [1, 2, 0]);

  const single = roadProfile({ highway: 'service', lanes: '1' });
  assert.deepEqual([single.fw, single.bw], [0, 0]);
  assert.ok(single.w >= 3.5, 'room to meet someone');

  assert.equal(roadProfile({ highway: 'motorway' }).oneway, 1, 'motorways are one way');
  assert.equal(roadProfile({ highway: 'primary', width: '7,5' }).w, 7.5, 'decimal comma');
  assert.equal(roadProfile({ highway: 'primary', lanes: 'lots' }).lanes, 2, 'bad lanes -> default');
  assert.equal(roadProfile({ highway: 'footway' }), null);
  assert.equal(onewayOf({ oneway: '-1' }), -1);
  assert.equal(onewayOf({ junction: 'roundabout' }), 1);
});

test('buildingHeight: height, levels and defaults', () => {
  assert.equal(buildingHeight({ building: 'yes', height: '23.5' }, 200, 1).h, 23.5);
  assert.equal(buildingHeight({ building: 'yes', 'building:levels': '5' }, 200, 1).h, 15.6);
  const roof = buildingHeight({ building: 'yes', 'building:levels': '4', 'roof:levels': '1' }, 200, 1);
  near(roof.h, 4 * 3 + 1.8 + 0.6, 0.11, 'roof levels');
  const shed = buildingHeight({ building: 'shed' }, 20, 7).h;
  assert.ok(shed > 2 && shed < 4, `shed ${shed}`);
  const big = buildingHeight({ building: 'yes' }, 2000, 7).h;
  assert.ok(big > 13, `big footprint ${big}`);
  const lifted = buildingHeight({ building: 'yes', height: '20', min_height: '8' }, 100, 1);
  assert.deepEqual([lifted.h, lifted.mh], [20, 8]);
  assert.equal(buildingHeight({ building: 'yes', height: '5', min_height: '9' }, 100, 1).mh, 0);
});

test('areaKind sorts tags into ground kinds', () => {
  assert.equal(areaKind({ leisure: 'park' }), 'park');
  assert.equal(areaKind({ natural: 'water' }), 'water');
  assert.equal(areaKind({ landuse: 'forest' }), 'wood');
  assert.equal(areaKind({ landuse: 'grass' }), 'grass');
  assert.equal(areaKind({ amenity: 'restaurant' }), null);
});

test('buildOverpassQuery asks for every box', () => {
  const q = buildOverpassQuery([
    { south: 55.1, west: 12.1, north: 55.2, east: 12.2 },
    { south: 55.3, west: 12.3, north: 55.4, east: 12.4 },
  ]);
  assert.match(q, /\[out:json\]/);
  assert.match(q, /\(55\.10*,12\.10*,55\.20*,12\.20*\)/);
  assert.match(q, /\(55\.30*,12\.30*,55\.40*,12\.40*\)/);
  assert.match(q, /out skel qt/);
});

test('joinRings joins way pieces and drops open ones', () => {
  const rings = joinRings([
    [1, 2, 3],
    [5, 4, 3], // reversed piece
    [5, 1],
    [8, 9], // open
  ]);
  assert.equal(rings.length, 1);
  assert.equal(rings[0][0], rings[0][rings[0].length - 1]);
  assert.equal(new Set(rings[0]).size, 5);
});

test('clipRing cuts a ring to a box', () => {
  const box = { south: 0, north: 100, west: 0, east: 100 };
  const ring = [[-50, -50], [50, -50], [50, 50], [-50, 50]];
  const c = clipRing(ring, box);
  assert.ok(c.length >= 4);
  for (const [lat, lon] of c) assert.ok(lat >= 0 && lat <= 100 && lon >= 0 && lon <= 100, 'inside the box');
  assert.equal(clipRing([[200, 200], [300, 200], [300, 300]], box).length, 0, 'outside');
});

// ---------------------------------------------------------------------------
// OSM parsing of a small hand-made area
// ---------------------------------------------------------------------------

function fixtureArea() {
  const t = tileOf(55.6761, 12.5683);
  const b = tileBounds(t.ty, t.tx);
  const lat = (f) => b.south + (b.north - b.south) * f;
  const lon = (f) => b.west + (b.east - b.west) * f; // f > 1: next tile east
  let id = 1;
  const nodes = [];
  const node = (fLat, fLon, tags) => {
    const n = { type: 'node', id: id++, lat: lat(fLat), lon: lon(fLon), ...(tags ? { tags } : {}) };
    nodes.push(n);
    return n.id;
  };
  const ways = [];
  // A street from the middle of this tile into the next one east.
  const street = [node(0.5, 0.4), node(0.5, 0.8), node(0.5, 1.3)];
  ways.push({ type: 'way', id: 100, nodes: street, tags: { highway: 'residential', name: 'Testvej' } });
  // A one-way road mapped against its driving direction.
  const back = [node(0.2, 0.2), node(0.2, 0.6)];
  ways.push({ type: 'way', id: 101, nodes: back, tags: { highway: 'primary', oneway: '-1', lanes: '3', width: '10.5' } });
  // A building with levels.
  const sq = [node(0.6, 0.4), node(0.6, 0.45), node(0.65, 0.45), node(0.65, 0.4)];
  ways.push({ type: 'way', id: 102, nodes: [...sq, sq[0]], tags: { building: 'apartments', 'building:levels': '4' } });
  // A building with a courtyard (multipolygon relation).
  const outer = [node(0.7, 0.6), node(0.7, 0.7), node(0.8, 0.7), node(0.8, 0.6)];
  const inner = [node(0.73, 0.63), node(0.73, 0.67), node(0.77, 0.67), node(0.77, 0.63)];
  ways.push({ type: 'way', id: 103, nodes: [...outer, outer[0]], tags: {} });
  ways.push({ type: 'way', id: 104, nodes: [...inner, inner[0]], tags: {} });
  const rel = {
    type: 'relation', id: 105, tags: { type: 'multipolygon', building: 'yes', height: '18' },
    members: [{ type: 'way', ref: 103, role: 'outer' }, { type: 'way', ref: 104, role: 'inner' }],
  };
  // A park across the tile edge, with no mapped trees: it gets a few.
  const park = [node(0.05, 0.85), node(0.05, 1.15), node(0.3, 1.15), node(0.3, 0.85)];
  ways.push({ type: 'way', id: 106, nodes: [...park, park[0]], tags: { leisure: 'park' } });
  // A single mapped tree.
  node(0.55, 0.3, { natural: 'tree' });
  const tiles = [
    { key: tileKey(t.ty, t.tx), ty: t.ty, tx: t.tx },
    { key: tileKey(t.ty, t.tx + 1), ty: t.ty, tx: t.tx + 1 },
  ];
  return { t, tiles, elements: [...nodes, ...ways, rel], street, back };
}

test('parseOsm splits roads by tile and keeps tags', () => {
  const { tiles, elements, street, back } = fixtureArea();
  const out = parseOsm(elements, tiles);
  const here = out.get(tiles[0].key);
  const east = out.get(tiles[1].key);
  assert.ok(here && east);

  const streetHere = here.roads.filter((r) => r.id === 100);
  const streetEast = east.roads.filter((r) => r.id === 100);
  assert.ok(streetHere.length && streetEast.length, 'street in both tiles');
  const segs = [...streetHere, ...streetEast].reduce((s, r) => s + r.n.length - 1, 0);
  assert.equal(segs, street.length - 1, 'every segment exactly once');
  assert.equal(streetHere[0].lanes, 2);

  const oneway = here.roads.find((r) => r.id === 101);
  assert.deepEqual(oneway.n, back.slice().reverse(), 'stored in driving direction');
  assert.equal(oneway.o, 1);
  assert.equal(oneway.lanes, 3);
  assert.equal(oneway.w, 10.5);
  assert.equal(oneway.lw, 3.5);
});

test('parseOsm finds buildings, courtyards, parks and trees', () => {
  const { tiles, elements } = fixtureArea();
  const out = parseOsm(elements, tiles);
  const here = out.get(tiles[0].key);
  const east = out.get(tiles[1].key);

  const flat = here.buildings.find((b) => b.id === 102);
  assert.ok(flat, 'way building');
  assert.equal(flat.h, 12.6);
  assert.equal(flat.rings.length, 1);
  const court = here.buildings.find((b) => b.rings.length === 2);
  assert.ok(court, 'multipolygon building with a hole');
  assert.equal(court.h, 18);
  assert.equal(east.buildings.length, 0);

  const bHere = tileBoundsMicro(tiles[0].ty, tiles[0].tx);
  const parkHere = here.areas.find((a) => a.k === 'park');
  const parkEast = east.areas.find((a) => a.k === 'park');
  assert.ok(parkHere && parkEast, 'park clipped into both tiles');
  for (let i = 0; i < parkHere.rings[0].length; i += 2) {
    assert.ok(parkHere.rings[0][i + 1] <= bHere.east + 1, 'clipped at the tile edge');
  }
  // The mapped tree plus a few in the park.
  assert.ok(here.trees.length / 3 >= 2, `trees ${here.trees.length / 3}`);
  assert.equal(here.trees.length % 3, 0);
});

// ---------------------------------------------------------------------------
// meshes
// ---------------------------------------------------------------------------

test('projection is metric and round-trips', () => {
  const proj = makeProjection(55.6761, 12.5683);
  const p = proj.fromLatLon(55.6861, 12.5683);
  near(p.y, 1112, 5, '0.01 deg north');
  near(p.x, 0, 1e-6, 'no east offset');
  const q = proj.fromLatLon(55.6761, 12.5883);
  near(q.x, 1254, 8, '0.02 deg east at 55.7 N');
  const back = proj.toLatLon(q.x, q.y);
  near(back.lat, 55.6761, 1e-7, 'lat back');
  near(back.lon, 12.5883, 1e-7, 'lon back');
});

test('polylineNormals point right of travel and limit sharp mitres', () => {
  const n = polylineNormals([0, 0], [0, 10]); // northwards
  assert.ok(n.nx[0] > 0.99 && Math.abs(n.ny[0]) < 1e-9, 'right of north is east');
  const hairpin = polylineNormals([0, 0, 0.5], [0, 10, 0]);
  for (let i = 0; i < 3; i++) assert.ok(Math.hypot(hairpin.nx[i], hairpin.ny[i]) <= 2.01, 'mitre limit');
  assert.equal(hairpin.sharp[1], 1, 'sharp corner flagged');
});

test('building walls face outwards and roofs face up', () => {
  const proj = makeProjection(0, 0);
  const s = 50; // micro degrees, about 5.5 m
  const ring = [0, 0, 0, s, s, s, s, 0]; // lat, lon pairs, clockwise in x/y
  const out = new FloatList(1024);
  building(out, { id: 9, h: 10, mh: 0, rings: [ring] }, proj, 0, 0);
  const v = out.done();
  const stride = 8;
  const count = v.length / stride;
  assert.equal(count % 3, 0);
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < count; i++) {
    cx += v[i * stride] / count;
    cy += v[i * stride + 1] / count;
  }
  let walls = 0;
  let roofs = 0;
  for (let t = 0; t < count; t += 3) {
    const p = [0, 1, 2].map((k) => [v[(t + k) * stride], v[(t + k) * stride + 1], v[(t + k) * stride + 2]]);
    const u = [p[1][0] - p[0][0], p[1][1] - p[0][1], p[1][2] - p[0][2]];
    const w = [p[2][0] - p[0][0], p[2][1] - p[0][1], p[2][2] - p[0][2]];
    const nrm = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    if (Math.abs(nrm[2]) > 1e-6 && Math.abs(nrm[0]) < 1e-6 && Math.abs(nrm[1]) < 1e-6) {
      assert.ok(nrm[2] > 0, 'roof faces up');
      assert.ok(p.every((q) => q[2] === 10), 'roof at the top');
      roofs++;
    } else {
      const mx = (p[0][0] + p[1][0] + p[2][0]) / 3 - cx;
      const my = (p[0][1] + p[1][1] + p[2][1]) / 3 - cy;
      assert.ok(nrm[0] * mx + nrm[1] * my > 0, 'wall faces outwards');
      walls++;
    }
  }
  assert.equal(walls, 8, 'two triangles per wall');
  assert.equal(roofs, 2);
});

test('buildTileMesh builds every layer of the fixture', () => {
  const { t, tiles, elements } = fixtureArea();
  const data = parseOsm(elements, tiles).get(tiles[0].key);
  const c = tileBounds(t.ty, t.tx);
  const proj = makeProjection(c.south, c.west);
  const m = buildTileMesh(data, t.ty, t.tx, proj);
  assert.equal(m.key, tiles[0].key);
  for (const k of ['areas', 'roads', 'markings', 'buildings', 'trees']) {
    assert.ok(m[k] instanceof Float32Array && m[k].length > 0, `${k} not empty`);
    assert.ok(m[k].every(Number.isFinite), `${k} finite`);
  }
  assert.ok(m.roads.length % 12 === 0, 'roads: x, y, material, along per vertex, whole triangles');
  assert.ok(m.roads.some((x, i) => i % 4 === 2 && x === MAT.road));
  assert.ok(m.roads.some((x, i) => i % 4 === 2 && x === MAT.curb));
  assert.ok(m.roads.every((x, i) => i % 4 !== 2 || x === MAT.road || x === MAT.curb), 'only asphalt and curbs');
  // Distance along: never negative, and it grows along a road.
  const along = m.roads.filter((x, i) => i % 4 === 3);
  assert.ok(along.every((x) => x >= 0), 'along >= 0');
  assert.ok(Math.max(...along) > 20, `roads are long enough to band (${Math.max(...along)} m)`);
  assert.equal(m.buildings.length % (8 * 3), 0);
  assert.ok(m.lanes.length > 0 && m.lanes.length % 4 === 0);
  assert.ok(m.centrelines.length > 0 && m.centrelines.length % 6 === 0);
  // Geometry sits inside the tile (with room for road ends to stick out).
  const size = proj.fromLatLon(c.north, c.east);
  for (let i = 0; i < m.buildings.length; i += 8) {
    assert.ok(m.buildings[i] >= -1 && m.buildings[i] <= size.x + 1, 'building x in tile');
  }
});

// ---------------------------------------------------------------------------
// route and lane
// ---------------------------------------------------------------------------

test('laneOffset puts the car in the rightmost lane', () => {
  near(laneOffset(6.5, 3.25), 1.625, 1e-9, 'two-lane road');
  near(laneOffset(13, 3.25), 4.875, 1e-9, 'four-lane road');
  near(laneOffset(3.25, 3.25), 0, 1e-9, 'one lane one way');
  near(laneOffset(10.5, 3.5), 3.5, 1e-9, 'three-lane one way');
  assert.ok(laneOffset(NaN, NaN) > 0.5, 'unknown road: still keep right');
  assert.equal(pairKey(5, 3), pairKey(3, 5));
});

test('RoutePath matches OSM ways by node pairs and keeps right', () => {
  const prepared = prepareRoute(readJson('assets/demo-route.json'));
  assert.ok(prepared.nodes && prepared.nodes.length === prepared.pts.length, 'demo route has node ids');
  const proj = makeProjection(prepared.pts[0].lat, prepared.pts[0].lon);
  const path = new RoutePath(prepared, proj);
  // Pretend the first three segments are on a 4-lane road.
  const n = prepared.nodes;
  const lanes = [n[1], n[0], 13, 3.25, 2, 2, n[1], n[2], 13, 3.25, 2, 2, n[2], n[3], 13, 3.25, 2, 2, 1, 2, 99, 9, 0, 0];
  assert.equal(path.matchLanes(lanes), true);
  assert.equal(path.matched, 3);
  assert.equal(path.matchLanes(lanes), false, 'nothing new the second time');
  near(path.laneOffsetAt(1), 4.875, 1e-6, 'right lane of the 4-lane road');
  // pointAt / headingAt agree with the geometry.
  const a = path.pointAt(0);
  assert.ok(Math.hypot(a.x, a.y) < 1e-6);
  const h = path.headingAt(prepared.stepAlong[1] / 2);
  assert.ok(Number.isFinite(h) && h >= -180 && h <= 180);
  // The route mesh has a road, a stripe in the lane and a finish line.
  const mesh = buildRouteMesh(path);
  assert.ok(mesh.roads.length > 0 && mesh.overlay.length > 0 && mesh.markings.length > 0);
  // The route road carries the distance along the route (speed bands).
  assert.equal(mesh.roads.length % 12, 0);
  const along = mesh.roads.filter((x, i) => i % 4 === 3);
  near(Math.max(...along), path.length, 0.5, 'route road ends at the route length');
});

test('turn lanes: the car moves into a lane that goes the route\'s way', () => {
  const route = readJson('assets/demo-route.json');
  // Before the third manoeuvre only the left of three lanes goes the route's way.
  const at = route.steps[2].location;
  const prepared = prepareRoute({ ...route, lanes: [{ at, from: route.steps[1].location, valid: [1, 0, 0] }] });
  assert.equal(prepared.laneTargets.length, 1);
  const t = prepared.laneTargets[0];
  assert.equal(t.k, 2, 'two lanes from the right');
  near(t.to, prepared.stepAlong[2], 0.5, 'up to the junction');
  assert.ok(t.to - t.from <= NAV.turnLaneBefore + 1e-6 && t.from >= prepared.stepAlong[1] - 1e-6, 'not before the junction before');
  const mid = (t.from + t.to) / 2;
  assert.equal(prepared.laneAt(mid), 2);
  assert.equal(prepared.laneAt(t.to + NAV.turnLaneBack + 1), 0, 'after the junction: right again');
  near(prepared.laneAt(t.from + NAV.turnLaneShift / 2), 1, 1e-6, 'moving over');

  const proj = makeProjection(prepared.pts[0].lat, prepared.pts[0].lon);
  const n = prepared.nodes;
  const road = (w, fw, bw) => {
    const path = new RoutePath(prepared, proj);
    const lanes = [];
    for (let i = 0; i < n.length - 1; i++) lanes.push(n[i], n[i + 1], w, 3.25, fw, bw);
    path.matchLanes(lanes);
    return path;
  };
  // A one way street with three lanes: the leftmost.
  near(road(9.75, 3, 0).laneOffsetAt(mid), -3.25, 1e-6, 'left lane of a one way street');
  near(road(9.75, 3, 0).laneOffsetAt(t.to + NAV.turnLaneBack + 1), 3.25, 1e-6, 'rightmost again after the junction');
  // Two lanes this way and one back: the left of our two, on the centre line.
  near(road(9.75, 2, 1).laneOffsetAt(mid), 0, 1e-6, 'left of our two lanes');
  // The route drives the way against its node order: the backward count counts.
  const back = new RoutePath(prepared, proj);
  const rev = [];
  for (let i = 0; i < n.length - 1; i++) rev.push(n[i + 1], n[i], 9.75, 3.25, 0, 3);
  back.matchLanes(rev);
  near(back.laneOffsetAt(mid), -3.25, 1e-6, 'lanes counted in the route\'s direction');
  // Lanes this way unknown, or just one: stay right, never across the road.
  near(road(9.75, 0, 0).laneOffsetAt(mid), 3.25, 1e-6, 'unknown: rightmost');
  near(road(6.5, 1, 1).laneOffsetAt(mid), 1.625, 1e-6, 'one lane: rightmost');
});

test('the route keeps OSRM\'s lane data', () => {
  const route = normalizeOsrm(readJson('tests/fixtures/osrm-long.json'));
  assert.ok(route.lanes.length > 0);
  for (const l of route.lanes) {
    assert.ok(l.valid.length >= 2 && l.valid.includes(1) && l.valid.includes(0));
    assert.equal(l.at.length, 2);
  }
  const prepared = prepareRoute(route);
  for (const t of prepared.laneTargets) assert.ok(t.k >= 1 && t.k < t.lanes && t.from < t.to);
});

test('RoutePath falls back to geometry when there are no node ids', () => {
  const prepared = prepareRoute(readJson('assets/demo-route.json'));
  const proj = makeProjection(prepared.pts[0].lat, prepared.pts[0].lon);
  const path = new RoutePath({ ...prepared, nodes: null }, proj);
  const lines = [];
  for (let i = 0; i < 4; i++) lines.push(path.xs[i], path.ys[i] + 0.4, path.xs[i + 1], path.ys[i + 1] + 0.4, 9, 3);
  assert.equal(path.matchCentrelines(lines), true);
  assert.ok(path.matched >= 3);
  near(path.laneOffsetAt(0.5), 3, 1e-6, 'right lane');
});

// ---------------------------------------------------------------------------
// car pose
// ---------------------------------------------------------------------------

test('CarPose keeps right of the route and eases lane changes', () => {
  const prepared = prepareRoute(readJson('assets/demo-route.json'));
  const proj = makeProjection(prepared.pts[0].lat, prepared.pts[0].lon);
  const path = new RoutePath(prepared, proj);
  const pose = new CarPose();
  pose.onRoute(path, 40, 0.016);
  const centre = path.pointAt(40);
  const r = rightOf(pose.heading);
  const side = (pose.x - centre.x) * r.x + (pose.y - centre.y) * r.y;
  assert.ok(side > 0.5, `car right of the centre line (${side})`);
  // The road turns out to be one lane: the car moves over gradually.
  const n = prepared.nodes;
  const lanes = [];
  for (let i = 0; i < n.length - 1; i++) lanes.push(n[i], n[i + 1], 3.25, 3.25, 1, 0);
  path.matchLanes(lanes);
  const before = pose.offset;
  pose.onRoute(path, 41, 0.1);
  assert.ok(pose.offset < before && pose.offset > 0, 'eases towards the new lane');
  for (let i = 0; i < 200; i++) pose.onRoute(path, 41, 0.05);
  near(pose.offset, 0, 0.01, 'settled');
});

test('RoadIndex snaps to a road going the same way', () => {
  const idx = new RoadIndex();
  // A road northwards along x = 10 and one eastwards along y = 100.
  idx.add('a', new Float32Array([10, 0, 10, 200, 6.5, 3.25, 0, 100, 200, 100, 13, 3.25]));
  const s = idx.nearest(14, 50, 0);
  assert.ok(s, 'found');
  near(s.x, 10, 1e-6, 'snapped x');
  near(s.heading, 0, 1e-6, 'heading north');
  const south = idx.nearest(14, 50, 180);
  near(Math.abs(south.heading), 180, 1e-6, 'driving the other way');
  assert.equal(idx.nearest(14, 50, 90), null, 'crossing direction: no snap');
  assert.equal(idx.nearest(40, 50, 0), null, 'too far');
  const east = idx.nearest(60, 104, 85);
  near(east.y, 100, 1e-6, 'east road');
  assert.equal(east.width, 13);
  idx.remove('a');
  assert.equal(idx.nearest(14, 50, 0), null, 'removed');

  const pose = new CarPose();
  idx.add('a', new Float32Array([10, 0, 10, 200, 6.5, 3.25]));
  pose.free(13, 50, 5, 0.016, idx);
  near(pose.x, 10 + 1.625, 1e-6, 'free driving keeps right');
});

test('chaseCamera sits behind the car and looks ahead', () => {
  const pose = { x: 100, y: 50, heading: 90 };
  const cam = chaseCamera(pose, { height: 4, back: 10, ahead: 40, fov: 50 });
  const f = forwardOf(90);
  near(f.x, 1, 1e-9, 'east');
  near(cam.x, 90, 1e-9, 'behind');
  near(cam.lookX, 140, 1e-9, 'ahead');
  assert.equal(cam.z, 4);
  assert.equal(cam.back, 10);
});

test('free driving never reverses on noisy GPS', () => {
  const idx = new RoadIndex();
  idx.add('a', new Float32Array([10, 0, 10, 2000, 6.5, 3.25]));
  const pose = new CarPose();
  let s = 1;
  const rand = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  let last = null;
  let lastV = null;
  let maxUp = 0;
  let maxDown = 0;
  // 40 s north at 12 m/s, fixes every second with +-3 m noise both ways,
  // predicted forward between fixes like app.js freePose does.
  for (let sec = 0; sec < 40; sec++) {
    const fx = 10 + (rand() - 0.5) * 6;
    const fy = sec * 12 + (rand() - 0.5) * 6;
    for (let i = 0; i < 30; i++) {
      pose.free(fx, fy + (12 * i) / 30, 0, 1 / 30, idx, 12);
      if (last != null) assert.ok(pose.y >= last - 1e-9, `reversed at ${sec}s frame ${i}`);
      if (lastV != null) {
        maxUp = Math.max(maxUp, (pose.v - lastV) * 30);
        maxDown = Math.max(maxDown, (lastV - pose.v) * 30);
      }
      last = pose.y;
      lastV = pose.v;
    }
  }
  // No harder than a car accelerates or brakes.
  assert.ok(maxUp <= 4.01 && maxDown <= 8.01, `accel ${maxUp.toFixed(2)}, brake ${maxDown.toFixed(2)} m/s^2`);
  // Keeps up, a steady 3 m plus half a second (9 m) behind the guess.
  assert.ok(Math.abs(pose.y - (480 - 9)) < 3, `kept up: ${pose.y}`);
  near(pose.x, 10 + 1.625, 0.05, 'stays in its lane');
});

test('free driving follows the road round a corner', () => {
  // North along x = 0 to a junction at y = 100, then east. GPS at 1 Hz.
  const idx = new RoadIndex();
  idx.add('a', new Float32Array([0, 0, 0, 100, 7, 3.5, 0, 100, 200, 100, 7, 3.5]));
  const truth = (d) => (d <= 100 ? { x: 0, y: d, h: 0 } : { x: d - 100, y: 100, h: 90 });
  // Between fixes the GPS position is guessed straight on, past the corner:
  // the car must neither follow that guess far nor drive back from it.
  for (const v of [6, 10]) {
    const pose = new CarPose();
    let worst = 0;
    let prev = null;
    for (let t = 0; t < 30; t += 1 / 30) {
      const fix = truth(Math.floor(t) * v);
      const f = forwardOf(fix.h);
      const age = t - Math.floor(t);
      pose.free(fix.x + f.x * v * age, fix.y + f.y * v * age, fix.h, 1 / 30, idx, v);
      // Distance from the car's centre to the two roads.
      const off = Math.min(Math.abs(pose.cx) + Math.max(0, pose.cy - 100), Math.abs(pose.cy - 100) + Math.max(0, -pose.cx));
      worst = Math.max(worst, off);
      // Never moves backwards relative to where the car faces.
      if (prev) {
        const fw = forwardOf(pose.heading);
        const moved = (pose.cx - prev.x) * fw.x + (pose.cy - prev.y) * fw.y;
        assert.ok(moved >= -1e-3, `${v} m/s: drove back at ${t.toFixed(2)} s`);
      }
      prev = { x: pose.cx, y: pose.cy };
    }
    assert.ok(worst < 1.5, `${v} m/s: left the road by ${worst.toFixed(2)} m`);
    assert.ok(pose.cx > 60 && Math.abs(pose.cy - 100) < 0.5, `${v} m/s: drove on east`);
  }
});

test('cornerForce: how hard the corner just ahead on the route pushes', () => {
  // North to a corner at 100 m, then east (right) or west (left).
  const corner = (side) => ({
    pointAt: (a) => (a <= 100 ? { x: 0, y: a } : { x: side * (a - 100), y: 100 }),
  });
  const right = corner(1);
  const left = corner(-1);
  assert.equal(cornerForce(right, 40, 5.5), 0, 'nothing on the straight');
  assert.ok(cornerForce(right, 97, 5.5) > 3, 'a right corner just ahead');
  assert.ok(cornerForce(left, 97, 5.5) < -3, 'a left corner just ahead');
  assert.equal(cornerForce(right, 110, 5.5), 0, 'nothing once past it');
  assert.equal(cornerForce(right, 97, 0), 0, 'nothing standing still');
  // It looks further ahead the faster the car goes.
  assert.equal(cornerForce(right, 93, 5.5), 0);
  assert.ok(cornerForce(right, 93, 14) > 3);
});
