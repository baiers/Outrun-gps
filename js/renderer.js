/*
 * renderer.js
 * -----------
 * Owns the two canvases and the drawing order:
 *
 *   #scene  the road world (sky, sun, ground, road, palm trees). Drawn at a
 *           LOW resolution (about 270 pixels tall) and stretched to the
 *           screen with hard pixel edges. That is what gives the 16-bit look,
 *           and it is also very cheap to draw on a phone.
 *   #car    a small canvas holding only the Peugeot sprite, drawn at the
 *           phone's real pixel density. Its wobble is a CSS transform, so
 *           the car does not need to be redrawn every frame.
 *
 * The scanlines are a CSS overlay (style.css) and the HUD is HTML (hud.js).
 *
 * Performance: if the frame rate stays too low the scene resolution steps
 * down (1x, 0.75x, 0.5x) as the spec requires.
 */

import { RENDER } from './config.js';
import { RoadRenderer } from './road.js';
import { drawPeugeot, SPRITE_HEIGHT, SPRITE_WIDTH } from './peugeot.js';
import { log } from './utils.js';

export class Renderer {
  constructor(sceneCanvas, carCanvas) {
    this.scene = sceneCanvas;
    this.sceneCtx = sceneCanvas.getContext('2d', { alpha: false });
    this.carCanvas = carCanvas;
    this.carCtx = carCanvas.getContext('2d');
    this.road = new RoadRenderer();
    this.resolutionStep = 0;
    this.carScale = 1;
    this.carDpr = 1;
    this.lastBraking = null;
    this.lastCarTransform = '';

    // Frame-rate watchdog for adaptive resolution.
    this.slowSince = 0;

    this.resize();
  }

  setTheme(name, theme) {
    this.road.setTheme(name, theme);
  }

  /** Call on start, on window resize and when the resolution step changes. */
  resize() {
    const cssW = Math.max(1, window.innerWidth);
    const cssH = Math.max(1, window.innerHeight);
    const aspect = cssW / cssH;

    const scale = RENDER.resolutionSteps[this.resolutionStep];
    const h = Math.max(90, Math.round(RENDER.sceneHeight * scale));
    const w = Math.max(160, Math.round(h * aspect));
    if (this.scene.width !== w || this.scene.height !== h) {
      this.scene.width = w;
      this.scene.height = h;
    }
    this.sceneCtx.imageSmoothingEnabled = false;

    // The car: whole-number scale in device pixels so every sprite pixel is
    // the same size, about RENDER.carHeight of the screen height.
    const dpr = window.devicePixelRatio || 1;
    const target = (cssH * dpr * RENDER.carHeight) / SPRITE_HEIGHT;
    const carScale = Math.max(1, Math.round(target));
    if (carScale !== this.carScale || dpr !== this.carDpr || this.carCanvas.width === 0) {
      this.carScale = carScale;
      this.carDpr = dpr;
      this.carCanvas.width = SPRITE_WIDTH * carScale;
      this.carCanvas.height = SPRITE_HEIGHT * carScale;
      this.carCanvas.style.width = `${(SPRITE_WIDTH * carScale) / dpr}px`;
      this.carCanvas.style.height = `${(SPRITE_HEIGHT * carScale) / dpr}px`;
      this.lastBraking = null; // force a redraw
    }
  }

  /**
   * Draws one frame.
   * @param view  { position, source, goalSegment }  (see road.js)
   * @param car   { wobble (sprite px), braking (bool) }
   * @param dt    seconds since the previous frame
   */
  draw(view, car, dt) {
    const { width: W, height: H } = this.scene;
    this.road.render(this.sceneCtx, W, H, view, dt);

    if (car.braking !== this.lastBraking) {
      this.carCtx.clearRect(0, 0, this.carCanvas.width, this.carCanvas.height);
      drawPeugeot(this.carCtx, 0, 0, this.carScale, 0, car.braking);
      this.lastBraking = car.braking;
    }
    // Wobble in CSS pixels; rounded to whole sprite pixels for the retro feel.
    const px = (Math.round(car.wobble) * this.carScale) / this.carDpr;
    const transform = `translateX(calc(-50% + ${px}px))`;
    if (transform !== this.lastCarTransform) {
      this.carCanvas.style.transform = transform;
      this.lastCarTransform = transform;
    }
  }

  /**
   * Feed the measured frame rate. Steps the resolution down when the app
   * has been too slow for a while. Returns true if the resolution changed.
   */
  reportFps(fps, now) {
    if (fps >= RENDER.minFps) {
      this.slowSince = 0;
      return false;
    }
    if (!this.slowSince) {
      this.slowSince = now;
      return false;
    }
    if (now - this.slowSince < RENDER.slowWindowMs) return false;
    this.slowSince = 0;
    if (this.resolutionStep >= RENDER.resolutionSteps.length - 1) return false;
    this.resolutionStep++;
    log.warn(`Low frame rate (${fps.toFixed(1)} fps): scene resolution now ${RENDER.resolutionSteps[this.resolutionStep]}x`);
    this.resize();
    return true;
  }
}
