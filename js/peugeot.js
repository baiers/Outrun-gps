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

// Pre-rendered 1x images (normal and braking), created lazily.
let images = null;

function renderToCanvas(palette) {
  const canvas = document.createElement('canvas');
  canvas.width = SPRITE_WIDTH;
  canvas.height = SPRITE_HEIGHT;
  const ctx = canvas.getContext('2d');
  const grid = toColorGrid(PEUGEOT_ROWS, palette);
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

function getImages() {
  if (!images) images = { normal: renderToCanvas(PALETTE), brake: renderToCanvas(BRAKE_PALETTE) };
  return images;
}

/**
 * Draws the car.
 * @param ctx           canvas 2D context
 * @param x             left edge in canvas pixels
 * @param y             top edge in canvas pixels
 * @param scale         size multiplier (whole numbers keep pixels crisp)
 * @param wobbleOffset  sideways shake in sprite pixels (see app.js)
 * @param braking       true lights up the brake lights
 */
export function drawPeugeot(ctx, x, y, scale, wobbleOffset = 0, braking = false) {
  const img = getImages();
  ctx.imageSmoothingEnabled = false;
  const dx = Math.round(x + wobbleOffset * scale);
  const dy = Math.round(y);

  // Soft shadow under the car so it sits on the road.
  ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
  ctx.fillRect(dx + 3 * scale, dy + (SPRITE_HEIGHT - 3) * scale, (SPRITE_WIDTH - 6) * scale, 3 * scale);

  // Brake glow: a red halo behind each tail light.
  if (braking) {
    ctx.fillStyle = 'rgba(255, 40, 40, 0.28)';
    ctx.fillRect(dx, dy + 22 * scale, 30 * scale, 13 * scale);
    ctx.fillRect(dx + 66 * scale, dy + 22 * scale, 30 * scale, 13 * scale);
  }

  ctx.drawImage(braking ? img.brake : img.normal, dx, dy, SPRITE_WIDTH * scale, SPRITE_HEIGHT * scale);
}
