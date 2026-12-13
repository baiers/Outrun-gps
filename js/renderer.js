/*
 * renderer.js
 * -----------
 * Owns the canvases and the drawing order:
 *
 *   #sky    sky gradient and the striped sun (sky.js), 2D
 *   #scene  the 3D world built from OpenStreetMap (world/gl.js), WebGL.
 *           Drawn at a LOW resolution (about 270 pixels tall) and stretched
 *           to the screen with hard pixel edges: the 16-bit look, and cheap
 *           enough for a phone.
 *   #car    the Peugeot (carsprite.js) at the phone's real pixel density.
 *           Its size and position come from the 3D camera (a 405 is 1.72 m
 *           wide). It is redrawn only when its animation frame changes
 *           (turning, bumps, brakes, dust: carmotion.js); the swing out of a
 *           corner is a CSS transform.
 *
 * If WebGL is not available the old pseudo-3D road (road.js) draws into
 * #scene instead, as in version 1.0.
 *
 * The scanlines are a CSS overlay (style.css) and the HUD is HTML (hud.js).
 * If the frame rate stays too low the scene resolution steps down (1x,
 * 0.75x, 0.5x).
 */

import { CAMERA, RENDER } from './config.js';
import { RoadRenderer } from './road.js';
import { SkyRenderer } from './sky.js';
import { WorldGL } from './world/gl.js';
import { chaseCamera, rightOf } from './world/pose.js';
import { CarSprite } from './carsprite.js';
import { log } from './utils.js';

export class Renderer {
  constructor(skyCanvas, sceneCanvas, carCanvas) {
    this.skyCanvas = skyCanvas;
    this.scene = sceneCanvas;
    this.carCanvas = carCanvas;
    this.carCtx = carCanvas.getContext('2d');
    this.mode = 'gl';
    try {
      this.world = new WorldGL(sceneCanvas);
      this.sky = new SkyRenderer(skyCanvas);
    } catch (err) {
      log.warn('WebGL unavailable, using the classic road', err);
      this.mode = 'legacy';
      this.world = null;
      this.sceneCtx = sceneCanvas.getContext('2d', { alpha: false });
      this.road = new RoadRenderer();
      skyCanvas.hidden = true;
    }
    this.preset = CAMERA.presets.medium;
    this.presetName = 'medium';
    this.routeStyle = 'line';
    this.resolutionStep = 0;
    this.carScale = 0;
    this.carDpr = 1;
    this.carTop = null;
    this.layoutKey = '';
    this.lastBraking = null;
    this.lastCarTransform = '';
    this.slowSince = 0;
    this.car = new CarSprite();
    this.car
      .load()
      .then(() => {
        this.carScale = 0; // size the car canvas now that the frames are known
        this.layoutKey = '';
        this.lastBraking = null;
        this.resize();
      })
      .catch((err) => log.warn('Car sprite unavailable', err));
    this.resize();
  }

  setTheme(name, theme) {
    if (this.mode === 'gl') {
      this.world.setTheme(theme.world);
      this.sky.setTheme(name, theme);
    } else {
      this.road.setTheme(name, theme);
    }
  }

  /** The real sun for the realtime theme ({ elevation, azimuth }) or null. */
  setSun(sun) {
    if (this.mode === 'gl') this.sky.setSun(sun);
  }

  /** 'arcade' (red and white) | 'plain': how the curbs look. */
  setCurbStyle(style) {
    if (this.mode === 'gl') this.world.setCurbStyle(style);
  }

  /** 'line' | 'arrow' | 'both': how the route is shown in the world. */
  setRouteStyle(style) {
    this.routeStyle = style;
    if (this.mode === 'gl') this.world.showStripe = style !== 'arrow';
  }

  setCamera(name) {
    this.presetName = CAMERA.presets[name] ? name : 'medium';
    this.preset = CAMERA.presets[this.presetName];
    this.layoutKey = '';
  }

  /** Call on start, on window resize and when the resolution step changes. */
  resize() {
    const cssW = Math.max(1, window.innerWidth);
    const cssH = Math.max(1, window.innerHeight);
    const scale = RENDER.resolutionSteps[this.resolutionStep];
    const h = Math.max(90, Math.round(RENDER.sceneHeight * scale));
    const w = Math.max(160, Math.round((h * cssW) / cssH));
    if (this.scene.width !== w || this.scene.height !== h) {
      this.scene.width = w;
      this.scene.height = h;
    }
    if (this.mode === 'gl') {
      this.sky.resize(w, h);
    } else {
      this.sceneCtx.imageSmoothingEnabled = false;
      // Classic road: the car is a fixed share of the screen height.
      const dpr = window.devicePixelRatio || 1;
      if (this.car.ready) this.setCarScale(Math.max(1, Math.round((cssH * dpr * RENDER.carHeight) / this.car.carHeight)), dpr);
    }
    this.layoutKey = '';
  }

  setCarScale(carScale, dpr) {
    if (carScale === this.carScale && dpr === this.carDpr) return;
    this.carScale = carScale;
    this.carDpr = dpr;
    // One frame of the car sheet: room round the car for its side in a
    // turn, its shadow and the dust.
    const w = this.car.frameWidth;
    const h = this.car.frameHeight;
    this.carCanvas.width = w * carScale;
    this.carCanvas.height = h * carScale;
    this.carCanvas.style.width = `${(w * carScale) / dpr}px`;
    this.carCanvas.style.height = `${(h * carScale) / dpr}px`;
    if (this.mode !== 'gl') {
      // Classic road: the tyres, not the shadow under them, sit on the CSS bottom line.
      this.carCanvas.style.bottom = `calc(2.5% - ${((h - this.car.groundRow) * carScale) / dpr}px)`;
    }
    this.lastBraking = null; // force a redraw (frame key)
  }

  /**
   * Draws one frame.
   * @param view  { pose (world/pose.js CarPose), arrow: { x, y, icon } | null,
   *                legacy: { position, source, goalSegment } }
   * @param car   { braking (bool), turn, bounce, dust, slide (sprite px) }
   *              from carmotion.js
   * @param dt    seconds since the previous frame
   */
  draw(view, car, dt) {
    if (this.mode === 'gl') {
      const pose = view.pose;
      const cam = chaseCamera(pose, this.preset);
      this.world.setCamera(cam, this.preset.fov);
      this.world.arrow = this.routeStyle !== 'line' ? view.arrow || null : null;
      this.world.draw();
      const focal = this.scene.height / 2 / Math.tan((this.preset.fov * Math.PI) / 360);
      this.sky.draw(this.world.horizonY(), pose.heading, dt, focal);
      this.layoutCar(pose);
    } else {
      const { width: W, height: H } = this.scene;
      this.road.render(this.sceneCtx, W, H, view.legacy, dt);
    }

    // The sprite is only redrawn when its frame changes (carmotion.js).
    const frame = { turn: car.turn || 0, bounce: car.bounce || 0, dust: car.dust || 0 };
    const frameKey = `${this.carScale}:${car.braking ? 1 : 0}${frame.turn}:${frame.bounce}${frame.dust}`;
    if (this.car.ready && this.carScale && frameKey !== this.lastBraking) {
      this.carCtx.clearRect(0, 0, this.carCanvas.width, this.carCanvas.height);
      this.car.draw(this.carCtx, 0, 0, this.carScale, car.braking, frame);
      this.lastBraking = frameKey;
    }
    // The swing out of a corner, in whole sprite pixels for the retro feel.
    const px = (Math.round(car.slide || 0) * this.carScale) / this.carDpr;
    const transform = `translateX(calc(-50% + ${px}px))`;
    if (transform !== this.lastCarTransform) {
      this.carCanvas.style.transform = transform;
      this.lastCarTransform = transform;
    }
  }

  /**
   * Sizes and places the car sprite so it matches the 3D world: as wide as
   * a 405 at its distance from the camera, standing on the road. On flat
   * ground this only changes with the screen size or camera preset.
   */
  layoutCar(pose) {
    const key = `${this.scene.width}x${this.scene.height}:${window.innerHeight}:${this.presetName}`;
    if (key === this.layoutKey || !this.car.ready) return;
    const r = rightOf(pose.heading);
    const half = CAMERA.carWidthMetres / 2;
    const a = this.world.project(pose.x - r.x * half, pose.y - r.y * half, 0);
    const b = this.world.project(pose.x + r.x * half, pose.y + r.y * half, 0);
    if (!a || !b) return;
    this.layoutKey = key;
    const cssPerScene = window.innerHeight / this.scene.height;
    const dpr = window.devicePixelRatio || 1;
    const bodyCss = Math.abs(b.x - a.x) * cssPerScene;
    let scale = Math.max(1, Math.round((bodyCss * dpr) / this.car.bodyWidth));
    const maxHeight = this.preset.carMaxHeight;
    if (maxHeight) {
      const cap = Math.floor((maxHeight * window.innerHeight * dpr) / this.car.carHeight);
      scale = Math.max(1, Math.min(scale, cap));
    }
    this.setCarScale(scale, dpr);
    // The bottom of the tyres sits on the road where the car is.
    const groundCss = ((a.y + b.y) / 2) * cssPerScene;
    const top = Math.round(groundCss - (this.car.groundRow * scale) / dpr);
    if (top !== this.carTop) {
      this.carCanvas.style.top = `${top}px`;
      this.carCanvas.style.bottom = 'auto';
      this.carTop = top;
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
