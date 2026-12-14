/*
 * hud.js
 * ------
 * The heads-up display on top of the road: turn instruction (top left),
 * ETA (top right), speedometer with a segment bar (bottom left), status
 * badges (top right, under the ETA)
 * and the buttons that appear on the home screen or when you tap during
 * navigation.
 *
 * It is plain HTML (see index.html) so the text is sharp and readable.
 * update() is called every frame, but it only touches the page when a value
 * actually changed, which keeps it cheap.
 */

import { paintIcon } from './sprites.js';
import { formatClock, formatDistance, formatDuration, formatSpeed } from './utils.js';

const $ = (id) => document.getElementById(id);

// Speed bar under the speedometer: this many segments, full at REV_FULL km/h.
const REV_SEGMENTS = 16;
const REV_FULL = 130;

/** Lit segments of the speed bar for a speed in m/s (null = unknown). */
export function revSegmentsLit(speed) {
  if (speed == null || !(speed > 0)) return 0;
  return Math.min(REV_SEGMENTS, Math.round(((speed * 3.6) / REV_FULL) * REV_SEGMENTS));
}

export class Hud {
  constructor() {
    this.el = {
      root: $('hud'),
      instr: $('hud-instr'),
      icon: $('hud-icon'),
      exit: $('hud-exit'),
      distValue: $('hud-dist-value'),
      distUnit: $('hud-dist-unit'),
      street: $('hud-street'),
      eta: $('hud-eta'),
      etaMain: $('hud-eta-main'),
      etaSub: $('hud-eta-sub'),
      gear: $('hud-gear'),
      gearIcon: $('hud-gear-icon'),
      navGearIcon: $('nav-gear-icon'),
      badges: $('hud-badges'),
      speedValue: $('hud-speed-value'),
      speedUnit: $('hud-speed-unit'),
      revbar: $('hud-revbar'),
      fps: $('hud-fps'),
      home: $('hud-home'),
      controls: $('hud-controls'),
    };
    this.cache = new Map();
    this.accent = '#ffcc00';
    this.iconName = '';
    // The speed bar: REV_SEGMENTS segments, the last ones yellow and red.
    this.revSegments = [];
    for (let i = 0; i < REV_SEGMENTS; i++) {
      const seg = document.createElement('i');
      if (i >= REV_SEGMENTS * 0.6) seg.classList.add(i >= REV_SEGMENTS * 0.85 ? 'high' : 'mid');
      this.revSegments.push(seg);
    }
    this.el.revbar.replaceChildren(...this.revSegments);
  }

  /** Re-colours the pixel icons for a new theme. */
  setTheme(theme) {
    this.accent = theme.accent;
    paintIcon(this.el.gearIcon, 'gear', theme.accent, 4);
    paintIcon(this.el.navGearIcon, 'gear', theme.accent, 4);
    if (this.iconName) paintIcon(this.el.icon, this.iconName, this.accent, 4);
  }

  /** Sets a property only when it differs from last time. */
  set(key, apply, value) {
    if (this.cache.get(key) === value) return;
    this.cache.set(key, value);
    apply(value);
  }

  show(key, element, visible) {
    this.set(`show:${key}`, (v) => { element.hidden = !v; }, !!visible);
  }

  setVisible(visible) {
    this.show('root', this.el.root, visible);
  }

  update(model) {
    const el = this.el;
    const units = model.units;

    // --- turn instruction ---
    const ins = model.instruction;
    this.show('instr', el.instr, !!ins);
    if (ins) {
      if (ins.icon !== this.iconName) {
        this.iconName = ins.icon;
        paintIcon(el.icon, ins.icon, this.accent, 4);
      }
      const d = ins.distance == null ? null : formatDistance(ins.distance, units);
      this.set('distValue', (v) => { el.distValue.textContent = v; }, d ? d.value : '');
      this.set('distUnit', (v) => { el.distUnit.textContent = v; }, d ? d.unit : '');
      this.set('street', (v) => { el.street.textContent = v; }, ins.text || '');
      this.set('exit', (v) => { el.exit.textContent = v; el.exit.hidden = !v; }, ins.exit ? String(ins.exit) : '');
      this.set('blink', (v) => el.instr.classList.toggle('blink', v), !!ins.blink);
    }

    // --- ETA ---
    const eta = model.eta;
    this.show('eta', el.eta, !!eta);
    if (eta) {
      this.set('etaMain', (v) => { el.etaMain.textContent = v; }, formatDuration(eta.remainingSeconds));
      const dist = formatDistance(eta.remainingMetres, units);
      const sub = `${dist.value} ${dist.unit} · ${formatClock(eta.arrival)}`;
      this.set('etaSub', (v) => { el.etaSub.textContent = v; }, sub);
    }

    // --- speed ---
    const sp = formatSpeed(model.speed, units);
    this.set('speedValue', (v) => { el.speedValue.textContent = v; }, model.speed == null ? '--' : sp.value);
    this.set('speedUnit', (v) => { el.speedUnit.textContent = v; }, sp.unit);
    const lit = revSegmentsLit(model.speed);
    this.set('rev', (n) => this.revSegments.forEach((seg, i) => seg.classList.toggle('on', i < n)), lit);

    // --- badges ---
    const badgeKey = model.badges.map((b) => `${b.kind}:${b.pulse ? 1 : 0}:${b.text}`).join('|');
    this.set('badges', () => {
      el.badges.replaceChildren(
        ...model.badges.map((b) => {
          const span = document.createElement('span');
          span.className = `badge${b.kind === 'warn' ? ' warn' : ''}${b.pulse ? ' pulse' : ''}`;
          span.textContent = b.text;
          return span;
        }),
      );
    }, badgeKey);

    // --- buttons and extras ---
    this.show('gear', el.gear, model.showGear && !eta);
    this.show('home', el.home, model.showHomeButton);
    this.show('controls', el.controls, model.controlsVisible);
    this.show('fps', el.fps, model.fps != null);
    if (model.fps != null) {
      const text = `${Math.round(model.fps)} FPS${model.diagnostics ? ` · ${model.diagnostics}` : ''}`;
      this.set('fpsText', (v) => { el.fps.textContent = v; }, text);
    }
  }
}
