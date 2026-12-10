import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { APP_VERSION } from '../js/config.js';
import { ROOT, readJson } from './helpers.mjs';

const sw = readFileSync(join(ROOT, 'sw.js'), 'utf8');

/** Every file under js/, as 'js/...' paths (sub folders included). */
function jsFiles(dir = 'js') {
  return readdirSync(join(ROOT, dir)).flatMap((f) => {
    const rel = `${dir}/${f}`;
    return statSync(join(ROOT, rel)).isDirectory() ? jsFiles(rel) : [rel];
  });
}

test('service worker version matches APP_VERSION', () => {
  const m = sw.match(/const VERSION = '([^']+)'/);
  assert.ok(m, 'VERSION not found in sw.js');
  assert.equal(m[1], APP_VERSION);
});

test('every precached file exists, and every app file is precached', () => {
  const list = [...sw.matchAll(/^\s*'([^']+)',$/gm)].map((m) => m[1]).filter((f) => f !== './');
  for (const f of list) assert.ok(existsSync(join(ROOT, f)), `missing ${f}`);
  for (const f of jsFiles()) assert.ok(list.includes(f), `${f} not precached`);
  assert.ok(list.includes('assets/demo-world.json'), 'demo world not precached');
});

test('manifest is installable on a GitHub Pages sub path', () => {
  const m = readJson('manifest.json');
  assert.equal(m.start_url, './');
  assert.equal(m.scope, './');
  assert.equal(m.display, 'fullscreen');
  assert.equal(m.orientation, 'landscape');
  for (const icon of m.icons) assert.ok(existsSync(join(ROOT, icon.src)), `missing ${icon.src}`);
  assert.ok(m.icons.some((i) => i.sizes === '512x512' && i.purpose === 'maskable'));
});

test('no audio anywhere (spec: the car stereo does the sound)', () => {
  const files = ['index.html', ...jsFiles()];
  for (const f of files) {
    const src = readFileSync(join(ROOT, f), 'utf8');
    assert.ok(!/AudioContext|<audio|new Audio\(/.test(src), `${f} uses audio`);
  }
});
