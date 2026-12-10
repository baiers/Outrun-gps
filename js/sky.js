/*
 * sky.js
 * ------
 * The sky gradient and the striped Outrun sun, drawn on their own low
 * resolution 2D canvas behind the 3D world (the WebGL canvas is transparent
 * above the horizon).
 *
 * The sun stays ahead of you. When you turn it swings the other way for a
 * moment and then drifts back to the middle, which gives a sense of turning
 * without losing the classic look.
 *
 * Redrawn only when something visible changed.
 */

import { approach, clamp, wrapDeg } from './utils.js';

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
   */
  draw(horizonY, heading, dt) {
    const { width: W, height: H } = this.canvas;
    if (this.slowHeading === null) this.slowHeading = heading;
    // The slow heading follows the real one over a few seconds.
    const diff = wrapDeg(heading - this.slowHeading);
    this.slowHeading = wrapDeg(this.slowHeading + diff * Math.min(1, dt / 2.5));
    const target = clamp((-diff / 60) * W * 0.5, -W * 0.35, W * 0.35);
    this.sunX = approach(this.sunX, target, 2.5, dt);

    const hy = Math.round(horizonY);
    const sx = Math.round(this.sunX);
    const key = `${W}x${H}:${hy}:${sx}:${this.themeName}`;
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
    this.drawSun(ctx, W, H, hy, sx);

    // Below the horizon: the fog colour. The 3D ground covers almost all of
    // it; this only fills the last pixels near the horizon.
    ctx.fillStyle = theme.world.fog;
    ctx.fillRect(0, hy, W, H - hy);
    // Thin glowing horizon line.
    ctx.fillStyle = theme.sun;
    ctx.globalAlpha = 0.35;
    ctx.fillRect(0, hy - 1, W, 3);
    ctx.globalAlpha = 1;
  }

  /** The classic striped sunset sun, half sunk behind the horizon. */
  drawSun(ctx, W, H, horizonY, sunX) {
    const r = Math.round(H * 0.27);
    const cx = Math.round(W / 2 + sunX);
    const cy = Math.round(horizonY - r * 0.42);
    const top = cy - r;

    // Filled disc, one row at a time so the edge stays pixel sharp.
    ctx.fillStyle = this.theme.sun;
    for (let y = top; y < horizonY; y++) {
      const dy = y - cy + 0.5;
      const half = Math.sqrt(Math.max(0, r * r - dy * dy));
      if (half <= 0) continue;
      ctx.fillRect(Math.round(cx - half), y, Math.round(half * 2), 1);
    }

    // Horizontal gaps in the lower half, thicker towards the horizon,
    // filled with the sky gradient so they show the sky behind.
    ctx.fillStyle = this.gradient;
    let y = cy;
    let gap = 1;
    while (y < horizonY) {
      ctx.fillRect(cx - r - 1, y, 2 * r + 2, gap);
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
