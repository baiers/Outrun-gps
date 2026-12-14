/*
 * screens.js
 * ----------
 * The HTML screens on top of the road: splash, GPS permission, search,
 * route confirmation (with a neon overview map), settings, the stop
 * dialog, the arrival celebration, the crash screen and small toasts.
 *
 * This file only shows things and reports button presses. What happens
 * next is decided in app.js through the `handlers` object.
 */

import { APP_VERSION, THEMES } from './config.js';
import { formatClock, formatDistance, formatDuration, makeLocalProjection } from './utils.js';

const $ = (id) => document.getElementById(id);

const SCREEN_IDS = {
  splash: 'screen-splash',
  permission: 'screen-permission',
  denied: 'screen-denied',
  search: 'screen-search',
  confirm: 'screen-confirm',
  settings: 'screen-settings',
  stop: 'screen-stop',
  arrived: 'screen-arrived',
  error: 'screen-error',
};

export class Screens {
  constructor(handlers) {
    this.h = handlers;
    this.current = 'splash';
    this.toastTimer = null;
    this.accent = '#ffcc00';
    this.wire();
  }

  /** Connects every button to its handler. */
  wire() {
    const h = this.h;
    const click = (id, fn) => $(id).addEventListener('click', (e) => {
      e.stopPropagation();
      fn();
    });
    click('btn-grant', () => h.onGrant());
    click('btn-demo-from-permission', () => h.onDemo());
    click('btn-demo-from-denied', () => h.onDemo());
    click('btn-retry-permission', () => h.onGrant());
    click('btn-set-destination', () => h.onSetDestination());
    click('hud-gear', () => h.onOpenSettings());
    click('btn-nav-settings', () => h.onOpenSettings());
    click('btn-stop', () => h.onStopPressed());
    click('btn-search-back', () => h.onSearchBack());
    click('btn-start', () => h.onStart());
    click('btn-confirm-back', () => h.onConfirmBack());
    click('btn-settings-back', () => h.onSettingsBack());
    click('btn-clear-cache', () => h.onClearCache());
    click('btn-record-save', () => h.onRecordSave());
    click('btn-record-clear', () => h.onRecordClear());
    click('btn-stop-yes', () => h.onStopYes());
    click('btn-stop-no', () => h.onStopNo());
    click('btn-arrived-ok', () => h.onArrivedOk());
    click('btn-restart', () => h.onRestart());

    const input = $('search-input');
    input.addEventListener('input', () => h.onSearchInput(input.value));
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        h.onSearchInput(input.value, true);
      }
    });

    // Settings: segmented buttons report their data-value.
    const seg = (id, key, parse) => {
      $(id).addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-value]');
        if (btn) h.onSettingChange(key, parse(btn.dataset.value));
      });
    };
    seg('set-theme', 'theme', String);
    seg('set-camera', 'camera', String);
    seg('set-route', 'routeStyle', String);
    seg('set-curbs', 'curbs', String);
    seg('set-turns', 'turnSource', String);
    seg('set-units', 'units', String);
    seg('set-fps', 'fps', Number);
    seg('set-showfps', 'showFps', (v) => v === 'true');
    seg('set-demo', 'demo', (v) => v === 'true');
    seg('set-record', 'record', (v) => v === 'true');

    // Theme buttons with a colour swatch each.
    $('set-theme').replaceChildren(
      ...Object.entries(THEMES).map(([key, t]) => {
        const b = document.createElement('button');
        b.className = 'btn';
        b.type = 'button';
        b.dataset.value = key;
        const sw = document.createElement('span');
        sw.className = 'swatch';
        sw.style.background = `linear-gradient(${t.sky[0]}, ${t.sky[1]}, ${t.sky[2]})`;
        b.append(sw, t.label);
        return b;
      }),
    );
  }

  setAccent(accent) {
    this.accent = accent;
  }

  /** Shows one screen (or none with null) and hides the rest. */
  show(name) {
    this.current = name;
    for (const [key, id] of Object.entries(SCREEN_IDS)) {
      if (key === 'stop') continue; // the stop dialog is an overlay, see showStop
      $(id).hidden = key !== name;
    }
    if (name !== 'arrived') this.stopConfetti();
    if (name !== 'stop') $('screen-stop').hidden = true;
  }

  showStop(visible) {
    $('screen-stop').hidden = !visible;
  }

  // -------------------------------------------------------------------------
  // Search
  // -------------------------------------------------------------------------

  openSearch(history) {
    this.show('search');
    const input = $('search-input');
    input.value = '';
    this.setSearchStatus('');
    this.setSearchResults(history, history.length ? 'Seneste' : '');
    // Focusing opens the keyboard straight away.
    setTimeout(() => input.focus(), 50);
  }

  setSearchStatus(text) {
    $('search-status').textContent = text;
  }

  /** Renders places as buttons. `label` is a heading such as "Seneste". */
  setSearchResults(places, label = '') {
    const list = $('search-results');
    const items = [];
    if (label) {
      const li = document.createElement('li');
      li.className = 'list-label';
      li.textContent = label.toUpperCase();
      items.push(li);
    }
    for (const place of places) {
      const li = document.createElement('li');
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'result';
      const t = document.createElement('span');
      t.className = 'result-title';
      t.textContent = place.title;
      const s = document.createElement('span');
      s.className = 'result-sub';
      s.textContent = place.subtitle || '';
      btn.append(t, s);
      btn.addEventListener('click', () => {
        $('search-input').blur();
        this.h.onPickPlace(place);
      });
      li.append(btn);
      items.push(li);
    }
    list.replaceChildren(...items);
  }

  // -------------------------------------------------------------------------
  // Confirm route
  // -------------------------------------------------------------------------

  /**
   * state: { destination, status: 'loading'|'ready'|'error', prepared, message, units }
   */
  setConfirm(state) {
    this.show('confirm');
    const d = state.destination;
    $('confirm-title').textContent = d.title;
    $('confirm-sub').textContent = d.subtitle || '';
    const start = $('btn-start');
    const status = $('confirm-status');
    const stats = $('confirm-stats');
    if (state.status === 'ready') {
      const r = state.prepared.route;
      const dist = formatDistance(r.distance, state.units);
      stats.textContent = `${dist.value} ${dist.unit} · ${formatDuration(r.duration)}`;
      status.textContent = `Ankomst ca. ${formatClock(new Date(Date.now() + r.duration * 1000))}`;
      start.disabled = false;
    } else {
      stats.textContent = '';
      status.textContent = state.status === 'loading' ? 'BEREGNER RUTE...' : state.message || 'Kunne ikke beregne rute';
      start.disabled = true;
    }
    start.textContent = state.status === 'error' ? 'Prøv igen' : 'Start navigation';
    if (state.status === 'error') start.disabled = false;
    // Wait one frame so the canvas has its final size.
    requestAnimationFrame(() => this.drawRouteMap(state.status === 'ready' ? state.prepared : null, d));
  }

  /** Draws the route as a glowing neon line on a grid. */
  drawRouteMap(prepared, destination) {
    const canvas = $('route-map');
    const dpr = window.devicePixelRatio || 1;
    const w = Math.max(1, Math.round(canvas.clientWidth * dpr));
    const h = Math.max(1, Math.round(canvas.clientHeight * dpr));
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#05000a';
    ctx.fillRect(0, 0, w, h);

    // Grid
    const step = Math.round(24 * dpr);
    ctx.strokeStyle = this.accent;
    ctx.globalAlpha = 0.12;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 0.5; x < w; x += step) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
    }
    for (let y = 0.5; y < h; y += step) {
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
    }
    ctx.stroke();
    ctx.globalAlpha = 1;
    if (!prepared) return;

    // Fit the route into the canvas (flat projection around the start).
    const pts = prepared.pts;
    const proj = makeLocalProjection(pts[0]);
    const xy = pts.map((p) => proj.toXY(p.lat, p.lon));
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const p of xy) {
      minX = Math.min(minX, p.x);
      maxX = Math.max(maxX, p.x);
      minY = Math.min(minY, p.y);
      maxY = Math.max(maxY, p.y);
    }
    const pad = 24 * dpr;
    const scale = Math.min((w - 2 * pad) / Math.max(1, maxX - minX), (h - 2 * pad) / Math.max(1, maxY - minY));
    const ox = (w - (maxX - minX) * scale) / 2;
    const oy = (h - (maxY - minY) * scale) / 2;
    const sx = (p) => ox + (p.x - minX) * scale;
    const sy = (p) => h - (oy + (p.y - minY) * scale);

    const path = () => {
      ctx.beginPath();
      xy.forEach((p, i) => (i ? ctx.lineTo(sx(p), sy(p)) : ctx.moveTo(sx(p), sy(p))));
    };
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.strokeStyle = this.accent;
    ctx.globalAlpha = 0.25;
    ctx.lineWidth = 10 * dpr;
    path();
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.lineWidth = 3 * dpr;
    path();
    ctx.stroke();

    // Start (you) and destination markers.
    const start = xy[0];
    const end = xy[xy.length - 1];
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(sx(start) - 5 * dpr, sy(start) - 5 * dpr, 10 * dpr, 10 * dpr);
    const c = 4 * dpr;
    for (let i = 0; i < 4; i++) {
      for (let j = 0; j < 4; j++) {
        ctx.fillStyle = (i + j) % 2 ? '#000000' : '#ffffff';
        ctx.fillRect(sx(end) - 2 * c + i * c, sy(end) - 2 * c + j * c, c, c);
      }
    }
  }

  // -------------------------------------------------------------------------
  // Settings
  // -------------------------------------------------------------------------

  /** How much the trip recorder holds (ms); none hides Gem and Slet. */
  showRecorded(ms) {
    const minutes = Math.round(ms / 60000);
    $('record-amount').textContent = ms > 0 ? (minutes >= 60 ? `${Math.floor(minutes / 60)} t ${minutes % 60} min` : `${Math.max(1, minutes)} min`) : 'Intet optaget';
    $('btn-record-save').disabled = !(ms > 0);
    $('btn-record-clear').disabled = !(ms > 0);
  }

  renderSettings(settings) {
    const mark = (id, value) => {
      for (const b of $(id).querySelectorAll('button[data-value]')) {
        b.setAttribute('aria-pressed', String(b.dataset.value === String(value)));
      }
    };
    mark('set-theme', settings.theme);
    mark('set-camera', settings.camera);
    mark('set-route', settings.routeStyle);
    mark('set-curbs', settings.curbs);
    mark('set-turns', settings.turnSource);
    mark('set-units', settings.units);
    mark('set-fps', settings.fps);
    mark('set-showfps', settings.showFps);
    mark('set-demo', settings.demo);
    mark('set-record', settings.record);
    const about = $('about');
    about.replaceChildren();
    const lines = [
      `OUTRUN GPS v${APP_VERSION}`,
      'Kortdata og ruter: © OpenStreetMap-bidragydere (ODbL).',
      'Ruteberegning: FOSSGIS OSRM. Adressesøgning: Photon af Komoot.',
      '3D-verden: OpenStreetMap-data via Overpass API. Bygningshøjder er ofte anslået.',
      'Skrifttype: Press Start 2P af CodeMan38 (SIL Open Font License).',
      'Bilen: 3D-modellen "Peugeot 405 GLX 1987" af Mpgs.studio3DModels (Sketchfab), CC BY 4.0. Malet hvid, nummerpladen tom, tegnet som pixel art i 42 vinkler.',
      'Ingen sporing, ingen cookies. Alt gemmes kun på din telefon.',
    ];
    for (const text of lines) {
      const div = document.createElement('div');
      div.textContent = text;
      about.append(div);
    }
    const links = document.createElement('div');
    const a1 = Object.assign(document.createElement('a'), {
      href: 'https://www.openstreetmap.org/copyright', target: '_blank', rel: 'noopener', textContent: 'Licens',
    });
    const a2 = Object.assign(document.createElement('a'), {
      href: 'https://www.openstreetmap.org/fixthemap', target: '_blank', rel: 'noopener', textContent: 'Ret kortet',
    });
    const a3 = Object.assign(document.createElement('a'), {
      href: 'https://skfb.ly/oIq8R', target: '_blank', rel: 'noopener', textContent: 'Bilens 3D-model',
    });
    const a4 = Object.assign(document.createElement('a'), {
      href: 'https://creativecommons.org/licenses/by/4.0/', target: '_blank', rel: 'noopener', textContent: 'CC BY 4.0',
    });
    links.append(a1, ' · ', a2, ' · ', a3, ' · ', a4);
    about.append(links);
  }

  // -------------------------------------------------------------------------
  // Arrived, error, toast
  // -------------------------------------------------------------------------

  showArrived(name) {
    this.show('arrived');
    $('arrived-name').textContent = name || '';
    this.startConfetti();
  }

  startConfetti() {
    this.stopConfetti();
    const colors = ['#ffcc00', '#ff3366', '#00ffcc', '#ffffff', '#cc66ff'];
    const frag = document.createDocumentFragment();
    for (let i = 0; i < 40; i++) {
      const s = document.createElement('span');
      s.className = 'confetti';
      s.style.left = `${Math.random() * 100}vw`;
      s.style.background = colors[i % colors.length];
      s.style.animationDuration = `${2 + Math.random() * 2.5}s`;
      s.style.animationDelay = `${-Math.random() * 3}s`;
      frag.append(s);
    }
    this.confetti = Array.from(frag.children);
    document.body.append(frag);
  }

  stopConfetti() {
    if (this.confetti) for (const s of this.confetti) s.remove();
    this.confetti = null;
  }

  showError(message) {
    this.show('error');
    $('error-message').textContent = message || 'Appen stødte på en uventet fejl.';
  }

  toast(text, ms = 3000) {
    const el = $('toast');
    el.textContent = text;
    el.hidden = false;
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      el.hidden = true;
    }, ms);
  }
}
