/*
 * geocode.js
 * ----------
 * Address search ("geocoding"): text in, a list of places out.
 *
 * Uses Photon (photon.komoot.io), which is built on OpenStreetMap data and,
 * unlike Nominatim, allows search-as-you-type. Results are biased towards
 * where you are, cached for 24 hours and requests are rate limited to one
 * per second.
 */

import { API, STORAGE_KEYS } from './config.js';
import { createRateLimiter, createStorage, fetchJson, log } from './utils.js';

const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const CACHE_MAX_ENTRIES = 50;

const limiter = createRateLimiter(API.geocodeMinIntervalMs);

/** Builds the Photon URL. `near` ({lat, lon}) ranks nearby places first. */
export function buildSearchUrl(query, near) {
  const params = new URLSearchParams({ q: query, limit: '7' });
  if (near && Number.isFinite(near.lat)) {
    params.set('lat', near.lat.toFixed(3));
    params.set('lon', near.lon.toFixed(3));
  }
  return `${API.geocodeBase}/api/?${params}`;
}

/**
 * Turns one Photon result (a GeoJSON feature) into
 * { title, subtitle, lat, lon }, e.g.
 *   title "Søndre Ringgade 12", subtitle "8000 Aarhus C, Danmark".
 */
export function formatPlace(feature) {
  const p = feature.properties || {};
  const [lon, lat] = feature.geometry.coordinates;
  const streetLine = [p.street, p.housenumber].filter(Boolean).join(' ');
  const cityLine = [p.postcode, p.city || p.locality || p.district].filter(Boolean).join(' ');
  let title = p.name || streetLine || cityLine || p.country || 'Ukendt sted';
  const parts = [];
  if (p.name && streetLine && p.name !== streetLine) parts.push(streetLine);
  if (cityLine && cityLine !== title) parts.push(cityLine);
  if (p.country && p.country !== title) parts.push(p.country);
  return { title, subtitle: parts.join(', '), lat, lon };
}

/** Removes duplicates (same title and almost the same position). */
function dedupe(places) {
  const out = [];
  for (const pl of places) {
    const dup = out.some(
      (o) => o.title === pl.title && o.subtitle === pl.subtitle && Math.abs(o.lat - pl.lat) < 0.001 && Math.abs(o.lon - pl.lon) < 0.001,
    );
    if (!dup) out.push(pl);
  }
  return out;
}

export function createGeocoder(storage = createStorage()) {
  const prefix = STORAGE_KEYS.geocodeCachePrefix;

  function cacheKey(query, near) {
    const q = query.trim().toLowerCase().replace(/\s+/g, ' ');
    const where = near ? `${near.lat.toFixed(1)},${near.lon.toFixed(1)}` : 'x';
    return `${prefix}${where}:${q}`;
  }

  function pruneCache() {
    const keys = storage.keys(prefix);
    if (keys.length <= CACHE_MAX_ENTRIES) return;
    const entries = keys.map((k) => ({ k, at: (storage.get(k) || {}).at || 0 })).sort((a, b) => a.at - b.at);
    for (const e of entries.slice(0, keys.length - CACHE_MAX_ENTRIES)) storage.remove(e.k);
  }

  return {
    /**
     * Searches for `query`. Resolves to { places, fromCache, stale }.
     * Throws (with err.kind) only when the network fails and nothing is cached.
     */
    async search(query, { near = null, signal } = {}) {
      const q = query.trim();
      if (q.length < 2) return { places: [], fromCache: false, stale: false };
      const key = cacheKey(q, near);
      const cached = storage.get(key);
      if (cached && Date.now() - cached.at < CACHE_TTL_MS) {
        return { places: cached.places, fromCache: true, stale: false };
      }
      try {
        await limiter.wait();
        if (signal && signal.aborted) {
          const e = new Error('cancelled');
          e.kind = 'cancelled';
          throw e;
        }
        const json = await fetchJson(buildSearchUrl(q, near), { timeoutMs: API.timeoutMs, signal });
        const places = dedupe((json.features || []).filter((f) => f.geometry && f.geometry.coordinates).map(formatPlace));
        storage.set(key, { at: Date.now(), places });
        pruneCache();
        return { places, fromCache: false, stale: false };
      } catch (err) {
        if (err.kind !== 'cancelled') log.warn('search failed', err.kind || err.message);
        // Offline: an old answer is better than none.
        if (cached && err.kind !== 'cancelled') return { places: cached.places, fromCache: true, stale: true };
        throw err;
      }
    },
  };
}
