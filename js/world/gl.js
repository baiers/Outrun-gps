/*
 * world/gl.js
 * -----------
 * Draws the 3D world with WebGL 1 (no libraries) into the low-resolution
 * #scene canvas, which is stretched to the screen with hard pixel edges.
 * The sky and sun are a separate 2D canvas behind it (sky.js); where nothing
 * is drawn this canvas is transparent.
 *
 * Drawing order per frame:
 *   1. ground plane (with the neon grid in the 'neon' style)
 *   2. flat layers, painter style, no depth: areas, paths, roads, markings,
 *      then the route stripe and goal. Roads and curbs get alternating
 *      speed bands, fixed to the road, so they rush past as you drive.
 *   3. buildings and trees with the depth buffer
 *
 * The camera sits at the origin of the shader space: every tile is drawn
 * with an offset (tile corner minus camera position), computed in double
 * precision on the CPU. That keeps 32-bit GPU maths exact everywhere.
 *
 * Colours come from the theme (config.js THEMES[x].world) as uniforms, so
 * switching theme never rebuilds geometry.
 */

import { ARROW, CAMERA, WORLD } from '../config.js';
import { hexToRgb } from '../utils.js';
import { iconRows } from '../sprites.js';
import { MAT } from './mesh.js';

// ---------------------------------------------------------------------------
// Shaders
// ---------------------------------------------------------------------------

const PRECISION = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
`;

const FLAT_VS = `
attribute vec3 a_v;          // x, y, material
attribute float a_along;     // metres along the road (roads only, else -1)
uniform mat4 u_vp;
uniform vec3 u_off;          // tile origin minus camera (metres)
uniform vec2 u_org;          // tile origin in world metres (for the grid)
uniform vec3 u_pal[16];
uniform float u_lift;        // tiny height per layer (metres)
varying vec3 v_col;
varying vec2 v_rel;
varying vec2 v_world;
varying float v_along;
varying float v_kind;        // 1 asphalt, 2 curb, 0 anything else
void main() {
  vec3 p = vec3(a_v.xy, u_lift) + u_off;
  gl_Position = u_vp * vec4(p, 1.0);
  v_col = u_pal[int(a_v.z + 0.5)];
  v_rel = p.xy;
  v_world = a_v.xy + u_org;
  v_along = a_along;
  v_kind = abs(a_v.z - ${MAT.road}.0) < 0.5 ? 1.0 : (abs(a_v.z - ${MAT.curb}.0) < 0.5 ? 2.0 : 0.0);
}`;

const FLAT_FS = `${PRECISION}
uniform vec3 u_fog;
uniform vec2 u_fogRange;
uniform float u_grid;        // 1 = draw the neon grid
uniform vec3 u_gridCol;
uniform float u_alpha;
uniform float u_bandLen;     // metres per speed band
uniform vec2 u_bandFade;     // bands fade out between these distances
uniform float u_roadBand;    // every other band of asphalt is this much lighter
uniform vec3 u_curbAlt;      // every other band of curb has this colour
varying vec3 v_col;
varying vec2 v_rel;
varying vec2 v_world;
varying float v_along;
varying float v_kind;
void main() {
  float v_dist = length(v_rel);
  vec3 c = v_col;
  if (v_kind > 0.5 && v_along >= 0.0) {
    // Speed bands: they are fixed to the road, so they rush past.
    float band = step(0.5, fract(v_along / (2.0 * u_bandLen)));
    band *= 1.0 - smoothstep(u_bandFade.x, u_bandFade.y, v_dist);
    if (v_kind < 1.5) c *= 1.0 + u_roadBand * band;
    else c = mix(c, u_curbAlt, band);
  }
  if (u_grid > 0.5) {
    // Lines every 12 m, thicker with distance so they stay a pixel wide.
    vec2 g = abs(fract(v_world / 12.0 + 0.5) - 0.5) * 12.0;
    float line = step(min(g.x, g.y), 0.12 + v_dist * 0.012);
    c = mix(c, u_gridCol, line * 0.7);
  }
  float f = smoothstep(u_fogRange.x, u_fogRange.y, v_dist);
  gl_FragColor = vec4(mix(c, u_fog, f), u_alpha);
}`;

const BUILDING_VS = `
attribute vec3 a_pos;        // x, y, z
attribute vec3 a_wall;       // metres along the wall, wall length, height
attribute vec2 a_ms;         // shade, seed
uniform mat4 u_vp;
uniform vec3 u_off;
uniform vec3 u_walls[4];
varying vec3 v_wall;
varying float v_z;
varying float v_shade;
varying float v_seed;
varying vec2 v_rel;
varying vec3 v_base;
void main() {
  vec3 p = a_pos + u_off;
  gl_Position = u_vp * vec4(p, 1.0);
  v_wall = a_wall;
  v_z = a_pos.z;
  v_shade = a_ms.x;
  v_seed = a_ms.y;
  v_rel = p.xy;
  v_base = u_walls[int(floor(a_ms.y * 3.999))];
}`;

const BUILDING_FS = `${PRECISION}
uniform vec3 u_fog;
uniform vec2 u_fogRange;
uniform vec3 u_roof;
uniform vec3 u_window;
uniform vec3 u_windowLit;
uniform float u_litShare;
uniform vec3 u_edge0;
uniform vec3 u_edge1;
uniform float u_neon;
varying vec3 v_wall;
varying float v_z;
varying float v_shade;
varying float v_seed;
varying vec2 v_rel;
varying vec3 v_base;
float hash(vec3 p) {
  p = fract(p * 0.3183099 + vec3(0.71, 0.113, 0.419));
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
void main() {
  float v_dist = length(v_rel);
  float e = v_wall.x;
  float len = v_wall.y;
  float h = v_wall.z;
  vec3 c;
  if (len < 0.01) {
    // Roof.
    c = u_roof;
    if (u_neon > 0.5) c = u_roof;
  } else {
    c = v_base * v_shade;
    float col = floor(e / 2.8);
    float floorNo = floor(v_z / 3.0);
    vec2 cell = vec2(fract(e / 2.8), fract(v_z / 3.0));
    bool inside = e > 0.8 && e < len - 0.8 && v_z > 1.2 && v_z < h - 0.9;
    bool glass = cell.x > 0.28 && cell.x < 0.72 && cell.y > 0.3 && cell.y < 0.78;
    float lit = step(hash(vec3(col, floorNo, v_seed * 97.0)), u_litShare);
    if (u_neon > 0.5) {
      vec3 edge = v_seed > 0.5 ? u_edge0 : u_edge1;
      float w = 0.25 + v_dist * 0.008; // about a pixel at any distance
      float corner = step(e, w) + step(len - w, e) + step(h - w * 1.3, v_z);
      if (inside && glass && lit > 0.5) c = u_windowLit;
      c = mix(c, edge, clamp(corner, 0.0, 1.0));
    } else if (inside && glass) {
      c = mix(u_window, u_windowLit, lit) * mix(1.0, v_shade, 0.4);
    }
  }
  float f = smoothstep(u_fogRange.x, u_fogRange.y, v_dist);
  gl_FragColor = vec4(mix(c, u_fog, f), 1.0);
}`;

const TREE_VS = `
attribute vec4 a_t;          // x, y, corner x, corner y
attribute vec2 a_hs;         // height, seed
uniform mat4 u_vp;
uniform vec3 u_off;
uniform vec2 u_right;        // camera right vector on the ground
uniform float u_nearCull;    // trees closer than this (along the view) are hidden
uniform float u_width;       // half width as a share of the height
uniform float u_lift;        // metres above the ground (the turn arrow floats)
varying vec2 v_uv;
varying vec2 v_rel;
varying float v_seed;
void main() {
  float h = a_hs.x;
  vec3 p = vec3(a_t.xy, 0.0) + u_off;
  // A tree right next to the camera would fill half the screen: drop it.
  if (dot(p.xy, vec2(-u_right.y, u_right.x)) < u_nearCull) {
    gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
    v_uv = vec2(0.0);
    v_rel = vec2(0.0);
    v_seed = 0.0;
    return;
  }
  p.xy += u_right * a_t.z * h * u_width;
  p.z += u_lift + a_t.w * h;
  gl_Position = u_vp * vec4(p, 1.0);
  v_uv = vec2(a_t.z * 0.5 + 0.5, 1.0 - a_t.w);
  v_rel = p.xy;
  v_seed = a_hs.y;
}`;

const TREE_FS = `${PRECISION}
uniform sampler2D u_tex;
uniform vec3 u_col1;         // colours of the three texture codes
uniform vec3 u_col2;
uniform vec3 u_col3;
uniform vec3 u_fog;
uniform vec2 u_fogRange;
varying vec2 v_uv;
varying vec2 v_rel;
varying float v_seed;
void main() {
  float v_dist = length(v_rel);
  float k = texture2D(u_tex, v_uv).r * 3.0;
  if (k < 0.5) discard;
  vec3 c = k < 1.5 ? u_col1 : (k < 2.5 ? u_col2 : u_col3);
  c *= 0.85 + 0.3 * v_seed;
  float f = smoothstep(u_fogRange.x, u_fogRange.y, v_dist);
  gl_FragColor = vec4(mix(c, u_fog, f), 1.0);
}`;

// A deciduous tree, 16 x 24: '.' empty, 'a' dark crown, 'b' light crown, 't' trunk.
const TREE_ART = [
  '......aaaa......',
  '....aabbbbaa....',
  '...abbbbbbbba...',
  '..abbbbbabbbba..',
  '.abbbabbbbbbbba.',
  '.abbbbbbbbabbba.',
  'abbabbbbbbbbbbba',
  'abbbbbbbabbbbbba',
  'abbbbbabbbbbabba',
  'aabbbbbbbbbbbbaa',
  'abbbabbbbbbabbba',
  'aabbbbbbabbbbbaa',
  '.aabbbbbbbbbbaa.',
  '.aaabbabbbbaaaa.',
  '..aaaaaaaaaaaa..',
  '...aaaattaaaa...',
  '.....a.tt.a.....',
  '.......tt.......',
  '.......tt.......',
  '.......tt.......',
  '......tttt......',
  '......tttt......',
  '.......tt.......',
  '.......tt.......',
];

// ---------------------------------------------------------------------------
// Small matrix helpers (column-major, like WebGL)
// ---------------------------------------------------------------------------

/**
 * Perspective projection. `shift` moves the picture up by that much of the
 * half screen height (a lens shift: vertical lines stay vertical).
 */
function perspective(fovDeg, aspect, near, far, shift = 0) {
  const f = 1 / Math.tan((fovDeg * Math.PI) / 360);
  const nf = 1 / (near - far);
  return new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, -shift, (far + near) * nf, -1, 0, 0, 2 * far * near * nf, 0]);
}

/** View matrix for a camera at the origin looking along `dir` with z up. */
function lookDir(dx, dy, dz) {
  const fl = Math.hypot(dx, dy, dz);
  const fx = dx / fl;
  const fy = dy / fl;
  const fz = dz / fl;
  // right = forward x up(0,0,1)
  let rx = fy;
  let ry = -fx;
  const rl = Math.hypot(rx, ry) || 1;
  rx /= rl;
  ry /= rl;
  const rz = 0;
  // up = right x forward
  const ux = ry * fz - rz * fy;
  const uy = rz * fx - rx * fz;
  const uz = rx * fy - ry * fx;
  return new Float32Array([rx, ux, -fx, 0, ry, uy, -fy, 0, rz, uz, -fz, 0, 0, 0, 0, 1]);
}

function multiply(a, b) {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    }
  }
  return o;
}

function transform(m, x, y, z) {
  const cx = m[0] * x + m[4] * y + m[8] * z + m[12];
  const cy = m[1] * x + m[5] * y + m[9] * z + m[13];
  const cw = m[3] * x + m[7] * y + m[11] * z + m[15];
  return { x: cx / cw, y: cy / cw, w: cw };
}

// ---------------------------------------------------------------------------
// The renderer
// ---------------------------------------------------------------------------

export class WorldGL {
  /** Throws if WebGL is not available. */
  constructor(canvas) {
    this.canvas = canvas;
    const opts = { alpha: true, antialias: false, depth: true, premultipliedAlpha: false, powerPreference: 'low-power' };
    this.gl = canvas.getContext('webgl', opts) || canvas.getContext('experimental-webgl', opts);
    if (!this.gl) throw new Error('WebGL is not available');
    this.tiles = new Map(); // key -> { origin, buffers }
    this.route = null; // { origin, buffers } for the route road
    this.showStripe = true; // the half transparent stripe in your lane
    this.curbStyle = 'arcade'; // 'arcade' (red and white) | 'plain'
    this.arrow = null; // { x, y, icon } floating turn arrow, or null
    this.lost = false;
    this.onRestored = null;
    this.theme = null;
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.lost = true;
    });
    canvas.addEventListener('webglcontextrestored', () => {
      this.lost = false;
      this.init();
      this.arrowTex = null;
      this.tiles.clear();
      this.route = null;
      if (this.theme) this.setTheme(this.theme);
      if (this.onRestored) this.onRestored();
    });
    this.init();
  }

  init() {
    const gl = this.gl;
    this.flat = this.program(FLAT_VS, FLAT_FS, ['a_v', 'a_along']);
    this.bld = this.program(BUILDING_VS, BUILDING_FS, ['a_pos', 'a_wall', 'a_ms']);
    this.tree = this.program(TREE_VS, TREE_FS, ['a_t', 'a_hs']);
    // The ground: one big square around the camera.
    const R = CAMERA.far;
    this.groundBuf = this.buffer(new Float32Array([-R, -R, 0, R, -R, 0, R, R, 0, -R, -R, 0, R, R, 0, -R, R, 0]));
    this.treeTex = this.makeTreeTexture();
    // The floating turn arrow: one square billboard (same layout as a tree).
    const corners = [[-1, 0], [1, 0], [1, 1], [-1, 0], [1, 1], [-1, 1]];
    this.arrowBuf = this.buffer(new Float32Array(corners.flatMap(([cx, cy]) => [0, 0, cx, cy, ARROW.size, 0.5])));
    this.arrowTex = null;
    this.arrowIcon = '';
    gl.clearColor(0, 0, 0, 0);
  }

  program(vsSrc, fsSrc, attribs) {
    const gl = this.gl;
    const compile = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) {
        throw new Error(`Shader error: ${gl.getShaderInfoLog(s)}`);
      }
      return s;
    };
    const p = gl.createProgram();
    gl.attachShader(p, compile(gl.VERTEX_SHADER, vsSrc));
    gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fsSrc));
    attribs.forEach((a, i) => gl.bindAttribLocation(p, i, a));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) {
      throw new Error(`Program error: ${gl.getProgramInfoLog(p)}`);
    }
    const u = {};
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) || 0;
    for (let i = 0; i < n; i++) {
      const info = gl.getActiveUniform(p, i);
      const name = info.name.replace(/\[0\]$/, '');
      u[name] = gl.getUniformLocation(p, name);
    }
    return { p, u };
  }

  buffer(data) {
    if (!data || !data.length) return null;
    const gl = this.gl;
    const b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    return { b, count: data.length };
  }

  makeTreeTexture() {
    return this.makeCodeTexture(TREE_ART, { a: 85, b: 170, t: 255 });
  }

  /** A texture from char art: each character becomes a colour code (0 = see-through). */
  makeCodeTexture(rows, code, tex = null) {
    const gl = this.gl;
    const w = rows[0].length;
    const h = rows.length;
    const px = new Uint8Array(w * h * 4);
    rows.forEach((row, y) => {
      for (let x = 0; x < w; x++) {
        const v = code[row[x]] || 0;
        px.set([v, v, v, 255], (y * w + x) * 4);
      }
    });
    tex = tex || gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, px);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return tex;
  }

  /**
   * 'arcade': curbs in alternating bands of curb and curbAlt (red and
   * white); 'plain': grey curb stones, only a faint joint every band.
   */
  setCurbStyle(style) {
    this.curbStyle = style === 'plain' ? 'plain' : 'arcade';
    if (this.theme) this.setTheme(this.theme);
  }

  curbAltColor(world) {
    const rgb = (hex) => hexToRgb(hex).map((v) => v / 255);
    if (this.curbStyle === 'plain') return rgb(world.curbPlain || world.curb).map((v) => v * 0.86);
    return rgb(world.curbAlt || world.curb);
  }

  /** Theme colours from config.js THEMES[x].world. */
  setTheme(world) {
    this.theme = world;
    const rgb = (hex) => hexToRgb(hex).map((v) => v / 255);
    const pal = new Float32Array(16 * 3);
    const put = (i, hex) => pal.set(rgb(hex), i * 3);
    put(MAT.ground, world.ground);
    put(MAT.farm, world.farmland);
    put(MAT.grass, world.grass);
    put(MAT.wood, world.wood);
    put(MAT.pave, world.pavement);
    put(MAT.water, world.water);
    put(MAT.footway, world.footway);
    put(MAT.cycleway, world.cycleway);
    put(MAT.curb, this.curbStyle === 'plain' ? world.curbPlain || world.curb : world.curb);
    put(MAT.road, world.road);
    put(MAT.marking, world.marking);
    put(MAT.route, world.route);
    put(MAT.goalLight, world.goalLight);
    put(MAT.goalDark, world.goalDark);
    this.colors = {
      pal,
      fog: rgb(world.fog),
      grid: rgb(world.grid),
      walls: new Float32Array(world.walls.flatMap(rgb)),
      roof: rgb(world.roof),
      window: rgb(world.window),
      windowLit: rgb(world.windowLit),
      edge0: rgb(world.edges[0]),
      edge1: rgb(world.edges[1]),
      crown0: rgb(world.crowns[0]),
      crown1: rgb(world.crowns[1]),
      trunk: rgb(world.trunk),
      route: rgb(world.route),
      curbAlt: this.curbAltColor(world),
      roadBand: world.roadBand || 0,
      litShare: world.litShare,
      neon: world.style === 'neon' ? 1 : 0,
    };
  }

  // --- tiles ---------------------------------------------------------------

  addTile(mesh) {
    this.removeTile(mesh.key);
    this.tiles.set(mesh.key, this.upload(mesh));
  }

  removeTile(key) {
    const t = this.tiles.get(key);
    if (!t) return;
    this.release(t);
    this.tiles.delete(key);
  }

  clearTiles() {
    for (const t of this.tiles.values()) this.release(t);
    this.tiles.clear();
  }

  /** The route road: same layout as a tile (areas/paths unused). */
  setRoute(mesh) {
    if (this.route) this.release(this.route);
    this.route = mesh ? this.upload(mesh) : null;
  }

  upload(mesh) {
    return {
      origin: mesh.origin,
      areas: this.buffer(mesh.areas),
      paths: this.buffer(mesh.paths),
      roads: this.buffer(mesh.roads),
      markings: this.buffer(mesh.markings),
      overlay: this.buffer(mesh.overlay),
      buildings: this.buffer(mesh.buildings),
      trees: this.buffer(mesh.trees),
    };
  }

  release(t) {
    const gl = this.gl;
    for (const k of ['areas', 'paths', 'roads', 'markings', 'overlay', 'buildings', 'trees']) {
      if (t[k]) gl.deleteBuffer(t[k].b);
    }
  }

  // --- camera --------------------------------------------------------------

  /**
   * Sets up the camera for this frame. `cam` = { x, y, z, lookX, lookY,
   * lookZ, back } in world metres (back: camera to car, optional); fov in
   * degrees.
   */
  setCamera(cam, fov) {
    const W = this.canvas.width;
    const H = this.canvas.height;
    this.cam = cam;
    // Shift the picture so the car (close below the camera) stands near
    // the bottom of the screen: up when it would be cut off, down when a
    // low camera would leave it floating mid screen.
    let shift = 0;
    if (cam.back) {
      const pitch = Math.atan2(cam.z - cam.lookZ, Math.hypot(cam.lookX - cam.x, cam.lookY - cam.y));
      const below = Math.atan2(cam.z, cam.back) - pitch;
      const ndc = -Math.tan(below) / Math.tan((fov * Math.PI) / 360);
      shift = (cam.carY ?? CAMERA.carScreenY) - ndc;
    }
    this.proj = perspective(fov, W / H, CAMERA.near, CAMERA.far, shift);
    const dx = cam.lookX - cam.x;
    const dy = cam.lookY - cam.y;
    const dz = cam.lookZ - cam.z;
    this.view = lookDir(dx, dy, dz);
    this.vp = multiply(this.proj, this.view);
    const l = Math.hypot(dx, dy) || 1;
    this.right = [dy / l, -dx / l];
    this.forward = [dx / l, dy / l];
    // Trees level with the car or behind it would cover the screen.
    this.nearCull = cam.back ? cam.back + 1.5 : 4;
  }

  /** Screen position (scene pixels) of a world point; null when behind the camera. */
  project(x, y, z) {
    const p = transform(this.vp, x - this.cam.x, y - this.cam.y, z - this.cam.z);
    if (p.w <= 0) return null;
    return { x: (p.x * 0.5 + 0.5) * this.canvas.width, y: (0.5 - p.y * 0.5) * this.canvas.height };
  }

  /** Screen row of the horizon (scene pixels). */
  horizonY() {
    const p = this.project(this.cam.x + this.forward[0] * 1e5, this.cam.y + this.forward[1] * 1e5, this.cam.z);
    return p ? p.y : this.canvas.height / 2;
  }

  // --- drawing -------------------------------------------------------------

  draw() {
    const gl = this.gl;
    if (this.lost || gl.isContextLost() || !this.colors || !this.vp) return;
    const W = this.canvas.width;
    const H = this.canvas.height;
    gl.viewport(0, 0, W, H);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const c = this.colors;
    const cam = this.cam;
    const fogRange = [CAMERA.fogStart, CAMERA.fogEnd];

    // --- flat layers ---
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.BLEND);
    const f = this.flat;
    gl.useProgram(f.p);
    gl.uniformMatrix4fv(f.u.u_vp, false, this.vp);
    gl.uniform3fv(f.u.u_pal, c.pal);
    gl.uniform3fv(f.u.u_fog, c.fog);
    gl.uniform2fv(f.u.u_fogRange, fogRange);
    gl.uniform3fv(f.u.u_gridCol, c.grid);
    gl.uniform1f(f.u.u_alpha, 1);
    gl.uniform1f(f.u.u_bandLen, WORLD.bandLength);
    gl.uniform2fv(f.u.u_bandFade, WORLD.bandFade);
    gl.uniform1f(f.u.u_roadBand, c.roadBand);
    gl.uniform3fv(f.u.u_curbAlt, c.curbAlt);
    gl.enableVertexAttribArray(0);
    gl.disableVertexAttribArray(1);
    gl.vertexAttrib1f(1, -1); // no speed bands unless a buffer says so

    // Ground square follows the camera.
    gl.uniform1f(f.u.u_grid, c.neon);
    gl.uniform1f(f.u.u_lift, 0);
    gl.uniform3f(f.u.u_off, 0, 0, -cam.z);
    gl.uniform2f(f.u.u_org, cam.x, cam.y);
    this.drawFlat(this.groundBuf);
    gl.uniform1f(f.u.u_grid, 0);

    const tiles = [...this.tiles.values()];
    const flatPass = (list, field) => {
      // Roads carry a fourth value per vertex: metres along, for the bands.
      const along = field === 'roads';
      if (along) gl.enableVertexAttribArray(1);
      for (const t of list) {
        const b = t[field];
        if (!b) continue;
        gl.uniform3f(f.u.u_off, t.origin[0] - cam.x, t.origin[1] - cam.y, -cam.z);
        gl.uniform2f(f.u.u_org, t.origin[0], t.origin[1]);
        this.drawFlat(b, along ? 4 : 3);
      }
      if (along) gl.disableVertexAttribArray(1);
    };
    flatPass(tiles, 'areas');
    flatPass(tiles, 'paths');
    // The route road first, so the real roads (with curbs) draw over it.
    if (this.route) flatPass([this.route], 'roads');
    flatPass(tiles, 'roads');
    flatPass(tiles, 'markings');
    if (this.route) {
      if (this.showStripe) {
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.uniform1f(f.u.u_alpha, 0.78);
        flatPass([this.route], 'overlay');
        gl.uniform1f(f.u.u_alpha, 1);
        gl.disable(gl.BLEND);
      }
      flatPass([this.route], 'markings'); // chequered goal
    }

    // --- buildings ---
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.depthFunc(gl.LEQUAL);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    const b = this.bld;
    gl.useProgram(b.p);
    gl.uniformMatrix4fv(b.u.u_vp, false, this.vp);
    gl.uniform3fv(b.u.u_walls, c.walls);
    gl.uniform3fv(b.u.u_fog, c.fog);
    gl.uniform2fv(b.u.u_fogRange, fogRange);
    gl.uniform3fv(b.u.u_roof, c.roof);
    gl.uniform3fv(b.u.u_window, c.window);
    gl.uniform3fv(b.u.u_windowLit, c.windowLit);
    gl.uniform1f(b.u.u_litShare, c.litShare);
    gl.uniform3fv(b.u.u_edge0, c.edge0);
    gl.uniform3fv(b.u.u_edge1, c.edge1);
    gl.uniform1f(b.u.u_neon, c.neon);
    gl.enableVertexAttribArray(1);
    gl.enableVertexAttribArray(2);
    for (const t of tiles) {
      if (!t.buildings) continue;
      gl.uniform3f(b.u.u_off, t.origin[0] - cam.x, t.origin[1] - cam.y, -cam.z);
      gl.bindBuffer(gl.ARRAY_BUFFER, t.buildings.b);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 32, 0);
      gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 32, 12);
      gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 32, 24);
      gl.drawArrays(gl.TRIANGLES, 0, t.buildings.count / 8);
    }

    // --- trees ---
    gl.disable(gl.CULL_FACE);
    const tr = this.tree;
    gl.useProgram(tr.p);
    gl.uniformMatrix4fv(tr.u.u_vp, false, this.vp);
    gl.uniform2fv(tr.u.u_right, this.right);
    gl.uniform1f(tr.u.u_nearCull, this.nearCull);
    gl.uniform1f(tr.u.u_width, 0.36);
    gl.uniform1f(tr.u.u_lift, 0);
    gl.uniform3fv(tr.u.u_col1, c.crown0);
    gl.uniform3fv(tr.u.u_col2, c.crown1);
    gl.uniform3fv(tr.u.u_col3, c.trunk);
    gl.uniform3fv(tr.u.u_fog, c.fog);
    gl.uniform2fv(tr.u.u_fogRange, fogRange);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.treeTex);
    gl.uniform1i(tr.u.u_tex, 0);
    gl.disableVertexAttribArray(2);
    for (const t of tiles) {
      if (!t.trees) continue;
      gl.uniform3f(tr.u.u_off, t.origin[0] - cam.x, t.origin[1] - cam.y, -cam.z);
      gl.bindBuffer(gl.ARRAY_BUFFER, t.trees.b);
      gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 24, 0);
      gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 24, 16);
      gl.drawArrays(gl.TRIANGLES, 0, t.trees.count / 6);
    }

    // --- the floating turn arrow ---
    const arrow = this.arrow;
    if (arrow) {
      if (arrow.icon !== this.arrowIcon || !this.arrowTex) {
        this.arrowTex = this.makeCodeTexture(iconRows(arrow.icon), { '#': 85, o: 170, w: 255 }, this.arrowTex);
        this.arrowIcon = arrow.icon;
      }
      // It bobs gently, so it reads as floating.
      const bob = Math.sin((performance.now() / 1000) * Math.PI * 1.6) * 0.3;
      gl.bindTexture(gl.TEXTURE_2D, this.arrowTex);
      gl.uniform1f(tr.u.u_nearCull, -1e9);
      gl.uniform1f(tr.u.u_width, 0.5);
      gl.uniform1f(tr.u.u_lift, ARROW.lift + bob);
      gl.uniform3fv(tr.u.u_col1, c.route);
      gl.uniform3f(tr.u.u_col2, 0.05, 0.03, 0.08);
      gl.uniform3f(tr.u.u_col3, 1, 1, 1);
      gl.uniform2f(tr.u.u_fogRange, CAMERA.fogStart * 2, CAMERA.fogEnd * 1.5);
      gl.uniform3f(tr.u.u_off, arrow.x - cam.x, arrow.y - cam.y, -cam.z);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.arrowBuf.b);
      gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 24, 0);
      gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 24, 16);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    }
    gl.disableVertexAttribArray(1);
  }

  /** Flat triangles: 3 floats a vertex, or 4 with the distance along (roads). */
  drawFlat(buf, floats = 3) {
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, buf.b);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, floats * 4, 0);
    if (floats === 4) gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 16, 12);
    gl.drawArrays(gl.TRIANGLES, 0, buf.count / floats);
  }
}
