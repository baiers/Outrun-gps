// Dev tool: converts a raw OSRM response into assets/demo-route.json.
//
// 1. Download a route (the URL used for the bundled demo route):
//    curl -o raw.json "https://routing.openstreetmap.de/routed-car/route/v1/driving/10.386900,55.400950;10.374290,55.377140?overview=full&geometries=geojson&steps=true&annotations=nodes"
// 2. node tools/make-demo-route.mjs raw.json assets/demo-route.json
import { readFileSync, writeFileSync } from 'node:fs';
import { normalizeOsrm } from '../js/routing.js';

const [input, output] = process.argv.slice(2);
if (!input || !output) {
  console.error('usage: node tools/make-demo-route.mjs <osrm.json> <out.json>');
  process.exit(1);
}
const route = normalizeOsrm(JSON.parse(readFileSync(input, 'utf8')));
route.name = 'Demo: Odense Banegård til Odense Zoo';
writeFileSync(output, JSON.stringify(route));
console.log(`wrote ${output}: ${Math.round(route.distance)} m, ${route.steps.length} steps, ${route.geometry.length} points`);
