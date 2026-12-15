/*
 * world/tiles.js
 * --------------
 * The map is downloaded in fixed tiles on a degree grid (WORLD.tileLat x
 * WORLD.tileLon, about 550 x 500 m in Denmark). A fixed grid means a street
 * you drive every day is downloaded once and then comes from the cache.
 *
 * This file only does grid arithmetic: which tile a point is in, a tile's
 * bounds, and which tiles are needed along a route or around the car.
 * It has no side effects and runs both in the page and in the worker.
 */

import { WORLD } from '../config.js';

const LAT = WORLD.tileLat;
const LON = WORLD.tileLon;
const M_PER_DEG_LAT = 111320;

/** Tile key, e.g. "11135:1570". */
export function tileKey(ty, tx) {
  return `${ty}:${tx}`;
}

export function parseKey(key) {
  const [ty, tx] = key.split(':').map(Number);
  return { ty, tx };
}

/** The tile that contains a point. */
export function tileOf(lat, lon) {
  return { ty: Math.floor(lat / LAT), tx: Math.floor(lon / LON) };
}

/** Bounds of a tile in degrees. */
export function tileBounds(ty, tx) {
  return { south: ty * LAT, west: tx * LON, north: (ty + 1) * LAT, east: (tx + 1) * LON };
}

/**
 * The bounds to ask the map server for, for a set of tiles: tiles side by
 * side in a row of the grid become one box, so a request along a road has
 * a few boxes instead of one per tile.
 */
export function tileBoxes(keys) {
  const rows = new Map();
  for (const key of new Set(keys)) {
    const { ty, tx } = parseKey(key);
    if (!rows.has(ty)) rows.set(ty, []);
    rows.get(ty).push(tx);
  }
  const out = [];
  for (const [ty, txs] of rows) {
    txs.sort((a, b) => a - b);
    let start = txs[0];
    for (let i = 1; i <= txs.length; i++) {
      if (i < txs.length && txs[i] === txs[i - 1] + 1) continue;
      const first = tileBounds(ty, start);
      out.push({ ...first, east: tileBounds(ty, txs[i - 1]).east });
      start = txs[i];
    }
  }
  return out;
}

/** Centre of a tile. */
export function tileCentre(ty, tx) {
  return { lat: (ty + 0.5) * LAT, lon: (tx + 0.5) * LON };
}

/** Bounds in micro degrees (the integer unit the tile data is stored in). */
export function tileBoundsMicro(ty, tx) {
  const b = tileBounds(ty, tx);
  return {
    south: Math.round(b.south * 1e6),
    west: Math.round(b.west * 1e6),
    north: Math.round(b.north * 1e6),
    east: Math.round(b.east * 1e6),
  };
}

/**
 * Tiles touched by a circle around a point (approximated by its bounding
 * box, which is fine at tile scale). Returns [{ key, ty, tx }].
 */
export function tilesAround(lat, lon, radius) {
  const dLat = radius / M_PER_DEG_LAT;
  const dLon = radius / (M_PER_DEG_LAT * Math.cos((lat * Math.PI) / 180));
  const a = tileOf(lat - dLat, lon - dLon);
  const b = tileOf(lat + dLat, lon + dLon);
  const out = [];
  for (let ty = a.ty; ty <= b.ty; ty++) {
    for (let tx = a.tx; tx <= b.tx; tx++) out.push({ key: tileKey(ty, tx), ty, tx });
  }
  return out;
}

/**
 * Tiles near the route between two distances along it, ordered by how soon
 * the car gets there. `route` is a prepared route (routing.js): it needs
 * pointAt(along) -> { lat, lon } and length.
 * Returns [{ key, ty, tx, along }] where `along` is the first distance along
 * the route at which the tile is needed.
 */
export function tilesAlongRoute(route, fromAlong, toAlong, buffer = WORLD.corridorMetres) {
  const from = Math.max(0, fromAlong);
  const to = Math.min(route.length, toAlong);
  const found = new Map();
  // Sample often enough that no tile between two samples is skipped.
  const step = Math.max(20, Math.min(buffer, 120));
  for (let s = from; ; s += step) {
    const along = Math.min(s, to);
    const p = route.pointAt(along);
    for (const t of tilesAround(p.lat, p.lon, buffer)) {
      if (!found.has(t.key)) found.set(t.key, { ...t, along });
    }
    if (along >= to) break;
  }
  return [...found.values()].sort((a, b) => a.along - b.along);
}

/** Distance in metres from a point to the nearest edge of a tile (0 inside). */
export function distanceToTile(lat, lon, ty, tx) {
  const b = tileBounds(ty, tx);
  const dLat = lat < b.south ? b.south - lat : lat > b.north ? lat - b.north : 0;
  const dLon = lon < b.west ? b.west - lon : lon > b.east ? lon - b.east : 0;
  const kx = M_PER_DEG_LAT * Math.cos((lat * Math.PI) / 180);
  return Math.hypot(dLat * M_PER_DEG_LAT, dLon * kx);
}
