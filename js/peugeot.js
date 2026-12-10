/*
 * peugeot.js
 * ----------
 * The player car: a white Peugeot 405 seen from behind, drawn as pixel art.
 * Modelled on the real car (AT 36 205): two-field tail lights, the grey
 * ribbed panel between them with the lion badge, PEUGEOT lettering on the
 * boot lid, a dark rubbing strip on the bumper, white lower bumper with a
 * Danish number plate (red frame, blue EU band), black door mirrors.
 * Proportions are measured on a straight rear photo of a 405: the roof is
 * about 58% of the bumper width, the rear window about 80%, the whole car
 * about 0.8 times as tall as it is wide, and the tyres sit inside the body.
 *
 * HOW TO EDIT THE CAR
 * The sprite below IS the picture: one string per row, one character per
 * pixel (96 x 74). Change a character and reload the page. The legend
 * (PALETTE) maps characters to colours. '.' means transparent.
 *
 *   W white body      w body shadow       g dark shadow     H highlight
 *   G rear glass      R glass reflection  r light reflection
 *   K black/bumper    k tyre/dark grey    m metal/exhaust   n bumper shine
 *   l tail-light frame  L tail light      P light highlight p pale lens
 *   S rib (light)     s rib (dark)        A lion badge
 *   B plate frame     E EU band           T plate text
 */

// Colour for each character in the sprite. null = transparent.
const PALETTE = {
  '.': null,
  W: '#f0f0f0', // hvid krop
  w: '#d0d0d0', // skygge på krop
  g: '#a0a0a0', // mørk skygge
  H: '#ffffff',
  G: '#2a2a3a', // bagrude
  R: '#4a4a5a', // bagrude refleksion
  r: '#6a6a82',
  K: '#1a1a1a', // kofanger
  k: '#333333', // dæk
  m: '#666666', // fælg / metal
  n: '#8a8a8a',
  l: '#1a0000', // mørk baglygte
  L: '#b00000', // baglygte (dimmed while not braking, see BRAKE_PALETTE)
  P: '#e85050', // baglygte highlight
  p: '#f0c4c4',
  S: '#5a5a5a',
  s: '#3a3a3a',
  A: '#c8c8d0',
  B: '#cc0000',
  E: '#1a3a99',
  T: '#202020',
};

// Colours that change when the brake lights are on.
const BRAKE_PALETTE = { ...PALETTE, L: '#ff2020', P: '#ff8080', p: '#ffd0d0' };

export const SPRITE_WIDTH = 96;
export const SPRITE_HEIGHT = 74;

// prettier-ignore
export const PEUGEOT_ROWS = [
  "............................wwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwww............................",
  ".......................WWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWW.......................",
  "...................WWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWW...................",
  ".................wWWKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKWWw.................",
  "................wWWGGGGGGGGGGGGGGGGGGGGGGRRRRRRRRRRRRRRrGGGGGGGGGGGGGGGGGGGGGWWw................",
  "...............wWWGGGGGGGGGGGGGGGGGGGGGGGGGGRRRRGGGGGGrGGGGGGGGGGGGGGRRGGGGGGGWWw...............",
  "...............wWWGGGGGGGGGGGGGGGGGGGGGGGGGRRRRGGGGGGrGGGGGGGGGGGGGGRRGGGGGGGGWWw...............",
  "..............wWWGGGGGGGGGGGGGGGGGGGGGGGGGRRRRGGGGGGrGGGGGGGGGGGGGGRRGGGGGGGGGGWWw..............",
  ".............wWWWGGGGGGGGGGGGGGGGGGGGGGGGRRRRGGGGGGrGGGGGGGGGGGGGGRRGGGGGGGGGGGWWWw.............",
  ".............wWWGGGGGGGGGGGGGGGGGGGGGGGGRRRRGGGGGGrGGGGGGGGGGGGGGRRGGGGGGGGGGGGGWWw.............",
  "............wWWWGGGGGGGGGGGGGGGGGGGGGGGRRRRGGGGGGrGGGGGGGGGGGGGGRRGGGGGGGGGGGGGGWWWw............",
  "............wWWGGGGGGGGGGGGGGGGGGGGGGGRRRRGGGGGGrGGGGGGGGGGGGGGRRGGGGGGGGGGGGGGGGWWw............",
  "...........wWWWGGGGGGGGGGGGGGGGGGGGGGRRRRGGGGGGrGGGGGGGGGGGGGGRRGGGGGGGGGGGGGGGGGWWWw...........",
  "...........wWWWGGGGGGGGGGGGGGGGGGGGGRRRRGGGGGGrGGGGGGGGGGGGGGRRGGGGGGGGGGGGGGGGGGWWWw...........",
  "..........wWWWGGGGGGGGGGGGGGGGGGGGGRRRRGGGGGGrGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGWWWw..........",
  "..........wWWWGGGGGGGGGGGGGGGGGGGGRRRRGGGGGGrGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGWWWw..........",
  ".........wWWWGGGGGGGGGGGGGGGGGGGGRRRRGGGGGGrGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGWWWw.........",
  "KkkkkkK.WwWWWGGGGGGGGGGGGGGGGGGGRRRRGGGGGGrGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGWWWwW.KkkkkkK",
  "KKKKKKKWwWWWGGGGGGGGGGGGGGGGGGGRRRRGGGGGGrGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGWWWwWKKKKKKK",
  "KKKKKKKkkWWWGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGWWWkkKKKKKKK",
  "KKKKKKKkkWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWkkKKKKKKK",
  "KKKKKHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHKKKKK",
  ".....gWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWg.....",
  ".....gWwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwWg.....",
  ".....gWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWg.....",
  ".....gWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWg.....",
  ".....gWWWWWWWWggWggWggWggWggWggWggWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWggggggWWWWWWWWWWWWWWWWg.....",
  ".....gWWWWWWWWggWggWggWggWggWggWggWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWggggggWWWWWWWWWWWWWWWWg.....",
  ".....gWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWg.....",
  ".....gWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWg.....",
  ".....wwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwww.....",
  ".....llllllllllllllllllllllssssssssssssssssssssssssssssssssssssssssssllllllllllllllllllllll.....",
  ".....lPPPPPPPPPPlPPPPPPPPPlSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSlPPPPPPPPPlPPPPPPPPPPl.....",
  ".....lLLLLLLLLLLlLLLLLLLLLlsssssssssssssssssssSAASssssssssssssssssssslLLLLLLLLLlLLLLLLLLLLl.....",
  ".....lLLLLLLLLLLlLLLLLLLLLlSSSSSSSSSSSSSSSSSSSAggASSSSSSSSSSSSSSSSSSSlLLLLLLLLLlLLLLLLLLLLl.....",
  ".....lLLLLLLLLLLlLLLLLLLLLlsssssssssssssssssssAggAssssssssssssssssssslLLLLLLLLLlLLLLLLLLLLl.....",
  ".....lLLLLLLLLLLlLLLLLLLLLlSSSSSSSSSSSSSSSSSSSAggASSSSSSSSSSSSSSSSSSSlLLLLLLLLLlLLLLLLLLLLl.....",
  ".....lpppppppppplppppppppplsssssssssssssssssssAggAssssssssssssssssssslppppppppplppppppppppl.....",
  ".....lpppppppppplppppppppplSSSSSSSSSSSSSSSSSSSSAASSSSSSSSSSSSSSSSSSSSlppppppppplppppppppppl.....",
  ".....lpppppppppplppppppppplsssssssssssssssssssssssssssssssssssssssssslppppppppplppppppppppl.....",
  ".....llllllllllllllllllllllSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSllllllllllllllllllllll.....",
  ".....gWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWg.....",
  ".....wwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwww.....",
  "..KkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkK..",
  "..KKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKK..",
  "..KnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnK..",
  "..KKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKK..",
  "..KKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKK..",
  "..KKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKK..",
  "..wWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWw..",
  "..wWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWBBBBBBBBBBBBBBBBBBBBBBBBBBWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWw..",
  "...gWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWBEEEWWWWWWWWWWWWWWWWWWWWWBWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWg...",
  "...gWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWBEETWWTTWWTTWTTWWTWWTTWTTBWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWg...",
  "...gWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWBEETTWTTWWTWWTTWWTTWTWWTTBWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWg...",
  "...gWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWBEETTWTTWWTTWTTWWTTWTTWTTBWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWg...",
  "...gWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWBEEEWWWWWWWWWWWWWWWWWWWWWBWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWg...",
  "...gWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWBBBBBBBBBBBBBBBBBBBBBBBBBBWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWg...",
  "...wwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwww...",
  "...gggggggggggggggggggggggggggggggggggggggggggggggggggggggggggggggggggggggggggggggggggggggggg...",
  "......wwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwww......",
  ".....kkmmmmmmmmmkkggggggggggggggggggggggggggggggggggggggggggggggggggggggggggggkkmmmmmmmmmkk.....",
  ".....kkkkkkkkkkkkkKKKKmKKmmKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKkkkkkkkkkkkkk.....",
  ".....kKKKKKKKKKKKkKKKKmmmmmKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKkKKKKKKKKKKKk.....",
  ".....kkkkkkkkkkkkk............................................................kkkkkkkkkkkkk.....",
  ".....kKKKKKKKKKKKk............................................................kKKKKKKKKKKKk.....",
  ".....kkkkkkkkkkkkk............................................................kkkkkkkkkkkkk.....",
  ".....kKKKKKKKKKKKk............................................................kKKKKKKKKKKKk.....",
  ".....kkkkkkkkkkkkk............................................................kkkkkkkkkkkkk.....",
  ".....kKKKKKKKKKKKk............................................................kKKKKKKKKKKKk.....",
  ".....kkkkkkkkkkkkk............................................................kkkkkkkkkkkkk.....",
  ".....kKKKKKKKKKKKk............................................................kKKKKKKKKKKKk.....",
  ".....kkkkkkkkkkkkk............................................................kkkkkkkkkkkkk.....",
  "......KKKKKKKKKKK..............................................................KKKKKKKKKKK......",
  ".......KKKKKKKKK................................................................KKKKKKKKK.......",
];

/**
 * Converts the rows into a 2D array of hex colours (or null), as described in
 * the spec. Exported so tests and tools can inspect individual pixels.
 */
export function toColorGrid(rows = PEUGEOT_ROWS, palette = PALETTE) {
  return rows.map((row) => Array.from(row, (ch) => (ch in palette ? palette[ch] : null)));
}

// First row of the tyres. Rows above are the body: it sinks on its springs
// (bounce) and leans out of corners (roll) while the tyres stay put.
export const TYRE_TOP = 63;
// Natural lines of the body: the boot lid starts under the rear window,
// the bumper under the tail lights.
const BOOT_TOP = 21;
const BUMPER_TOP = 43;
// The tyre rows alternate between these two patterns; swapping them makes
// the tread roll.
const TREAD_FIRST = 63;
const TREAD_LAST = 71;

/**
 * The sprite rows for one animation frame.
 * @param roll    -2..2: the roof leans this many steps right (+) or left (-)
 * @param tread   0/1: tyre tread phase
 * @param bounce  0/1: the body sits one pixel lower
 */
export function frameRows({ roll = 0, tread = 0, bounce = 0 } = {}, rows = PEUGEOT_ROWS) {
  const out = rows.slice();
  const blank = '.'.repeat(SPRITE_WIDTH);
  if (bounce) {
    for (let y = TYRE_TOP - 1; y >= 1; y--) out[y] = out[y - 1];
    out[0] = blank;
  }
  if (roll) {
    // The body leans in three blocks split at its natural lines, so no
    // part (a tail light, the plate) gets a kink: the glasshouse moves the
    // most, the boot lid and lights half as much, the bumper stays.
    const lean = Math.max(-2, Math.min(2, roll));
    const boot = Math.trunc(lean / 2);
    for (let y = 0; y < TYRE_TOP; y++) {
      const row = y - (bounce ? 1 : 0); // the body may have moved down
      const shift = row < BOOT_TOP ? lean : row < BUMPER_TOP ? boot : 0;
      if (shift) out[y] = shiftRow(out[y], shift);
    }
  }
  if (tread) {
    const a = rows[TREAD_FIRST];
    const b = rows[TREAD_FIRST + 1];
    for (let y = TREAD_FIRST; y <= TREAD_LAST; y++) out[y] = (y - TREAD_FIRST) % 2 ? a : b;
  }
  return out;
}

function shiftRow(row, n) {
  const pad = '.'.repeat(Math.abs(n));
  return n > 0 ? (pad + row).slice(0, row.length) : (row + pad).slice(-n);
}

// Pre-rendered 1x frames, created when first needed.
const frames = new Map();

function renderToCanvas(rows, palette) {
  const canvas = document.createElement('canvas');
  canvas.width = SPRITE_WIDTH;
  canvas.height = SPRITE_HEIGHT;
  const ctx = canvas.getContext('2d');
  const grid = toColorGrid(rows, palette);
  for (let y = 0; y < SPRITE_HEIGHT; y++) {
    for (let x = 0; x < SPRITE_WIDTH; x++) {
      const c = grid[y][x];
      if (!c) continue;
      ctx.fillStyle = c;
      ctx.fillRect(x, y, 1, 1);
    }
  }
  return canvas;
}

function getFrame(braking, frame) {
  const roll = Math.max(-2, Math.min(2, Math.round(frame.roll || 0)));
  const tread = frame.tread ? 1 : 0;
  const bounce = frame.bounce ? 1 : 0;
  const key = `${braking ? 1 : 0}${roll}${tread}${bounce}`;
  let img = frames.get(key);
  if (!img) {
    img = renderToCanvas(frameRows({ roll, tread, bounce }), braking ? BRAKE_PALETTE : PALETTE);
    frames.set(key, img);
  }
  return img;
}

/**
 * Draws the car.
 * @param ctx           canvas 2D context
 * @param x             left edge in canvas pixels
 * @param y             top edge in canvas pixels
 * @param scale         size multiplier (whole numbers keep pixels crisp)
 * @param wobbleOffset  sideways shift in sprite pixels
 * @param braking       true lights up the brake lights
 * @param frame         { roll, tread, bounce } animation frame (carmotion.js)
 */
export function drawPeugeot(ctx, x, y, scale, wobbleOffset = 0, braking = false, frame = {}) {
  const img = getFrame(braking, frame);
  ctx.imageSmoothingEnabled = false;
  const dx = Math.round(x + wobbleOffset * scale);
  const dy = Math.round(y);

  // Soft shadow under the car so it sits on the road.
  ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
  ctx.fillRect(dx + 3 * scale, dy + (SPRITE_HEIGHT - 3) * scale, (SPRITE_WIDTH - 6) * scale, 3 * scale);

  // Brake glow: a red halo behind each tail light.
  if (braking) {
    const by = (22 + (frame.bounce ? 1 : 0)) * scale;
    ctx.fillStyle = 'rgba(255, 40, 40, 0.28)';
    ctx.fillRect(dx, dy + by, 30 * scale, 13 * scale);
    ctx.fillRect(dx + 66 * scale, dy + by, 30 * scale, 13 * scale);
  }

  ctx.drawImage(img, dx, dy, SPRITE_WIDTH * scale, SPRITE_HEIGHT * scale);
  if (frame.dust) drawDust(ctx, dx, dy, scale, frame.dust);
}

// Room on each side of the car (sprite pixels) for the dust to billow out:
// the car canvas is this much wider than the sprite on both sides.
export const DUST_MARGIN = 12;

// Dust puffs at the rear tyres, three animation frames: [x, y, radius] in
// sprite pixels for the left tyre (x may be negative, into the margin); the
// right tyre is mirrored. They grow and drift outwards and upwards.
const DUST = [
  [[8, 70, 4], [1, 69, 3]],
  [[7, 68, 5], [-2, 67, 4], [13, 71, 3]],
  [[5, 66, 6], [-6, 64, 5], [12, 70, 4], [-1, 71, 3]],
];

/** Puffs of dust kicked up by the rear tyres (frame 1..3). */
export function drawDust(ctx, dx, dy, scale, frame) {
  const puffs = DUST[(frame - 1) % DUST.length];
  for (const mirror of [false, true]) {
    for (const [px, py, r] of puffs) {
      const cx = mirror ? SPRITE_WIDTH - px : px;
      // Pixel discs: light on top, a darker rim at the bottom.
      for (let y = -r; y <= r; y++) {
        const half = Math.round(Math.sqrt(Math.max(0, r * r - y * y)));
        if (!half) continue;
        const row = py + y;
        if (row >= SPRITE_HEIGHT) continue;
        ctx.fillStyle = y > r / 2 ? 'rgba(170, 166, 160, 0.85)' : 'rgba(236, 232, 226, 0.9)';
        const x0 = Math.max(-DUST_MARGIN, cx - half);
        const x1 = Math.min(SPRITE_WIDTH + DUST_MARGIN, cx + half);
        ctx.fillRect(dx + x0 * scale, dy + row * scale, (x1 - x0) * scale, scale);
      }
    }
  }
}
