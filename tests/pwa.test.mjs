import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { APP_VERSION } from '../js/config.js';
import { ROOT, readJson } from './helpers.mjs';

const sw = readFileSync(join(ROOT, 'sw.js'), 'utf8');

test('service worker version matches APP_VERSION', () => {
  const m = sw.match(/const VERSION = '([^']+)'/);
  assert.ok(m, 'VERSION not found in sw.js');
  assert.equal(m[1], APP_VERSION);
});

test('every precached file exists, and every app file is precached', () => {
  const list = [...sw.matchAll(/^\s*'([^']+)',$/gm)].map((m) => m[1]).filter((f) => f !== './');
  for (const f of list) assert.ok(existsSync(join(ROOT, f)), `missing ${f}`);
  for (const f of readdirSync(join(ROOT, 'js'))) assert.ok(list.includes(`js/${f}`), `js/${f} not precached`);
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
  const files = ['index.html', ...readdirSync(join(ROOT, 'js')).map((f) => `js/${f}`)];
  for (const f of files) {
    const src = readFileSync(join(ROOT, f), 'utf8');
    assert.ok(!/AudioContext|<audio|new Audio\(/.test(src), `${f} uses audio`);
  }
});
