#!/usr/bin/env node
/*
 * trip.mjs
 * --------
 * Looks at a drive recorded with Settings → Optag ture (js/recorder.js).
 *
 *   node tools/trip.mjs report FILE            what went wrong (Danish)
 *   node tools/trip.mjs json FILE              the same analysis as JSON
 *
 * FILE is the outrun-tur-*.json.gz the app saved (or the unzipped .json).
 */

import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { analyse, loadTrip, report } from './trip-analyse.mjs';

export function readTrip(file) {
  let buf = readFileSync(file);
  if (buf[0] === 0x1f && buf[1] === 0x8b) buf = gunzipSync(buf);
  return loadTrip(JSON.parse(buf.toString('utf8')));
}

const [cmd, file] = process.argv.slice(2);
if (!cmd || !file) {
  console.log('usage: node tools/trip.mjs report|json FILE');
  process.exit(1);
}
const trip = readTrip(file);
if (cmd === 'report') console.log(report(trip));
else if (cmd === 'json') console.log(JSON.stringify(analyse(trip), null, 1));
else {
  console.log(`unknown command ${cmd}`);
  process.exit(1);
}
