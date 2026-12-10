/*
 * sky.js
 * ------
 * The sky gradient, the striped arcade sun, pixel clouds and a band of
 * distant hills, drawn on their own low resolution 2D canvas behind the 3D
 * world (the WebGL canvas is transparent above the horizon).
 *
 * Clouds and hills are far away, so they sit at fixed compass directions
 * and slide across the sky exactly as fast as you turn (the clouds also
 * drift slowly with the wind): the big open backdrop of the arcade racers.
 *
 * Fixed themes: the sun stays ahead of you. When you turn it swings the
 * other way for a moment and then drifts back to the middle, which gives a
 * sense of turning without losing the classic look.
 *
 * Realtime theme: the sun is where it really is (setSun), so you only see it
 * when you drive towards it, and it sinks behind the horizon at sunset.
 *
 * Redrawn only when something visible changed.
 */

import { approach, clamp, wrapDeg } from './utils.js';

const DEG = Math.PI / 180;

// Clouds: compass direction (deg), height above the horizon (deg), width
// (share of the screen height), shape seed.
const CLOUDS = [
  [0, 4.5, 0.42, 1], [38, 7.5, 0.28, 2], [71, 3, 0.5, 3], [112, 8.5, 0.34, 4],
  [150, 5, 0.46, 5], [196, 6.5, 0.3, 6], [233, 3.5, 0.52, 7], [275, 8, 0.36, 8],
  [318, 5.5, 0.4, 9],
];
const WIND_DEG_PER_SECOND = 0.25;

/**
 * Height of the distant hills (share of the screen height) towards a
 * compass direction: a few slow waves, the same every time you pass.
 */
export function hillHeight(azimuth, layer) {
  const a = azimuth * DEG;
  if (layer === 0) {
    return 0.036 + 0.018 * Math.sin(a * 2 + 0.7) + 0.01 * Math.sin(a * 5 + 2.1) + 0.006 * Math.sin(a * 11 + 0.3);
  }
  return 0.024 + 0.01 * Math.sin(a * 3 + 4.2) + 0.006 * Math.sin(a * 7 + 1.3) + 0.004 * Math.sin(a * 17 + 5.5);
}

export class SkyRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.theme = null;
    this.themeName = '';
    this.slowHeading = null;
    this.sunX = 0;
    this.lastKey = '';
    this.gradient = null;
    this.sun = null; // { elevation, azimuth } in realtime mode
    this.wind = 0; // degrees the clouds have drifted
    this.cloudSprites = null;
    this.cloudKey = '';
  }

  /** The real sun ({ elevation, azimuth } in degrees), or null for the classic sun. */
  setSun(sun) {
    this.sun = sun;
  }

  setTheme(name, theme) {
    this.theme = theme;
    this.themeName = name;
    this.lastKey = '';
  }

  resize(w, h) {
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
      this.lastKey = '';
    }
  }

  /**
   * @param horizonY  screen row of the horizon (scene pixels)
   * @param heading   camera heading in degrees
   * @param dt        seconds since the last frame
   * @param focal     camera focal length in scene pixels (for the real sun)
   */
  draw(horizonY, heading, dt, focal = 0) {
    const { width: W, height: H } = this.canvas;
    if (this.slowHeading === null) this.slowHeading = heading;
    // The slow heading follows the real one over a few seconds.
    const diff = wrapDeg(heading - this.slowHeading);
    this.slowHeading = wrapDeg(this.slowHeading + diff * Math.min(1, dt / 2.5));
    const target = clamp((-diff / 60) * W * 0.5, -W * 0.35, W * 0.35);
    this.sunX = approach(this.sunX, target, 2.5, dt);

    const hy = Math.round(horizonY);
    // Where the sun goes: { x, y, r, stripes } or null when out of sight.
    let disc = null;
    if (this.sun && focal > 0) {
      const rel = wrapDeg(this.sun.azimuth - heading);
      const r = Math.round(H * 0.17);
      if (Math.abs(rel) < 80 && this.sun.elevation > -8) {
        const x = Math.round(W / 2 + Math.tan((rel * Math.PI) / 180) * focal);
        const y = Math.round(hy - Math.tan((this.sun.elevation * Math.PI) / 180) * focal);
        if (x > -r && x < W + r && y - r < hy) disc = { x, y, r, stripes: this.sun.elevation < 15 };
      }
    } else if (!this.sun) {
      const r = Math.round(H * 0.27);
      disc = { x: Math.round(W / 2 + this.sunX), y: Math.round(hy - r * 0.42), r, stripes: true };
    }
    // Clouds and hills move a pixel when the view turns by this much.
    this.wind = (this.wind + dt * WIND_DEG_PER_SECOND) % 360;
    const pixelDeg = focal > 0 ? 1 / (focal * DEG) : 0.2;
    const view = Math.round(wrapDeg(heading) / pixelDeg);
    const drift = Math.round(this.wind / pixelDeg);
    const key = `${W}x${H}:${hy}:${disc ? `${disc.x},${disc.y}` : '-'}:${this.themeName}:${view}:${drift}`;
    if (key === this.lastKey) return;
    this.lastKey = key;

    const ctx = this.ctx;
    const theme = this.theme;
    const g = ctx.createLinearGradient(0, 0, 0, Math.max(1, hy));
    const [top, mid, bottom] = theme.sky;
    g.addColorStop(0, top);
    g.addColorStop(0.62, mid);
    g.addColorStop(1, bottom);
    this.gradient = g;
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, Math.max(0, hy));
    if (disc) this.drawSun(ctx, disc, hy);
    const f = focal > 0 ? focal : H;
    if (theme.clouds) this.drawClouds(ctx, W, H, hy, heading, f);
    if (theme.hills) this.drawHills(ctx, W, H, hy, heading, f);

    // Below the horizon: the fog colour. The 3D ground covers almost all of
    // it; this only fills the last pixels near the horizon.
    ctx.fillStyle = theme.world.fog;
    ctx.fillRect(0, hy, W, H - hy);
    // Thin glowing horizon line (over the hills' feet).
    ctx.fillStyle = theme.sun;
    ctx.globalAlpha = 0.35;
    ctx.fillRect(0, hy - 1, W, 3);
    ctx.globalAlpha = 1;
  }

  /** Pixel clouds at their compass directions, drifting with the wind. */
  drawClouds(ctx, W, H, hy, heading, focal) {
    const [light, shade] = this.theme.clouds;
    const spriteKey = `${H}:${light}:${shade}`;
    if (spriteKey !== this.cloudKey) {
      this.cloudSprites = CLOUDS.map(([, , size, seed]) => makeCloud(Math.round(size * H), seed, light, shade));
      this.cloudKey = spriteKey;
    }
    CLOUDS.forEach(([azimuth, elevation], i) => {
      const rel = wrapDeg(azimuth + this.wind - heading);
      if (Math.abs(rel) > 75) return;
      const sprite = this.cloudSprites[i];
      const x = Math.round(W / 2 + Math.tan(rel * DEG) * focal - sprite.width / 2);
      const y = Math.round(hy - Math.tan(elevation * DEG) * focal - sprite.height);
      if (x > W || x + sprite.width < 0 || y > hy) return;
      ctx.drawImage(sprite, x, y);
    });
  }

  /** Two bands of distant hills just above the horizon. */
  drawHills(ctx, W, H, hy, heading, focal) {
    for (let layer = 0; layer < 2; layer++) {
      ctx.fillStyle = this.theme.hills[layer];
      for (let x = 0; x < W; x += 2) {
        const azimuth = heading + Math.atan((x + 1 - W / 2) / focal) / DEG;
        const h = Math.max(1, Math.round(hillHeight(azimuth, layer) * H));
        ctx.fillRect(x, hy - h, 2, h);
      }
    }
  }

  /**
   * The arcade sun: a pixel disc centred at (x, y) with radius r, cut off
   * at the horizon, striped in its lower half when low in the sky.
   */
  drawSun(ctx, { x: cx, y: cy, r, stripes }, horizonY) {
    const top = cy - r;
    const bottom = Math.min(horizonY, cy + r);

    // Filled disc, one row at a time so the edge stays pixel sharp.
    ctx.fillStyle = this.theme.sun;
    for (let y = top; y < bottom; y++) {
      const dy = y - cy + 0.5;
      const half = Math.sqrt(Math.max(0, r * r - dy * dy));
      if (half <= 0) continue;
      ctx.fillRect(Math.round(cx - half), y, Math.round(half * 2), 1);
    }

    // Horizontal gaps in the lower half, thicker towards the horizon,
    // filled with the sky gradient so they show the sky behind.
    if (!stripes) return;
    ctx.fillStyle = this.gradient;
    let y = cy;
    let gap = 1;
    while (y < bottom) {
      ctx.fillRect(cx - r - 1, y, 2 * r + 2, Math.min(gap, bottom - y));
      y += gap + Math.max(2, Math.round(r / 6) - gap);
      gap += 1;
    }

    // Three thin dark clouds across the upper half.
    ctx.fillStyle = this.theme.sky[0];
    ctx.globalAlpha = 0.55;
    const clouds = [
      [-0.9, -0.62, 0.7],
      [-0.2, -0.38, 1.1],
      [0.35, -0.16, 0.8],
    ];
    for (const [ox, oy, len] of clouds) {
      const yy = Math.round(cy + oy * r);
      ctx.fillRect(Math.round(cx + ox * r), yy, Math.round(len * r), 2);
      ctx.fillRect(Math.round(cx + ox * r + r * 0.15), yy - 1, Math.round(len * r * 0.6), 1);
    }
    ctx.globalAlpha = 1;
  }
}

/**
 * A pixel cloud `w` pixels wide: a row of round puffs with a flat bottom,
 * light on top and shaded underneath. Same shape for the same seed.
 */
export function makeCloud(w, seed, light, shade) {
  const shape = cloudShape(w, seed);
  const canvas = document.createElement('canvas');
  canvas.width = shape.width;
  canvas.height = shape.height;
  const ctx = canvas.getContext('2d');
  for (const [y, x0, x1, shaded] of shape.runs) {
    ctx.fillStyle = shaded ? shade : light;
    ctx.fillRect(x0, y, x1 - x0, 1);
  }
  return canvas;
}

// Cloud outlines as horizontal runs, worked out once per size and seed, so
// a new colour (the realtime sky changes slowly) only repaints the runs.
const shapes = new Map();

/** { width, height, runs: [[y, x0, x1, shaded], ...] } for a cloud. */
export function cloudShape(w, seed) {
  const key = `${w}:${seed}`;
  if (shapes.has(key)) return shapes.get(key);
  const width = Math.max(8, w);
  const height = Math.max(4, Math.round(width * 0.42));
  const rand = (k) => {
    const x = Math.sin(seed * 91.7 + k * 13.3) * 43758.5453;
    return x - Math.floor(x);
  };
  const base = height * 0.86; // flat bottom
  const puffs = [];
  const n = 4 + Math.floor(rand(0) * 3);
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n;
    const middle = 1 - Math.abs(t - 0.5) * 1.6; // taller in the middle
    const r = height * (0.22 + 0.3 * middle + 0.12 * rand(i + 1));
    puffs.push([width * (0.1 + 0.8 * t), base - r * 0.55, r]);
  }
  const runs = [];
  for (let y = 0; y < height && y < base; y++) {
    const shaded = y > height * 0.58;
    let x0 = -1;
    for (let x = 0; x <= width; x++) {
      const inside = x < width && puffs.some(([px, py, r]) => (x + 0.5 - px) ** 2 + (y + 0.5 - py) ** 2 < r * r);
      if (inside && x0 < 0) x0 = x;
      if (!inside && x0 >= 0) {
        runs.push([y, x0, x, shaded]);
        x0 = -1;
      }
    }
  }
  const shape = { width, height, runs };
  shapes.set(key, shape);
  return shape;
}
