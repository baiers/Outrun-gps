/*
 * sprites.js
 * ----------
 * Small pixel-art images stored as text, one string per row and one
 * character per pixel, plus helpers to turn them into canvases.
 *
 *   ICONS        16 x 16 manoeuvre arrows and the settings gear.
 *                '#' = fill colour (theme accent), 'o' = dark outline,
 *                'w' = white, '.' = transparent.
 *                Left-hand variants are made by mirroring the right ones.
 *   DECORATIONS  roadside objects (palm tree, street lamp) drawn by road.js.
 *
 * Edit a character, reload, and the picture changes.
 */

// prettier-ignore
export const ICONS = {
  'straight': [
    '......oooo......',
    '.....oo##oo.....',
    '....oo####oo....',
    '...oo######oo...',
    '..oo########oo..',
    '.oo##########oo.',
    '.o############o.',
    '.ooooo####ooooo.',
    '.....o####o.....',
    '.....o####o.....',
    '.....o####o.....',
    '.....o####o.....',
    '.....o####o.....',
    '.....o####o.....',
    '.....o####o.....',
    '.....o####o.....',
  ],
  'right': [
    '........ooo.....',
    '........o#oo....',
    '........o##oo...',
    '........o###oo..',
    '..ooooooo####oo.',
    '..o###########oo',
    '..o############o',
    '..o############o',
    '..o###########oo',
    '..o####oo####oo.',
    '..o####oo###oo..',
    '..o####oo##oo...',
    '..o####oo#oo....',
    '..o####oooo.....',
    '..o####o........',
    '..o####o........',
  ],
  'slight-right': [
    '.......ooooooooo',
    '.......o#######o',
    '.......o#######o',
    '.......oo######o',
    '.......oo######o',
    '......oo#######o',
    '.....oo########o',
    '....oo#####oo##o',
    '...oo#####oooooo',
    '...o#####oo.....',
    '...o####oo......',
    '...o####o.......',
    '...o####o.......',
    '...o####o.......',
    '...o####o.......',
    '...o####o.......',
  ],
  'sharp-right': [
    '.oooooo.........',
    '.o####oo........',
    '.o#####oo.......',
    '.o######oo......',
    '.o###o###oo.....',
    '.o###oo###oo....',
    '.o###ooo###oo...',
    '.o###o.oo###oooo',
    '.o###o..oo###o#o',
    '.o###o...oo####o',
    '.o###o...oo####o',
    '.o###o..oo#####o',
    '.o###o..o######o',
    '.o###o..oooooooo',
    '.o###o..........',
    '.o###o..........',
  ],
  'uturn': [
    '....oooooooo....',
    '...oo######oo...',
    '..oo########oo..',
    '..o####oo####o..',
    '..o###oooo###o..',
    '..o###o..o###o..',
    '..o###o..o###o..',
    '..o###o..o###o..',
    'ooo###oooo###o..',
    '#########o###o..',
    'o#######oo###o..',
    'oo#####ooo###o..',
    '.oo###oo.o###o..',
    '..oo#oo..o###o..',
    '...ooo...o###o..',
    '.........o###o..',
  ],
  'roundabout': [
    '.....oo##oo.....',
    '....oo####oo....',
    '...oo######oo...',
    '...o########o...',
    '..oo########oo..',
    '..o###oooo###o..',
    '..o##oo..oo##o..',
    '..o##o....o##o..',
    '..o##o....o##o..',
    '..o##oo..oo##o..',
    '..o###oooo###o..',
    '..oo########oo..',
    '...oo######oo...',
    '....oo####oo....',
    '.....o####o.....',
    '.....o####o.....',
  ],
  'arrive': [
    '.oooo...........',
    '.o##ooooooooooo.',
    '.o####ww##ww##w.',
    '.o####ww##ww##wo',
    '.o##ww##ww##ww#o',
    '.o##ww##ww##ww#o',
    '.o####ww##ww##wo',
    '.o####ww##ww##wo',
    '.o##ww##ww##ww#o',
    '.o##ww##ww##ww#o',
    '.o##oooooooooooo',
    '.o##o...........',
    '.o##o...........',
    '.o##o...........',
    '.o##o...........',
    '.o##o...........',
  ],
  'gear': [
    '......oooo......',
    '..ooo.o##o.ooo..',
    '.oo#ooo##ooo#oo.',
    '.o############o.',
    '.oo##########oo.',
    '..o##########o..',
    'ooo###oooo###ooo',
    'o#####o..o#####o',
    'o#####o..o#####o',
    'ooo###oooo###ooo',
    '..o##########o..',
    '.oo##########oo.',
    '.o############o.',
    '.oo#ooo##ooo#oo.',
    '..ooo.o##o.ooo..',
    '......oooo......',
  ],
};

// Roadside palm tree (20 x 28). t = trunk, d = trunk shade, f = leaves, F = leaf light.
// prettier-ignore
const PALM = [
  '........FF..........',
  '....FFFFFFFF........',
  '..FFffffffffFFF.....',
  '.Ff...fFFFf...fFF...',
  'Ff...ffFttfFf...fF..',
  'f...ff..td.fFf...ff.',
  '...ff...td..fff...f.',
  '..ff....td...ff.....',
  '..f.....td....f.....',
  '........td..........',
  '........td..........',
  '.........td.........',
  '.........td.........',
  '.........td.........',
  '.........td.........',
  '.........td.........',
  '.........td.........',
  '.........td.........',
  '.........td.........',
  '.........td.........',
  '.........td.........',
  '.........td.........',
  '.........td.........',
  '.........td.........',
  '.........td.........',
  '.........ttd........',
  '........tttd........',
  '........tttdd.......',
];

// Street lamp for the LEFT side of the road (arm reaching right, over the road).
// p = pole, h = lamp head, L = light.
// prettier-ignore
const LAMP = [
  '..pppppppp',
  '.pp.....hh',
  '.p......LL',
  '.p........',
  '.p........',
  '.p........',
  '.p........',
  '.p........',
  '.p........',
  '.p........',
  '.p........',
  '.p........',
  '.p........',
  '.p........',
  '.p........',
  '.p........',
  '.p........',
  '.p........',
  '.p........',
  '.p........',
  '.p........',
  '.p........',
  '.p........',
  '.p........',
  '.p........',
  '.p........',
  '.p........',
  '.p........',
  '.p........',
  '.p........',
  'ppp.......',
  'ppp.......',
];

// Colours per theme for the decorations. Silhouettes read best against the sky.
const DECORATION_COLORS = {
  palm: {
    sunset: { t: '#3a1030', d: '#24081e', f: '#2a0a2a', F: '#4a1446' },
    vaporwave: { t: '#1a0033', d: '#0d001a', f: '#2a0040', F: '#5a1a80' },
    midnight: { t: '#0a1030', d: '#050818', f: '#0a1a3a', F: '#1a2a5a' },
  },
  lamp: {
    sunset: { p: '#2a0a2a', h: '#2a0a2a', L: '#ffee99' },
    vaporwave: { p: '#2a0040', h: '#2a0040', L: '#ffffff' },
    midnight: { p: '#1a2240', h: '#2a3456', L: '#ffffcc' },
  },
};

/** Mirror a char map horizontally (used for left arrows and right-side lamps). */
export function mirror(rows) {
  return rows.map((r) => r.split('').reverse().join(''));
}

/**
 * Draws a char map into a new canvas at 1 pixel per character.
 * `palette` maps characters to CSS colours; unknown characters are skipped.
 */
export function charMapToCanvas(rows, palette) {
  const h = rows.length;
  const w = rows[0].length;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const c = palette[rows[y][x]];
      if (!c) continue;
      ctx.fillStyle = c;
      ctx.fillRect(x, y, 1, 1);
    }
  }
  return canvas;
}

/**
 * Returns the char map for a manoeuvre icon name. Names ending in "-left"
 * are mirrored from their "-right" twin, e.g. "sharp-left".
 */
export function iconRows(name) {
  if (ICONS[name]) return ICONS[name];
  if (name.endsWith('left')) {
    const twin = name.replace(/left$/, 'right');
    if (ICONS[twin]) return mirror(ICONS[twin]);
  }
  return ICONS.straight;
}

/**
 * Paints an icon into an existing <canvas> element, scaled up with hard
 * pixel edges. The canvas keeps its CSS size; we set its pixel size.
 */
export function paintIcon(canvas, name, accent, scale = 4) {
  const rows = iconRows(name);
  const size = rows.length;
  canvas.width = size * scale;
  canvas.height = size * scale;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const src = charMapToCanvas(rows, { '#': accent, o: '#000000', w: '#ffffff' });
  ctx.drawImage(src, 0, 0, canvas.width, canvas.height);
}

/**
 * Roadside decoration images for a theme: { left, right, worldHeight }.
 * worldHeight is the object height in road world units (see road.js).
 */
export function buildDecorations(themeName, kind) {
  if (kind === 'lamp') {
    const colors = DECORATION_COLORS.lamp[themeName] || DECORATION_COLORS.lamp.midnight;
    return {
      left: charMapToCanvas(LAMP, colors),
      right: charMapToCanvas(mirror(LAMP), colors),
      worldHeight: 2000,
    };
  }
  const colors = DECORATION_COLORS.palm[themeName] || DECORATION_COLORS.palm.sunset;
  const img = charMapToCanvas(PALM, colors);
  return { left: img, right: charMapToCanvas(mirror(PALM), colors), worldHeight: 2600 };
}
