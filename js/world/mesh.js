/*
 * world/mesh.js
 * -------------
 * Turns tile data (osm.js) into triangles for the GPU (gl.js).
 *
 * Coordinates: metres in a flat local frame, x east, y north, z up. Each
 * tile's vertices are relative to the tile's own corner (its "origin"), so
 * 32-bit floats stay precise however far from the start you drive. The
 * renderer adds the tile origin minus the camera position when drawing.
 *
 * Vertex layouts (Float32, non-indexed triangles):
 *   flat       x, y, material                         (ground, paths, lines)
 *   roads      x, y, material, along                  (asphalt and curbs)
 *              along = metres along the road, for the speed bands
 *   buildings  x, y, z, e, len, height, shade, seed    (walls and roofs)
 *              e = metres along the wall from its left corner, len = wall
 *              length (0 on roofs). Used for windows and neon edges.
 *   trees      x, y, corner x (-1/1), corner y (0/1), height, seed
 *
 * Runs in the worker (tiles) and in the page (the route road).
 */

import earcut from '../vendor/earcut.js';
import { WORLD } from '../config.js';
import { tileBoundsMicro } from './tiles.js';
import { hash2 } from './osm.js';

const M_PER_DEG = 111320;

// Materials: index into the colour palette uniform in gl.js.
export const MAT = {
  ground: 0,
  farm: 1,
  grass: 2,
  park: 2,
  wood: 3,
  pave: 4,
  water: 5,
  footway: 6,
  cycleway: 7,
  curb: 8,
  road: 9,
  marking: 10,
  route: 11,
  goalLight: 12,
  goalDark: 13,
};

const PATH_MAT = { f: MAT.footway, b: MAT.cycleway, p: MAT.pave };

// Direction the light comes from (unit vector, pointing towards the light).
const LIGHT = { x: -0.55, y: -0.83 };

// ---------------------------------------------------------------------------
// Projection
// ---------------------------------------------------------------------------

/**
 * The world frame: an equirectangular projection around (lat0, lon0).
 * Takes micro degrees, returns metres.
 */
export function makeProjection(lat0, lon0) {
  const ky = M_PER_DEG / 1e6;
  const kx = ky * Math.cos((lat0 * Math.PI) / 180);
  const lat0u = lat0 * 1e6;
  const lon0u = lon0 * 1e6;
  return {
    lat0,
    lon0,
    x: (lonU) => (lonU - lon0u) * kx,
    y: (latU) => (latU - lat0u) * ky,
    // Degrees in, metres out (for GPS fixes and route points).
    fromLatLon: (lat, lon) => ({ x: (lon * 1e6 - lon0u) * kx, y: (lat * 1e6 - lat0u) * ky }),
    toLatLon: (x, y) => ({ lat: (lat0u + y / ky) / 1e6, lon: (lon0u + x / kx) / 1e6 }),
  };
}

// ---------------------------------------------------------------------------
// A growable float buffer
// ---------------------------------------------------------------------------

export class FloatList {
  constructor(capacity = 4096) {
    this.a = new Float32Array(capacity);
    this.n = 0;
  }
  push3(a, b, c) {
    if (this.n + 3 > this.a.length) this.grow();
    const a_ = this.a;
    a_[this.n++] = a;
    a_[this.n++] = b;
    a_[this.n++] = c;
  }
  pushN(...v) {
    if (this.n + v.length > this.a.length) this.grow(v.length);
    for (let i = 0; i < v.length; i++) this.a[this.n++] = v[i];
  }
  grow(extra = 0) {
    const next = new Float32Array(Math.max(this.a.length * 2, this.n + extra + 16));
    next.set(this.a.subarray(0, this.n));
    this.a = next;
  }
  /** A right-sized copy. */
  done() {
    return this.a.slice(0, this.n);
  }
}

// ---------------------------------------------------------------------------
// Ribbons (roads, paths, lines)
// ---------------------------------------------------------------------------

/**
 * Per-vertex offset directions for a polyline: unit normal to the right of
 * the direction of travel, scaled for a mitred join (limited).
 * Returns { nx, ny, sharp } arrays; sharp[i] = true where the mitre was cut.
 */
export function polylineNormals(xs, ys) {
  const n = xs.length;
  const nx = new Float64Array(n);
  const ny = new Float64Array(n);
  const sharp = new Uint8Array(n);
  const segN = [];
  for (let i = 0; i < n - 1; i++) {
    const dx = xs[i + 1] - xs[i];
    const dy = ys[i + 1] - ys[i];
    const len = Math.hypot(dx, dy) || 1;
    segN.push([dy / len, -dx / len]); // right-hand normal
  }
  for (let i = 0; i < n; i++) {
    const a = segN[Math.max(0, i - 1)];
    const b = segN[Math.min(n - 2, i)];
    let mx = a[0] + b[0];
    let my = a[1] + b[1];
    const ml = Math.hypot(mx, my);
    if (ml < 1e-6) {
      mx = b[0];
      my = b[1];
    } else {
      mx /= ml;
      my /= ml;
    }
    // Mitre length = 1 / cos(half the turn angle), limited to 2.
    const cos = mx * b[0] + my * b[1];
    let scale = cos > 1e-3 ? 1 / cos : 2;
    if (scale > 2) {
      scale = 2;
      sharp[i] = 1;
    }
    nx[i] = mx * scale;
    ny[i] = my * scale;
  }
  return { nx, ny, sharp };
}

/**
 * Adds a filled disc (for round ends and sharp corners). With `along`
 * (not null) the vertices get that fourth value (roads layout).
 */
function disc(out, x, y, r, mat, steps = 8, along = null) {
  for (let i = 0; i < steps; i++) {
    const a0 = (i / steps) * Math.PI * 2;
    const a1 = ((i + 1) / steps) * Math.PI * 2;
    if (along === null) {
      out.push3(x, y, mat);
      out.push3(x + Math.cos(a0) * r, y + Math.sin(a0) * r, mat);
      out.push3(x + Math.cos(a1) * r, y + Math.sin(a1) * r, mat);
    } else {
      out.pushN(x, y, mat, along);
      out.pushN(x + Math.cos(a0) * r, y + Math.sin(a0) * r, mat, along);
      out.pushN(x + Math.cos(a1) * r, y + Math.sin(a1) * r, mat, along);
    }
  }
}

/**
 * A ribbon of the given width along a polyline, centred on `offset` metres
 * to the right of it. Round ends when `caps` is true. With `cum` (metres
 * along the line at each point, plus `start`) every vertex gets a fourth
 * value, its distance along: the roads layout.
 */
export function ribbon(out, xs, ys, width, mat, { offset = 0, caps = true, normals = null, cum = null, start = 0 } = {}) {
  const n = xs.length;
  if (n < 2) return;
  const { nx, ny, sharp } = normals || polylineNormals(xs, ys);
  const h = width / 2;
  if (cum) {
    ribbonAlong(out, xs, ys, nx, ny, sharp, h, mat, offset, caps, cum, start);
    return;
  }
  for (let i = 0; i < n - 1; i++) {
    const lx0 = xs[i] + nx[i] * (offset - h);
    const ly0 = ys[i] + ny[i] * (offset - h);
    const rx0 = xs[i] + nx[i] * (offset + h);
    const ry0 = ys[i] + ny[i] * (offset + h);
    const lx1 = xs[i + 1] + nx[i + 1] * (offset - h);
    const ly1 = ys[i + 1] + ny[i + 1] * (offset - h);
    const rx1 = xs[i + 1] + nx[i + 1] * (offset + h);
    const ry1 = ys[i + 1] + ny[i + 1] * (offset + h);
    out.push3(lx0, ly0, mat);
    out.push3(rx0, ry0, mat);
    out.push3(lx1, ly1, mat);
    out.push3(rx0, ry0, mat);
    out.push3(rx1, ry1, mat);
    out.push3(lx1, ly1, mat);
  }
  if (offset === 0) {
    for (let i = 1; i < n - 1; i++) if (sharp[i]) disc(out, xs[i], ys[i], h, mat);
    if (caps) {
      disc(out, xs[0], ys[0], h, mat);
      disc(out, xs[n - 1], ys[n - 1], h, mat);
    }
  }
}

/** ribbon() with a distance along the line on every vertex. */
function ribbonAlong(out, xs, ys, nx, ny, sharp, h, mat, offset, caps, cum, start) {
  const n = xs.length;
  for (let i = 0; i < n - 1; i++) {
    const s0 = start + cum[i];
    const s1 = start + cum[i + 1];
    const lx0 = xs[i] + nx[i] * (offset - h);
    const ly0 = ys[i] + ny[i] * (offset - h);
    const rx0 = xs[i] + nx[i] * (offset + h);
    const ry0 = ys[i] + ny[i] * (offset + h);
    const lx1 = xs[i + 1] + nx[i + 1] * (offset - h);
    const ly1 = ys[i + 1] + ny[i + 1] * (offset - h);
    const rx1 = xs[i + 1] + nx[i + 1] * (offset + h);
    const ry1 = ys[i + 1] + ny[i + 1] * (offset + h);
    out.pushN(lx0, ly0, mat, s0, rx0, ry0, mat, s0, lx1, ly1, mat, s1);
    out.pushN(rx0, ry0, mat, s0, rx1, ry1, mat, s1, lx1, ly1, mat, s1);
  }
  if (offset === 0) {
    for (let i = 1; i < n - 1; i++) if (sharp[i]) disc(out, xs[i], ys[i], h, mat, 8, start + cum[i]);
    if (caps) {
      disc(out, xs[0], ys[0], h, mat, 8, start + cum[0]);
      disc(out, xs[n - 1], ys[n - 1], h, mat, 8, start + cum[n - 1]);
    }
  }
}

/**
 * Dashed (or solid, gap = 0) line `offset` metres right of a polyline.
 * Parts within `skip` intervals [[from, to], ...] (metres along) are left out.
 */
export function dashes(out, xs, ys, offset, width, dash, gap, mat, skip = [], normals = null) {
  const n = xs.length;
  if (n < 2) return;
  const { nx, ny } = normals || polylineNormals(xs, ys);
  const cum = [0];
  for (let i = 1; i < n; i++) cum.push(cum[i - 1] + Math.hypot(xs[i] - xs[i - 1], ys[i] - ys[i - 1]));
  const total = cum[n - 1];
  // Offset polyline.
  const ox = new Float64Array(n);
  const oy = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    ox[i] = xs[i] + nx[i] * offset;
    oy[i] = ys[i] + ny[i] * offset;
  }
  const pattern = dash + gap;
  const emit = (s0, s1) => {
    // Clip against the skip intervals.
    let pieces = [[s0, s1]];
    for (const [a, b] of skip) {
      const next = [];
      for (const [p, q] of pieces) {
        if (b <= p || a >= q) next.push([p, q]);
        else {
          if (a > p) next.push([p, a]);
          if (b < q) next.push([b, q]);
        }
      }
      pieces = next;
    }
    for (const [p, q] of pieces) if (q - p > 0.2) segmentPiece(out, ox, oy, cum, p, q, width, mat);
  };
  if (gap <= 0) emit(0, total);
  else {
    // Start half a gap in, so short ways still get a dash in the middle.
    for (let s = gap / 2; s < total; s += pattern) emit(s, Math.min(total, s + dash));
  }
}

/** Quads along the (offset) polyline between two distances. */
function segmentPiece(out, ox, oy, cum, s0, s1, width, mat) {
  const h = width / 2;
  for (let i = 0; i < cum.length - 1; i++) {
    const a = cum[i];
    const b = cum[i + 1];
    if (b <= s0 || a >= s1 || b - a < 1e-6) continue;
    const t0 = (Math.max(s0, a) - a) / (b - a);
    const t1 = (Math.min(s1, b) - a) / (b - a);
    const x0 = ox[i] + (ox[i + 1] - ox[i]) * t0;
    const y0 = oy[i] + (oy[i + 1] - oy[i]) * t0;
    const x1 = ox[i] + (ox[i + 1] - ox[i]) * t1;
    const y1 = oy[i] + (oy[i + 1] - oy[i]) * t1;
    const dx = x1 - x0;
    const dy = y1 - y0;
    const len = Math.hypot(dx, dy) || 1;
    const px = (dy / len) * h;
    const py = (-dx / len) * h;
    out.push3(x0 - px, y0 - py, mat);
    out.push3(x0 + px, y0 + py, mat);
    out.push3(x1 - px, y1 - py, mat);
    out.push3(x0 + px, y0 + py, mat);
    out.push3(x1 + px, y1 + py, mat);
    out.push3(x1 - px, y1 - py, mat);
  }
}

/** Lane markings of one car road. */
export function roadMarkings(out, road, xs, ys, cum, normals) {
  const W = road.w;
  const lw = road.lw || W;
  const fw = road.fw || 0;
  const bw = road.bw || 0;
  const rank = RANKS[road.cls] || 0;
  if (rank < 3) return; // service roads and the like: no paint
  // Junction intervals where the paint stops.
  const skip = [];
  for (let i = 0; i < road.jr.length; i++) {
    if (road.jr[i] > 0) skip.push([cum[i] - road.jr[i], cum[i] + road.jr[i]]);
  }
  const width = 0.22;
  const long = rank >= 8; // motorway style
  const dash = long ? 4 : 3;
  const gap = long ? 9 : 6;
  // Lanes are counted from the left edge: first those against the way
  // direction, then those with it.
  if (fw > 0 && bw > 0 && (rank >= 5 || fw + bw >= 3)) {
    dashes(out, xs, ys, -W / 2 + bw * lw, width, dash, gap, MAT.marking, skip, normals);
  }
  for (let k = 1; k < bw; k++) dashes(out, xs, ys, -W / 2 + k * lw, width, dash, gap, MAT.marking, skip, normals);
  for (let k = 1; k < fw; k++) {
    dashes(out, xs, ys, -W / 2 + (bw + k) * lw, width, dash, gap, MAT.marking, skip, normals);
  }
  if (long) {
    dashes(out, xs, ys, -W / 2 + 0.3, width, 1, 0, MAT.marking, skip, normals);
    dashes(out, xs, ys, W / 2 - 0.3, width, 1, 0, MAT.marking, skip, normals);
  }
}

const RANKS = {
  motorway: 9, trunk: 8, primary: 7, secondary: 6, tertiary: 5, unclassified: 4, residential: 4,
  living_street: 3, busway: 3, service: 2,
  motorway_link: 8, trunk_link: 7, primary_link: 6, secondary_link: 5, tertiary_link: 4,
};

// ---------------------------------------------------------------------------
// Polygons
// ---------------------------------------------------------------------------

function signedArea(xs, ys) {
  let a = 0;
  for (let i = 0, j = xs.length - 1; i < xs.length; j = i++) a += xs[j] * ys[i] - xs[i] * ys[j];
  return a / 2;
}

/**
 * Projects rings (flat micro degree arrays) to tile-relative metres.
 * Outer ring counter-clockwise, holes clockwise (seen from above).
 */
function projectRings(rings, proj, ox, oy) {
  return rings.map((flat, ri) => {
    const xs = [];
    const ys = [];
    for (let i = 0; i < flat.length; i += 2) {
      xs.push(proj.x(flat[i + 1]) - ox);
      ys.push(proj.y(flat[i]) - oy);
    }
    const ccw = signedArea(xs, ys) > 0;
    if ((ri === 0) !== ccw) {
      xs.reverse();
      ys.reverse();
    }
    return { xs, ys };
  });
}

/** Triangles of a polygon with holes, counter-clockwise from above. */
function triangulate(rings) {
  const coords = [];
  const holes = [];
  rings.forEach((r, i) => {
    if (i > 0) holes.push(coords.length / 2);
    for (let k = 0; k < r.xs.length; k++) coords.push(r.xs[k], r.ys[k]);
  });
  const idx = earcut(coords, holes.length ? holes : null, 2);
  // Make every triangle counter-clockwise.
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t];
    const b = idx[t + 1];
    const c = idx[t + 2];
    const cross =
      (coords[b * 2] - coords[a * 2]) * (coords[c * 2 + 1] - coords[a * 2 + 1]) -
      (coords[b * 2 + 1] - coords[a * 2 + 1]) * (coords[c * 2] - coords[a * 2]);
    if (cross < 0) {
      idx[t + 1] = c;
      idx[t + 2] = b;
    }
  }
  return { coords, idx };
}

/** A building: walls with window coordinates, and a flat roof. */
export function building(out, b, proj, ox, oy) {
  const rings = projectRings(b.rings, proj, ox, oy);
  const h = b.h;
  const z0 = b.mh || 0;
  const seed = hash2(b.id % 2147483647, 17);
  for (const r of rings) {
    const n = r.xs.length;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const ax = r.xs[i];
      const ay = r.ys[i];
      const bx = r.xs[j];
      const by = r.ys[j];
      const len = Math.hypot(bx - ax, by - ay);
      if (len < 0.05) continue;
      // Outward normal (exterior on the right of the ring direction).
      const nx = (by - ay) / len;
      const ny = -(bx - ax) / len;
      const shade = 0.62 + 0.38 * (0.5 + 0.5 * (nx * LIGHT.x + ny * LIGHT.y));
      // Two counter-clockwise triangles seen from outside.
      out.pushN(ax, ay, z0, 0, len, h, shade, seed);
      out.pushN(bx, by, z0, len, len, h, shade, seed);
      out.pushN(bx, by, h, len, len, h, shade, seed);
      out.pushN(ax, ay, z0, 0, len, h, shade, seed);
      out.pushN(bx, by, h, len, len, h, shade, seed);
      out.pushN(ax, ay, h, 0, len, h, shade, seed);
    }
  }
  const { coords, idx } = triangulate(rings);
  for (let t = 0; t < idx.length; t++) {
    const k = idx[t];
    out.pushN(coords[k * 2], coords[k * 2 + 1], h, 0, 0, h, 1, seed);
  }
}

/** A flat area (park, water, ...). */
export function area(out, a, proj, ox, oy, mat) {
  const rings = projectRings(a.rings, proj, ox, oy);
  if (rings[0].xs.length < 3) return;
  const { coords, idx } = triangulate(rings);
  for (let t = 0; t < idx.length; t++) {
    const k = idx[t];
    out.push3(coords[k * 2], coords[k * 2 + 1], mat);
  }
}

// ---------------------------------------------------------------------------
// A whole tile
// ---------------------------------------------------------------------------

/**
 * Builds all meshes of one tile. Returns
 * { key, origin: [x, y], areas, paths, roads (4 floats a vertex), markings,
 *   buildings, trees,
 *   lanes: [nodeA, nodeB, width, laneWidth, lanes A to B, lanes B to A, ...]
 *          (plain array; lane counts 0 when unknown),
 *   centrelines: [x0, y0, x1, y1, width, laneWidth, ...] car roads in world metres }
 * All but `lanes` are Float32Arrays.
 */
export function buildTileMesh(tile, ty, tx, proj) {
  const b = tileBoundsMicro(ty, tx);
  const ox = proj.x(b.west);
  const oy = proj.y(b.south);
  const P = (flat, i) => [proj.x(flat[i + 1]) - ox, proj.y(flat[i]) - oy];

  const areas = new FloatList(8192);
  for (const a of tile.areas) area(areas, a, proj, ox, oy, MAT[a.k] ?? MAT.grass);

  const paths = new FloatList(8192);
  const roads = new FloatList(16384);
  const markings = new FloatList(8192);
  const lanes = [];
  const centrelines = new FloatList(4096); // car roads in world metres

  // Car roads by layer: curbs of a layer first, then its asphalt, so curbs
  // never cut across a junction.
  const layers = new Map();
  for (const r of tile.roads) {
    const xs = [];
    const ys = [];
    for (let i = 0; i < r.pts.length; i += 2) {
      const [x, y] = P(r.pts, i);
      xs.push(x);
      ys.push(y);
    }
    if (r.k !== 'c') {
      ribbon(paths, xs, ys, r.w, PATH_MAT[r.k] ?? MAT.footway);
      continue;
    }
    const normals = polylineNormals(xs, ys);
    const cum = [0];
    for (let i = 1; i < xs.length; i++) cum.push(cum[i - 1] + Math.hypot(xs[i] - xs[i - 1], ys[i] - ys[i - 1]));
    if (!layers.has(r.y)) layers.set(r.y, []);
    layers.get(r.y).push({ r, xs, ys, normals, cum });
    for (let i = 0; i < r.n.length - 1; i++) {
      lanes.push(r.n[i], r.n[i + 1], r.w, r.lw || r.w, r.fw || 0, r.bw || 0);
      centrelines.pushN(xs[i] + ox, ys[i] + oy, xs[i + 1] + ox, ys[i + 1] + oy, r.w, r.lw || r.w);
    }
  }
  for (const y of [...layers.keys()].sort((a, b2) => a - b2)) {
    const list = layers.get(y);
    for (const { r, xs, ys, normals, cum } of list) {
      ribbon(roads, xs, ys, r.w + 2 * WORLD.curbWidth, MAT.curb, { normals, cum });
    }
    for (const { r, xs, ys, normals, cum } of list) {
      ribbon(roads, xs, ys, r.w, MAT.road, { normals, cum });
    }
    for (const { r, xs, ys, normals, cum } of list) roadMarkings(markings, r, xs, ys, cum, normals);
  }

  const buildings = new FloatList(32768);
  for (const bd of tile.buildings) building(buildings, bd, proj, ox, oy);

  const trees = new FloatList(4096);
  for (let i = 0; i < tile.trees.length; i += 3) {
    const x = proj.x(tile.trees[i + 1]) - ox;
    const y = proj.y(tile.trees[i]) - oy;
    const h = tile.trees[i + 2] / 10;
    const seed = hash2(tile.trees[i], tile.trees[i + 1]);
    // Two triangles: corners (-1,0) (1,0) (1,1) and (-1,0) (1,1) (-1,1).
    trees.pushN(x, y, -1, 0, h, seed, x, y, 1, 0, h, seed, x, y, 1, 1, h, seed);
    trees.pushN(x, y, -1, 0, h, seed, x, y, 1, 1, h, seed, x, y, -1, 1, h, seed);
  }

  return {
    key: tile.key,
    origin: [ox, oy],
    areas: areas.done(),
    paths: paths.done(),
    roads: roads.done(),
    markings: markings.done(),
    buildings: buildings.done(),
    trees: trees.done(),
    lanes,
    centrelines: centrelines.done(),
  };
}
