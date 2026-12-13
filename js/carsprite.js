/*
 * carsprite.js
 * ------------
 * The player car: a white Peugeot 405, drawn from a sheet of pixel art
 * frames round the car (assets/car/peugeot405.*): every 5 degrees up to 30
 * degrees from straight behind, every 10 degrees beyond.
 * The frames are rendered from a 3D model, so every angle shares one
 * camera, one scale and one palette; tools/pack-car-sheet.py packs a new
 * render into the sheet and measures what this file needs (README, "The
 * car"). Model: "Peugeot 405 GLX 1987" by Mpgs.studio3DModels (Sketchfab),
 * CC BY 4.0, repainted white with a blank number plate.
 *
 * In a bend the car yaws against the camera (carmotion.js turn levels,
 * CAR_MOTION.turnStepDeg each), so you see its side. The shadow stays on the road
 * while the body dips a pixel over bumps, the tail lights flare up when
 * braking, and in a hard corner the rear tyres kick up dust.
 */

import { CAR_MOTION } from './config.js';
import { log, wrapDeg } from './utils.js';

const BASE = 'assets/car/peugeot405';

// Dust puffs at a rear tyre, three animation frames: [dx, dy, radius] in
// sprite pixels from where the tyre meets the road, dx outwards (mirrored
// for the tyre on the right). They grow and drift outwards and upwards.
const DUST = [
  [[-2, -2, 3], [-8, -3, 2]],
  [[-3, -4, 4], [-10, -5, 3], [2, -2, 2]],
  [[-5, -5, 5], [-13, -7, 4], [1, -2, 3], [-9, -2, 2]],
];

/** A tail light pixel: clearly red (as tools/pack-car-sheet.py finds them). */
export function isLight(r, g, b) {
  return r > 140 && r > 1.6 * g && r > 1.6 * b;
}

/** The index of the frame nearest to `angle` degrees (+ = nose to the right). */
export function frameForAngle(angle, frames) {
  let best = 0;
  let bestOff = Infinity;
  for (let i = 0; i < frames.length; i++) {
    const off = Math.abs(wrapDeg(frames[i].angle - angle));
    if (off < bestOff) {
      best = i;
      bestOff = off;
    }
  }
  return best;
}

/**
 * The brake light colour for a tail light pixel: the bright lamp glows hot,
 * the duller lens around it turns a full, bright red.
 */
export function brakeColour(r, g, b) {
  return r >= 220 ? [255, 112, 72] : [255, 46, 36];
}

// The glow a lit tail light throws on the pixels round it: [how much of
// the glow colour, alpha on bare road] by distance in pixels.
const GLOW = [255, 54, 40];
const HALO = [
  [0.4, 110],
  [0.18, 50],
];

/**
 * Lights up the tail lights in RGBA pixels `px` (width × height): every
 * light pixel gets its brake colour and the pixels within HALO.length of
 * one take on some of the glow, so the lamp lights the body round it and
 * the road behind it. Pure, so the tests can run it.
 */
export function lightUp(px, width, height) {
  const dist = new Uint8Array(width * height); // 0: far from a light, 1: a light, n: n − 1 pixels away
  const lights = [];
  for (let i = 0; i < width * height; i++) {
    const o = i * 4;
    if (px[o + 3] >= 128 && isLight(px[o], px[o + 1], px[o + 2])) {
      dist[i] = 1;
      lights.push(i);
    }
  }
  let ring = lights;
  for (let d = 2; d <= HALO.length + 1; d++) {
    const next = [];
    for (const i of ring) {
      const x = i % width;
      const y = (i - x) / width;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
          const n = ny * width + nx;
          if (dist[n]) continue;
          dist[n] = d;
          next.push(n);
        }
      }
    }
    ring = next;
  }
  for (let i = 0; i < width * height; i++) {
    const o = i * 4;
    if (dist[i] === 1) {
      [px[o], px[o + 1], px[o + 2]] = brakeColour(px[o], px[o + 1], px[o + 2]);
    } else if (dist[i] > 1) {
      const [mix, alpha] = HALO[dist[i] - 2];
      if (px[o + 3] >= 128) {
        for (let c = 0; c < 3; c++) px[o + c] = Math.round(px[o + c] + (GLOW[c] - px[o + c]) * mix);
      } else {
        [px[o], px[o + 1], px[o + 2], px[o + 3]] = [GLOW[0], GLOW[1], GLOW[2], alpha];
      }
    }
  }
  return px;
}

export class CarSprite {
  constructor(base = BASE) {
    this.base = base;
    this.meta = null;
    this.sheet = null; // the car frames
    this.braking = null; // the same with the brake lights on
    this.shadow = null;
    this.ready = false;
  }

  /** Loads the sheet; resolves once the car can be drawn. */
  async load() {
    const res = await fetch(`${this.base}.json`);
    if (!res.ok) throw new Error(`car sheet: HTTP ${res.status}`);
    const meta = await res.json();
    const [sheet, shadow] = await Promise.all([loadImage(`${this.base}.png`), loadImage(`${this.base}-shadow.png`)]);
    this.meta = meta;
    this.sheet = sheet;
    this.shadow = shadow;
    this.braking = brakeSheet(sheet);
    this.ready = true;
    log.info(`Car: ${meta.frames.length} frames, ${meta.credit.model} by ${meta.credit.author} (${meta.credit.license})`);
  }

  get frameWidth() {
    return this.meta.frameWidth;
  }

  get frameHeight() {
    return this.meta.frameHeight;
  }

  /** The row of a frame where the rear tyres meet the road. */
  get groundRow() {
    return this.meta.groundRow;
  }

  /** Sprite pixels of the 405's 1.72 m width, seen from behind. */
  get bodyWidth() {
    return this.meta.bodyWidth;
  }

  /** Sprite pixels from the roof to the road, seen from behind. */
  get carHeight() {
    return this.meta.carHeight;
  }

  /**
   * Draws one frame with its top left corner at (x, y), `scale` canvas
   * pixels per sprite pixel.
   * @param frame  { turn, bounce, dust } from carmotion.js
   */
  draw(ctx, x, y, scale, braking = false, frame = {}) {
    if (!this.ready) return;
    const { frameWidth: W, frameHeight: H, frames } = this.meta;
    const f = frames[frameForAngle((frame.turn || 0) * CAR_MOTION.turnStepDeg, frames)];
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.shadow, f.x, f.y, W, H, x, y, W * scale, H * scale);
    const dy = y + (frame.bounce ? scale : 0); // the body dips, the shadow stays
    ctx.drawImage(braking ? this.braking : this.sheet, f.x, f.y, W, H, x, dy, W * scale, H * scale);
    if (frame.dust) drawDust(ctx, x, y, scale, frame.dust, f.dust);
  }
}

/** Puffs of dust kicked up by the rear tyres (animation frame 1..3). */
function drawDust(ctx, x, y, scale, frame, tyres) {
  const puffs = DUST[(frame - 1) % DUST.length];
  for (const [tx, ty, side] of tyres) {
    for (const [dx, dy, r] of puffs) {
      const cx = tx + dx * side;
      const cy = ty + dy;
      // Pixel discs: light on top, a darker rim at the bottom.
      for (let row = -r; row <= r; row++) {
        const half = Math.round(Math.sqrt(Math.max(0, r * r - row * row)));
        if (!half) continue;
        ctx.fillStyle = row > r / 2 ? 'rgba(170, 166, 160, 0.85)' : 'rgba(236, 232, 226, 0.9)';
        ctx.fillRect(x + (cx - half) * scale, y + (cy + row) * scale, 2 * half * scale, scale);
      }
    }
  }
}

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`car sheet: cannot load ${url}`));
    img.src = url;
  });
}

/** A copy of the sheet with the tail lights lit. */
function brakeSheet(img) {
  const canvas = document.createElement('canvas');
  canvas.width = img.width;
  canvas.height = img.height;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(img, 0, 0);
  const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
  lightUp(data.data, canvas.width, canvas.height);
  ctx.putImageData(data, 0, 0);
  return canvas;
}
