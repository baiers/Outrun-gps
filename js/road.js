/*
 * road.js
 * -------
 * The pseudo-3D road, drawn the way 1980s arcade racers did it.
 *
 * THE IDEA IN ONE PARAGRAPH
 * The road is a long chain of short, flat "segments" (each one = 2 real
 * metres). Every segment has a curve value (how much the road bends) and a
 * height (hills). Each frame we walk from the camera towards the horizon,
 * project every segment onto the screen (things far away get smaller and
 * move towards the horizon) and paint it one screen row at a time. Curves are
 * faked by sliding each segment sideways a little more than the previous one.
 *
 * WHERE THE CURVES COME FROM (a "curve source", anything with curveAt(n)):
 *   RouteCurveSource     the real route ahead of you (navigation)
 *   ConstantCurveSource  the bend you are driving right now (no destination)
 *   SyntheticCurveSource invented curves for the attract screen
 *
 * Everything that is not drawing (curve maths) is exported as plain
 * functions so it can be unit tested.
 */

import { ROAD } from './config.js';
import { approach, clamp, mixColor, toRad, wrapDeg } from './utils.js';
import { buildDecorations } from './sprites.js';

/** World units per real metre along the road. */
export const UNITS_PER_METRE = ROAD.segmentLength / ROAD.segmentMetres;

// ===========================================================================
// Curve maths
// ===========================================================================

/**
 * Converts a real curvature (radians per metre, 1 / radius) into the
 * per-segment "curve" value the renderer uses. A road with constant
 * curvature k bends sideways k*d^2/2 metres after d metres; the renderer's
 * accumulation x += dx, dx += curve produces curve*i^2/2 after i segments,
 * so curve = k * segmentMetres^2 * unitsPerMetre.
 */
export function curvatureToCurve(kappa) {
  return kappa * ROAD.segmentMetres * ROAD.segmentMetres * UNITS_PER_METRE;
}

/**
 * Softly limits a curve value: gentle bends pass through unchanged, a sharp
 * city corner (which pseudo-3D cannot show well) is squeezed towards maxCurve.
 */
export function compressCurve(curve, max = ROAD.maxCurve) {
  return max * Math.tanh(curve / max);
}

/**
 * Turns a list of compass bearings (one per 2 m road segment) into curve
 * values. Bearing changes are smoothed over ROAD.curveSmoothing segments so
 * a 90 degree corner becomes a short, readable bend.
 * Returns a Float32Array the same length as `bearings`.
 */
export function curvesFromBearings(bearings, smoothing = ROAD.curveSmoothing) {
  const n = bearings.length;
  const turn = new Float32Array(n); // radians turned between segment i and i+1
  for (let i = 0; i < n - 1; i++) {
    turn[i] = toRad(wrapDeg(bearings[i + 1] - bearings[i]));
  }
  // Box filter (moving average) centred on each segment.
  const out = new Float32Array(n);
  const half = Math.max(0, Math.floor(smoothing / 2));
  let sum = 0;
  let count = 0;
  // Prime the window.
  for (let j = 0; j <= Math.min(n - 1, half); j++) {
    sum += turn[j];
    count++;
  }
  for (let i = 0; i < n; i++) {
    const avgTurn = count > 0 ? sum / count : 0;
    const kappa = avgTurn / ROAD.segmentMetres;
    out[i] = compressCurve(curvatureToCurve(kappa));
    // Slide the window one step to the right.
    const add = i + half + 1;
    const drop = i - half;
    if (add < n) {
      sum += turn[add];
      count++;
    }
    if (drop >= 0) {
      sum -= turn[drop];
      count--;
    }
  }
  return out;
}

/** Cosmetic rolling hills: height (world units) of segment n. */
export function hillAt(n) {
  const a = ROAD.hillAmplitude;
  return a * (0.55 * Math.sin(n * 0.011) + 0.3 * Math.sin(n * 0.027 + 1.3) + 0.15 * Math.sin(n * 0.061 + 2.1));
}

// ===========================================================================
// Curve sources
// ===========================================================================

/** Curves taken from a route (Float32Array, one value per 2 m segment). */
export class RouteCurveSource {
  constructor(curves) {
    this.curves = curves;
  }
  curveAt(n) {
    return n >= 0 && n < this.curves.length ? this.curves[n] : 0;
  }
}

/** One curve value everywhere ahead (free driving: the bend you are in now). */
export class ConstantCurveSource {
  constructor() {
    this.curve = 0;
  }
  curveAt() {
    return this.curve;
  }
}

/** Repeatable pseudo-random number in [0, 1) for an integer. */
function hash01(n) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

/** Invented road for the attract/demo background: straights and bends. */
export class SyntheticCurveSource {
  constructor(sectionLength = 160) {
    this.sectionLength = sectionLength;
  }
  curveAt(n) {
    const L = this.sectionLength;
    const section = Math.floor(n / L);
    const local = (n - section * L) / L;
    if (hash01(section) < 0.3) return 0; // a straight
    const strength = (hash01(section + 1000) * 2 - 1) * ROAD.maxCurve * 0.85;
    const ramp = local < 0.25 ? local / 0.25 : local > 0.75 ? (1 - local) / 0.25 : 1;
    return strength * ramp * ramp * (3 - 2 * ramp); // smoothstep in and out
  }
}

// ===========================================================================
// Renderer
// ===========================================================================

const FOG_LEVELS = 20;

/** Precomputes every colour at FOG_LEVELS distances so drawing does no maths. */
function buildFogTable(theme) {
  const fogColor = theme.sky[2];
  const table = [];
  for (let k = 0; k < FOG_LEVELS; k++) {
    const t = (k / (FOG_LEVELS - 1)) * 0.9; // never fully fogged
    const f = (c) => mixColor(c, fogColor, t);
    table.push({
      road: theme.road.map(f),
      stripe: theme.stripe.map(f),
      rumble: theme.rumble.map(f),
      grass: theme.grass.map(f),
    });
  }
  return table;
}

export class RoadRenderer {
  constructor() {
    this.theme = null;
    this.themeName = '';
    this.fog = null;
    this.decor = null;
    this.sunX = 0;
    this.skyCache = { key: '', gradient: null };
    // Reused every frame to avoid creating garbage (keeps the frame rate smooth).
    this.projected = Array.from({ length: ROAD.drawDistance }, () => ({
      n: 0, sx: 0, sy: 0, scale: 0, clip: 0, visible: false,
    }));
  }

  setTheme(name, theme) {
    this.theme = theme;
    this.themeName = name;
    this.fog = buildFogTable(theme);
    this.decor = buildDecorations(name, theme.decoration);
    this.skyCache.key = '';
  }

  /**
   * Draws sky, sun, ground, road and roadside objects.
   * @param ctx   2D context of the (low resolution) scene canvas
   * @param W, H  canvas size in pixels
   * @param view  { position: metres driven, source: curve source, goalSegment }
   * @param dt    seconds since the previous frame (for smooth sun movement)
   */
  render(ctx, W, H, view, dt) {
    const theme = this.theme;
    const horizonY = Math.round(H * ROAD.horizon);
    const segLen = ROAD.segmentLength;
    const camH = ROAD.cameraHeight;
    const depth = 1 / Math.tan(toRad(ROAD.fieldOfView / 2));
    const playerZ = camH * depth; // camera sits this far behind the car

    // Projection constants: the road directly under the car lands near the
    // bottom of the screen and is about 62% of the screen wide there.
    const carY = H * 0.97;
    const fy = (carY - horizonY) * depth;
    const fx = ((0.62 * W) / 2) * (playerZ / ROAD.roadWidth);

    const source = view.source;
    const carZ = view.position * UNITS_PER_METRE;
    const camZ = carZ - playerZ;
    const baseIndex = Math.floor(camZ / segLen);
    const basePct = (camZ - baseIndex * segLen) / segLen;
    const carIndex = Math.floor(carZ / segLen);
    const carPct = (carZ - carIndex * segLen) / segLen;
    const carGround = hillAt(carIndex) + (hillAt(carIndex + 1) - hillAt(carIndex)) * carPct;
    const camY = carGround + camH;

    // --- sun drifts against upcoming bends (parallax) ---
    let upcoming = 0;
    for (let k = 0; k < 40; k++) upcoming += source.curveAt(carIndex + k);
    const sunTarget = clamp((-upcoming / 40) * W * 0.05, -W * 0.3, W * 0.3);
    this.sunX = approach(this.sunX, sunTarget, 1.2, dt);

    this.drawSky(ctx, W, horizonY);
    this.drawSun(ctx, W, H, horizonY);

    // --- distant ground behind everything (fills gaps near the horizon) ---
    ctx.fillStyle = this.fog[FOG_LEVELS - 4].grass[1];
    ctx.fillRect(0, horizonY, W, H - horizonY);

    // --- horizon line with glow ---
    ctx.fillStyle = theme.sun;
    ctx.globalAlpha = 0.35;
    ctx.fillRect(0, horizonY - 1, W, 3);
    ctx.globalAlpha = 1;
    ctx.fillRect(0, horizonY, W, 1);

    // --- road segments, near to far, one screen row at a time ---
    let x = 0;
    let dx = -source.curveAt(baseIndex) * basePct;
    let maxY = H; // rows below this are already painted
    const nearClip = 1;
    const fogDensity = ROAD.fogDensity;
    const draw = ROAD.drawDistance;
    const rumbleLen = ROAD.rumbleLength;
    const lanes = ROAD.lanes;
    const goal = view.goalSegment ?? -1;

    for (let i = 0; i < draw; i++) {
      const n = baseIndex + i;
      const curve = source.curveAt(n);
      const z1 = n * segLen - camZ;
      const z2 = z1 + segLen;
      const p = this.projected[i];
      p.n = n;
      p.visible = false;

      const xNear = x;
      const xFar = x + dx;
      x += dx;
      dx += curve;

      if (z1 <= nearClip) continue;

      const s1 = 1 / z1;
      const s2 = 1 / z2;
      const sy1 = horizonY - (hillAt(n) - camY) * fy * s1;
      const sy2 = horizonY - (hillAt(n + 1) - camY) * fy * s2;
      const sx1 = W / 2 + xNear * fx * s1;
      const sx2 = W / 2 + xFar * fx * s2;
      const sw1 = ROAD.roadWidth * fx * s1;
      const sw2 = ROAD.roadWidth * fx * s2;

      p.sx = sx1;
      p.sy = sy1;
      p.scale = s1;
      p.clip = maxY;
      p.visible = true;

      // Hidden behind a hill crest, or the segment faces away from us.
      if (sy2 >= maxY || sy2 >= sy1) continue;

      const yTop = Math.max(0, Math.ceil(sy2));
      const yBottom = Math.min(maxY, Math.ceil(sy1));
      if (yBottom <= yTop) continue;

      const distance = i / draw;
      const fogLevel = Math.min(
        FOG_LEVELS - 1,
        Math.round((1 - Math.exp(-distance * distance * fogDensity)) * (FOG_LEVELS - 1)),
      );
      const colors = this.fog[fogLevel];
      const band = Math.floor(n / rumbleLen) % 2 === 0 ? 0 : 1;
      const grass = colors.grass[band];
      const rumble = colors.rumble[band];
      const road = colors.road[band];
      const stripe = colors.stripe[band];
      const isGoal = goal >= 0 && (n === goal || n === goal + 1);

      const spanY = sy1 - sy2;
      for (let y = yTop; y < yBottom; y++) {
        const t = (sy1 - y) / spanY; // 0 = near edge, 1 = far edge
        const cx = sx1 + (sx2 - sx1) * t;
        const w = sw1 + (sw2 - sw1) * t;
        const r = w / 6;

        ctx.fillStyle = grass;
        ctx.fillRect(0, y, W, 1);
        ctx.fillStyle = rumble;
        hspan(ctx, cx - w - r, cx + w + r, y);
        if (isGoal) {
          drawChecker(ctx, cx, w, y, n);
        } else {
          ctx.fillStyle = road;
          hspan(ctx, cx - w, cx + w, y);
          const lw = Math.max(1, w / 30);
          ctx.fillStyle = stripe;
          for (let k = 1; k < lanes; k++) {
            const lx = cx - w + (2 * w * k) / lanes;
            hspan(ctx, lx - lw / 2, lx + lw / 2, y);
          }
        }
      }
      maxY = yTop;
    }

    this.drawDecorations(ctx, fx, fy, W);
  }

  drawSky(ctx, W, horizonY) {
    const key = `${W}x${horizonY}:${this.themeName}`;
    if (this.skyCache.key !== key) {
      const g = ctx.createLinearGradient(0, 0, 0, horizonY);
      const [top, mid, bottom] = this.theme.sky;
      g.addColorStop(0, top);
      g.addColorStop(0.62, mid);
      g.addColorStop(1, bottom);
      this.skyCache = { key, gradient: g };
    }
    ctx.fillStyle = this.skyCache.gradient;
    ctx.fillRect(0, 0, W, horizonY);
  }

  /** The classic striped sunset sun, half sunk behind the horizon. */
  drawSun(ctx, W, H, horizonY) {
    const r = Math.round(H * 0.27);
    const cx = Math.round(W / 2 + this.sunX);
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

    // Horizontal gaps in the lower half, getting thicker towards the horizon.
    // Filled with the sky gradient, so they show exactly the sky behind.
    ctx.fillStyle = this.skyCache.gradient;
    let y = cy;
    let gap = 1;
    while (y < horizonY) {
      ctx.fillRect(cx - r - 1, y, 2 * r + 2, gap);
      y += gap + Math.max(2, Math.round(r / 6) - gap);
      gap += 1;
    }

    // Three thin dark "clouds" drifting across the upper half.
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

  /** Palm trees or lamps along both sides, drawn far to near. */
  drawDecorations(ctx, fx, fy, W) {
    const decor = this.decor;
    if (!decor) return;
    const spacing = ROAD.decorationSpacing;
    const offset = ROAD.roadWidth * 1.75;
    for (let i = ROAD.drawDistance - 1; i >= 1; i--) {
      const p = this.projected[i];
      if (!p.visible) continue;
      const m = ((p.n % spacing) + spacing) % spacing;
      let img = null;
      let side = 0;
      if (m === 0) {
        img = decor.left;
        side = -1;
      } else if (m === Math.floor(spacing / 2)) {
        img = decor.right;
        side = 1;
      } else {
        continue;
      }
      const h = decor.worldHeight * fy * p.scale;
      if (h < 2) continue;
      const w = h * (img.width / img.height);
      const baseX = p.sx + side * offset * fx * p.scale;
      const left = side < 0 ? baseX - w : baseX;
      if (left > W || left + w < 0) continue;
      const top = p.sy - h;
      // Clip the part hidden behind a nearer hill crest.
      const visibleH = Math.min(h, p.clip - top);
      if (visibleH <= 0) continue;
      const srcH = (img.height * visibleH) / h;
      ctx.drawImage(img, 0, 0, img.width, srcH, Math.round(left), Math.round(top), Math.round(w), Math.round(visibleH));
    }
  }
}

/** Fills one row from x0 to x1 with integer edges (keeps pixels hard). */
function hspan(ctx, x0, x1, y) {
  const a = Math.round(x0);
  const b = Math.round(x1);
  if (b > a) ctx.fillRect(a, y, b - a, 1);
}

/** Black and white chequered finish line across the road. */
function drawChecker(ctx, cx, w, y, n) {
  const cells = 10;
  const cw = (2 * w) / cells;
  for (let c = 0; c < cells; c++) {
    ctx.fillStyle = (c + n) % 2 === 0 ? '#ffffff' : '#111111';
    hspan(ctx, cx - w + c * cw, cx - w + (c + 1) * cw, y);
  }
}
