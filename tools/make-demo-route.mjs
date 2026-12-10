// Dev tool: converts a raw OSRM response into assets/demo-route.json.
//
// 1. Download a route (the URL used for the bundled demo route):
//    curl -o raw.json "https://routing.openstreetmap.de/routed-car/route/v1/driving/12.567300,55.675600;12.516000,55.662700?overview=full&geometries=geojson&steps=true&annotations=nodes"
// 2. node tools/make-demo-route.mjs raw.json assets/demo-route.json
import { readFileSync, writeFileSync } from 'node:fs';
import { normalizeOsrm } from '../js/routing.js';

const [input, output] = process.argv.slice(2);
if (!input || !output) {
  console.error('usage: node tools/make-demo-route.mjs <osrm.json> <out.json>');
  process.exit(1);
}
const route = normalizeOsrm(JSON.parse(readFileSync(input, 'utf8')));
route.name = 'Demo: Rådhuspladsen til Valby';
writeFileSync(output, JSON.stringify(route));
console.log(`wrote ${output}: ${Math.round(route.distance)} m, ${route.steps.length} steps, ${route.geometry.length} points`);
