// Dev tool: builds assets/demo-world.json, the map tiles along the bundled
// demo route, so demo mode and the start screen work offline.
//
// Input: raw OSM JSON files (Overpass `out body; >; out skel qt;` output or
// OSM API map.json), one or more, covering the tiles along the demo route.
// The tool merges them, keeps the tiles within WORLD.corridorMetres of the
// route and writes them in the same format the app caches downloaded tiles.
//
//   node tools/make-demo-world.mjs assets/demo-route.json out.json raw1.json raw2.json ...
import { readFileSync, writeFileSync } from 'node:fs';
import { prepareRoute } from '../js/routing.js';
import { parseOsm } from '../js/world/osm.js';
import { tilesAlongRoute } from '../js/world/tiles.js';
import { WORLD } from '../js/config.js';

const [routeFile, output, ...inputs] = process.argv.slice(2);
if (!routeFile || !output || !inputs.length) {
  console.error('usage: node tools/make-demo-world.mjs <route.json> <out.json> <osm.json>...');
  process.exit(1);
}
const route = prepareRoute(JSON.parse(readFileSync(routeFile, 'utf8')));
const tiles = tilesAlongRoute(route, 0, route.length, 200);

const seen = new Set();
const elements = [];
for (const file of inputs) {
  for (const e of JSON.parse(readFileSync(file, 'utf8')).elements) {
    const id = e.type + e.id;
    if (seen.has(id)) continue;
    seen.add(id);
    elements.push(e);
  }
}
const parsed = parseOsm(elements, tiles);
const out = { v: WORLD.dataVersion, tiles: Object.fromEntries(parsed) };
writeFileSync(output, JSON.stringify(out));
let b = 0;
let t = 0;
for (const d of parsed.values()) {
  b += d.buildings.length;
  t += d.trees.length / 3;
}
console.log(`wrote ${output}: ${parsed.size} tiles, ${b} buildings, ${t} trees`);
