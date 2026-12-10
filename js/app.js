/*
 * app.js (milestone 1 preview)
 * Boots the visual core: road, sun, car and a HUD with sample data.
 * Navigation, GPS and screens arrive in milestone 2.
 */

import { RENDER, THEMES } from './config.js';
import { Renderer } from './renderer.js';
import { Hud } from './hud.js';
import { SyntheticCurveSource } from './road.js';
import { createStore } from './state.js';

const store = createStore();
const settings = store.loadSettings();
const params = new URLSearchParams(location.search);
const themeName = THEMES[params.get('theme')] ? params.get('theme') : settings.theme;
const theme = THEMES[themeName];

function applyTheme() {
  const root = document.documentElement.style;
  root.setProperty('--accent', theme.accent);
  root.setProperty('--text', theme.text);
  root.setProperty('--panel', theme.panel);
  root.setProperty('--sky-top', theme.sky[0]);
  root.setProperty('--sky-mid', theme.sky[1]);
  root.setProperty('--sky-bottom', theme.sky[2]);
}

const renderer = new Renderer(document.getElementById('scene'), document.getElementById('car'));
renderer.setTheme(themeName, theme);
const hud = new Hud();
hud.setTheme(theme);
applyTheme();

const source = new SyntheticCurveSource();
let position = Number(params.get('pos') || 0);
let last = performance.now();
let time = 0;
const speed = 13.9;

window.addEventListener('resize', () => renderer.resize());

function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  time += dt;
  position += speed * dt;
  const wobble = Math.sin((time / RENDER.wobblePeriod) * Math.PI * 2) * RENDER.wobbleAmplitude;
  renderer.draw({ position, source, goalSegment: -1 }, { wobble, braking: false }, dt);
  const toTurn = 280 - ((position * 1) % 280);
  hud.update({
    units: settings.units,
    instruction: { icon: 'right', distance: toTurn, text: 'Drej til højre ad Ringgade', exit: null, blink: toTurn < 50 },
    eta: { remainingSeconds: 720, remainingMetres: 4200, arrival: new Date(Date.now() + 720000) },
    speed,
    badges: [],
    fps: null,
    showGear: false,
    showHomeButton: false,
    controlsVisible: false,
  });
  requestAnimationFrame(frame);
}

document.fonts.ready.then(() => {
  document.getElementById('screen-splash').hidden = true;
  hud.setVisible(true);
  requestAnimationFrame(frame);
});
