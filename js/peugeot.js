/*
 * peugeot.js
 * ----------
 * The player car: a white Peugeot 405 seen from behind, drawn as pixel art.
 * Modelled on the real car (AT 36 205): two-field tail lights, the grey
 * ribbed panel between them with the lion badge, PEUGEOT lettering on the
 * boot lid, a dark rubbing strip on the bumper, white lower bumper with a
 * Danish number plate (red frame, blue EU band), black door mirrors.
 * Proportions are measured on a straight rear photo of a 405 (the roof is
 * about 58% of the body width, the rear window about 80%), then the lower
 * half is flared out arcade style: the bumper and everything under it 4
 * pixels wider on each side, with the tyres moved out to match, and the
 * boot lid and tail lights almost as wide as the bumper, boxy like the
 * real car's rear (the lamps are 1 pixel in from the bumper's ends, the
 * boot lid 2). So the bumper is a little wider than the mirrors, and the
 * car stands planted on the road like the arcade racers.
 *
 * HOW TO EDIT THE CAR
 * The sprite below IS the picture: one string per row, one character per
 * pixel (104 x 74). Change a character and reload the page. The legend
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

export const SPRITE_WIDTH = 104;
export const SPRITE_HEIGHT = 74;

// prettier-ignore
export const PEUGEOT_ROWS = [
  "................................wwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwww................................",
  "...........................WWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWW...........................",
  ".......................WWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWW.......................",
  ".....................wWWKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKWWw.....................",
  "....................wWWGGGGGGGGGGGGGGGGGGGGGGRRRRRRRRRRRRRRrGGGGGGGGGGGGGGGGGGGGGWWw....................",
  "...................wWWGGGGGGGGGGGGGGGGGGGGGGGGGGRRRRGGGGGGrGGGGGGGGGGGGGGRRGGGGGGGWWw...................",
  "...................wWWGGGGGGGGGGGGGGGGGGGGGGGGGRRRRGGGGGGrGGGGGGGGGGGGGGRRGGGGGGGGWWw...................",
  "..................wWWGGGGGGGGGGGGGGGGGGGGGGGGGRRRRGGGGGGrGGGGGGGGGGGGGGRRGGGGGGGGGGWWw..................",
  ".................wWWWGGGGGGGGGGGGGGGGGGGGGGGGRRRRGGGGGGrGGGGGGGGGGGGGGRRGGGGGGGGGGGWWWw.................",
  ".................wWWGGGGGGGGGGGGGGGGGGGGGGGGRRRRGGGGGGrGGGGGGGGGGGGGGRRGGGGGGGGGGGGGWWw.................",
  "................wWWWGGGGGGGGGGGGGGGGGGGGGGGRRRRGGGGGGrGGGGGGGGGGGGGGRRGGGGGGGGGGGGGGWWWw................",
  "................wWWGGGGGGGGGGGGGGGGGGGGGGGRRRRGGGGGGrGGGGGGGGGGGGGGRRGGGGGGGGGGGGGGGGWWw................",
  "...............wWWWGGGGGGGGGGGGGGGGGGGGGGRRRRGGGGGGrGGGGGGGGGGGGGGRRGGGGGGGGGGGGGGGGGWWWw...............",
  "...............wWWWGGGGGGGGGGGGGGGGGGGGGRRRRGGGGGGrGGGGGGGGGGGGGGRRGGGGGGGGGGGGGGGGGGWWWw...............",
  "..............wWWWGGGGGGGGGGGGGGGGGGGGGRRRRGGGGGGrGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGWWWw..............",
  "..............wWWWGGGGGGGGGGGGGGGGGGGGRRRRGGGGGGrGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGWWWw..............",
  ".............wWWWGGGGGGGGGGGGGGGGGGGGRRRRGGGGGGrGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGWWWw.............",
  "....KkkkkkK.WwWWWGGGGGGGGGGGGGGGGGGGRRRRGGGGGGrGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGWWWwW.KkkkkkK....",
  "....KKKKKKKWwWWWGGGGGGGGGGGGGGGGGGGRRRRGGGGGGrGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGWWWwWKKKKKKK....",
  "....KKKKKKKkkWWWGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGWWWkkKKKKKKK....",
  "....KKKKKKKkkWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWkkKKKKKKK....",
  "....KKKKKHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHKKKKK....",
  ".....gWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWg.....",
  "....gWwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwWg....",
  "....gWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWg....",
  "....gWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWg....",
  "....gWWWWWWWWWWWWWggWggWggWggWggWggWggWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWggggggWWWWWWWWWWWWWWWWWWWWWg....",
  "....gWWWWWWWWWWWWWggWggWggWggWggWggWggWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWggggggWWWWWWWWWWWWWWWWWWWWWg....",
  "....gWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWg....",
  "....gWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWg....",
  "....wwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwww....",
  "...llllllllllllllllllllllllllllssssssssssssssssssssssssssssssssssssssssssllllllllllllllllllllllllllll...",
  "...lPPPPPPPPPPPPPPlPPPPPPPPPPPlSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSlPPPPPPPPPPPlPPPPPPPPPPPPPPl...",
  "...lLLLLLLLLLLLLLLlLLLLLLLLLLLlsssssssssssssssssssSAASssssssssssssssssssslLLLLLLLLLLLlLLLLLLLLLLLLLLl...",
  "...lLLLLLLLLLLLLLLlLLLLLLLLLLLlSSSSSSSSSSSSSSSSSSSAggASSSSSSSSSSSSSSSSSSSlLLLLLLLLLLLlLLLLLLLLLLLLLLl...",
  "...lLLLLLLLLLLLLLLlLLLLLLLLLLLlsssssssssssssssssssAggAssssssssssssssssssslLLLLLLLLLLLlLLLLLLLLLLLLLLl...",
  "...lLLLLLLLLLLLLLLlLLLLLLLLLLLlSSSSSSSSSSSSSSSSSSSAggASSSSSSSSSSSSSSSSSSSlLLLLLLLLLLLlLLLLLLLLLLLLLLl...",
  "...lpppppppppppppplppppppppppplsssssssssssssssssssAggAssssssssssssssssssslppppppppppplppppppppppppppl...",
  "...lpppppppppppppplppppppppppplSSSSSSSSSSSSSSSSSSSSAASSSSSSSSSSSSSSSSSSSSlppppppppppplppppppppppppppl...",
  "...lpppppppppppppplppppppppppplsssssssssssssssssssssssssssssssssssssssssslppppppppppplppppppppppppppl...",
  "...llllllllllllllllllllllllllllSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSllllllllllllllllllllllllllll...",
  "...gWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWg...",
  "...wwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwww...",
  "..KkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkK..",
  "..KKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKK..",
  "..KnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnK..",
  "..KKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKK..",
  "..KKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKK..",
  "..KKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKK..",
  "..wWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWw..",
  "..wWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWBBBBBBBBBBBBBBBBBBBBBBBBBBWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWw..",
  "...gWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWBEEEWWWWWWWWWWWWWWWWWWWWWBWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWg...",
  "...gWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWBEETWWTTWWTTWTTWWTWWTTWTTBWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWg...",
  "...gWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWBEETTWTTWWTWWTTWWTTWTWWTTBWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWg...",
  "...gWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWBEETTWTTWWTTWTTWWTTWTTWTTBWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWg...",
  "...gWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWBEEEWWWWWWWWWWWWWWWWWWWWWBWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWg...",
  "...gWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWBBBBBBBBBBBBBBBBBBBBBBBBBBWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWg...",
  "...wwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwww...",
  "...gggggggggggggggggggggggggggggggggggggggggggggggggggggggggggggggggggggggggggggggggggggggggggggggggg...",
  "......wwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwww......",
  ".....kkmmmmmmmmmkkggggggggggggggggggggggggggggggggggggggggggggggggggggggggggggggggggggkkmmmmmmmmmkk.....",
  ".....kkkkkkkkkkkkkKKKKKKKKmKKmmKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKkkkkkkkkkkkkk.....",
  ".....kKKKKKKKKKKKkKKKKKKKKmmmmmKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKkKKKKKKKKKKKk.....",
  ".....kkkkkkkkkkkkk....................................................................kkkkkkkkkkkkk.....",
  ".....kKKKKKKKKKKKk....................................................................kKKKKKKKKKKKk.....",
  ".....kkkkkkkkkkkkk....................................................................kkkkkkkkkkkkk.....",
  ".....kKKKKKKKKKKKk....................................................................kKKKKKKKKKKKk.....",
  ".....kkkkkkkkkkkkk....................................................................kkkkkkkkkkkkk.....",
  ".....kKKKKKKKKKKKk....................................................................kKKKKKKKKKKKk.....",
  ".....kkkkkkkkkkkkk....................................................................kkkkkkkkkkkkk.....",
  ".....kKKKKKKKKKKKk....................................................................kKKKKKKKKKKKk.....",
  ".....kkkkkkkkkkkkk....................................................................kkkkkkkkkkkkk.....",
  "......KKKKKKKKKKK......................................................................KKKKKKKKKKK......",
  ".......KKKKKKKKK........................................................................KKKKKKKKK.......",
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
 * @param turn    -2..2: the car yaws this many steps (+ = nose right); the
 *                glasshouse sits further forward than the rear end, so it
 *                moves towards the turn, the roof most (see glassShift).
 *                It replaces the roll's lean of the glasshouse.
 */
export function frameRows({ roll = 0, tread = 0, bounce = 0, turn = 0 } = {}, rows = PEUGEOT_ROWS) {
  const out = rows.slice();
  const blank = '.'.repeat(SPRITE_WIDTH);
  if (bounce) {
    for (let y = TYRE_TOP - 1; y >= 1; y--) out[y] = out[y - 1];
    out[0] = blank;
  }
  const yaw = Math.max(-2, Math.min(2, Math.round(turn || 0)));
  if (roll || yaw) {
    // The body leans in three blocks split at its natural lines, so no
    // part (a tail light, the plate) gets a kink: the glasshouse moves the
    // most, the boot lid and lights half as much, the bumper stays.
    const lean = Math.max(-2, Math.min(2, roll));
    const boot = Math.trunc(lean / 2);
    for (let y = 0; y < TYRE_TOP; y++) {
      const row = y - (bounce ? 1 : 0); // the body may have moved down
      const glass = yaw ? glassShift(yaw, row) : lean;
      const shift = row < BOOT_TOP ? glass : row < BUMPER_TOP ? boot : 0;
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

// ---------------------------------------------------------------------------
// Turning: like the arcade racers, the car yaws against the camera in a
// bend, so you see a strip of its side, on the side it turns towards: a
// car turning right swings its nose right and its tail left, which shows
// its right flank to a camera behind it. The rear stays
// the same picture; the flank is drawn next to it, its far end a little
// higher (further away, nearer the horizon).
// ---------------------------------------------------------------------------

// Room on each side of a turn frame for the flank (sprite pixels).
export const TURN_PAD = 10;
// Flank width per turn level: room for the whole side, from the tail
// light to the bonnet and the front wheel.
const FLANK_STEP = 7;
// The flank's far end rises one pixel every this many pixels.
const FLANK_RISE_EVERY = 4;
// Rows of the door mirrors, which stick out beside the glasshouse.
const MIRROR_TOP = 17;
const MIRROR_BOTTOM = 22;

/**
 * The side of the car at sprite row `y`, `j` pixels forward of the rear
 * corner, on a flank `width` pixels wide (FLANK_STEP or twice that). One
 * palette character.
 *
 * The 405 is a saloon: behind the side windows sits a broad white
 * C-pillar, then come the rear door window, the black B-pillar, the front
 * door window and the raked A-pillar; in front of that the bonnet and the
 * front wing. Below them two doors with their handles, the black rubbing
 * strip, the dark sill and the two tyres under their arches.
 */
function flankPixel(y, j, width) {
  const far = width - 1 - j; // 0 at the far end
  const f = width > FLANK_STEP ? FLANK_WIDE : FLANK;
  if (y <= 4) {
    // Roof, then the drip rail over the windows, as far as the windscreen.
    if (j > f.roof + (y >= 3 ? 1 : 0)) return '.';
    return y <= 2 ? 'w' : 'W';
  }
  if (y <= 18) {
    // The A-pillar leans forward on its way down to the bonnet.
    const a = f.aTop + Math.round(((f.aBottom - f.aTop) * (y - 5)) / 13);
    if (j > a) return y >= BONNET_TOP ? 'w' : '.'; // the bonnet in front of the windscreen
    if (j === a) return 'w';
    const c = f.glass[j] || 'G';
    return c === 'G' && y === 5 ? 'K' : c; // the door frames along the top
  }
  if (y <= 21) return 'W'; // shoulder line under the windows, the bonnet's edge
  if (y === 22) return 'H';
  if (far === 0) return y >= 57 ? '.' : 'g'; // the front corner in shadow
  const line = j === f.doorGap || j === f.frontEdge; // shut lines of the front door
  const arch = j >= f.frontTyre[0] && j <= f.frontTyre[1];
  if (y <= 41) {
    if (j === 0 && y >= 31) return y === 31 || y === 41 ? 'l' : y <= 35 ? 'L' : 'p'; // the light wraps round
    if (j === 1 && y >= 31) return 'l';
    if (y === FLANK_HANDLE_ROW && f.handles.includes(j)) return 'K';
    return line ? 'g' : 'w';
  }
  if (y === 42) return 'w';
  if (y <= 48) {
    if (j < 3) return y === 45 ? 'n' : 'K'; // rear bumper corner
    if (y >= 44 && y <= 46) return 'K'; // black rubbing strip, bumper to bumper
    return line ? 'g' : 'w';
  }
  if (y <= 56) {
    if (arch && y >= 54) return 'k'; // the front wheel arch
    return line && !arch ? 'g' : 'w';
  }
  if (y <= 58) return arch ? 'k' : 'g';
  if (y <= 62) return 'k'; // sill and the shadow under it
  // Tyres: the rear tyre's wall, the gap under the car, the front tyre.
  if (j < 2) return y <= 71 ? 'k' : 'K';
  if (arch && y <= 71) return y >= 66 && y <= 68 && f.hub.includes(j) ? 'm' : 'k';
  return '.';
}

// The flank's layout at the two turn levels, rear corner first (j):
// roof and drip rail end over the windscreen; glass: w = C-pillar, G =
// glass, K = B-pillar (glass on to the A-pillar); the A-pillar runs from
// aTop at the roof to aBottom at the bonnet; the shut lines under the
// B-pillar and at the front door's front edge; the door handles, one at the
// back of each door; the front tyre and its hub.
const FLANK = {
  roof: 4, glass: 'wwGK', aTop: 5, aBottom: 5,
  doorGap: 3, frontEdge: 5, handles: [2, 4], frontTyre: [5, 6], hub: [],
};
const FLANK_WIDE = {
  roof: 8, glass: 'wwwGGGK', aTop: 9, aBottom: 11,
  doorGap: 6, frontEdge: 11, handles: [5, 9], frontTyre: [10, 13], hub: [11, 12],
};
// Rows: the door handles, and the top of the bonnet beside the windscreen.
const FLANK_HANDLE_ROW = 25;
const BONNET_TOP = 17;
// A row of the boot lid, as wide as the wing the bonnet sits on.
const BONNET_WING_ROW = 25;

/** Index of the body's outermost pixel in `row` on one side (mirrors excluded). */
function bodyEdge(row, y, right) {
  const skip = y >= MIRROR_TOP && y <= MIRROR_BOTTOM ? 'Kk.' : '.';
  if (right) {
    for (let x = row.length - 1; x >= 0; x--) if (!skip.includes(row[x])) return x;
  } else {
    for (let x = 0; x < row.length; x++) if (!skip.includes(row[x])) return x;
  }
  return -1;
}

/**
 * A turn frame: `rows` (a frame from frameRows) widened by TURN_PAD on each
 * side, with the flank of turn level `turn` (-2..2, + = turning right,
 * showing the right flank). The rear moves half the flank's width to the
 * other side, so the car as a whole stays centred.
 */
export function turnRows(rows, turn) {
  const width = SPRITE_WIDTH + 2 * TURN_PAD;
  const level = Math.max(-2, Math.min(2, Math.round(turn || 0)));
  const flank = Math.abs(level) * FLANK_STEP;
  const right = level > 0;
  const half = Math.floor(flank / 2);
  const offset = TURN_PAD + (right ? -half : half);
  const grid = rows.map(() => Array(width).fill('.'));

  // The door mirrors are lifted off and put back where the turned car has them.
  const mirrors = [];
  rows.forEach((row, y) => {
    let chars = Array.from(row);
    if (flank && y >= MIRROR_TOP && y <= MIRROR_BOTTOM) {
      const l = bodyEdge(row, y, false);
      const r = bodyEdge(row, y, true);
      mirrors.push({ y, left: row.slice(0, l), right: row.slice(r + 1), l, r });
      chars = chars.map((c, x) => (x < l || x > r ? '.' : c));
    }
    chars.forEach((c, x) => {
      if (c !== '.') grid[y][x + offset] = c;
    });
  });

  if (flank) {
    const rise = (j) => Math.floor((j + 1) / FLANK_RISE_EVERY);
    const drawn = rows.map(() => new Uint8Array(width));
    rows.forEach((row, y) => {
      const edge = bodyEdge(row, y, right);
      if (edge < 0) return;
      for (let j = 0; j < flank; j++) {
        const c = flankPixel(y, j, flank);
        const gy = y - rise(j);
        const gx = offset + (right ? edge + 1 + j : edge - 1 - j);
        if (c !== '.' && gy >= 0 && grid[gy][gx] === '.') {
          grid[gy][gx] = c;
          drawn[gy][gx] = 1;
        }
      }
    });
    // The bonnet: the glasshouse sits inside the body's width, so its flank
    // ends short of the car's front. In front of the windscreen the bonnet
    // runs on to the front, as far as the wing below it.
    const wing = bodyEdge(rows[BONNET_WING_ROW], BONNET_WING_ROW, right);
    for (let y = BONNET_TOP; y < BOOT_TOP; y++) {
      for (let j = 0; j < flank; j++) {
        const gy = y - rise(j);
        const gx = offset + (right ? wing + 1 + j : wing - 1 - j);
        if (gy >= 0 && grid[gy][gx] === '.') {
          grid[gy][gx] = y === BONNET_TOP ? 'W' : 'w';
          drawn[gy][gx] = 1;
        }
      }
    }
    // Where the body steps out (the rear window's slope, the mirrors, the
    // bumper) the risen columns leave a pixel or two of the flank empty:
    // fill them from the flank above, else from below.
    const solid = (y, x) => y >= 0 && y < rows.length && grid[y][x] !== '.';
    for (let x = 0; x < width; x++) {
      for (let y = 1; y < rows.length - 1; y++) {
        if (grid[y][x] !== '.' || !solid(y - 1, x)) continue;
        const gap = solid(y + 1, x) ? 1 : solid(y + 2, x) ? 2 : 0;
        if (!gap || !(drawn[y - 1][x] || drawn[y + gap][x])) continue;
        const c = drawn[y - 1][x] ? grid[y - 1][x] : grid[y + gap][x];
        for (let k = 0; k < gap; k++) {
          grid[y + k][x] = c;
          drawn[y + k][x] = 1;
        }
      }
    }
    // The mirror on the flank side sits on the front door at the foot of
    // the A-pillar; the other one tucks in towards the glasshouse, behind
    // the body.
    const at = (flank > FLANK_STEP ? FLANK_WIDE : FLANK).aBottom - 2;
    const up = rise(at);
    for (const m of mirrors) {
      const near = right ? m.right : m.left;
      const farSide = right ? m.left : m.right;
      const nx = right ? offset + m.r + 1 + at : offset + m.l - 1 - at - near.length + 1;
      Array.from(near).forEach((c, i) => {
        if (c !== '.' && m.y - up >= 0) grid[m.y - up][nx + i] = c;
      });
      const fx = right ? offset + half : offset + m.r + 1 - half;
      Array.from(farSide).forEach((c, i) => {
        const gx = fx + i;
        if (c !== '.' && grid[m.y][gx] === '.') grid[m.y][gx] = c;
      });
    }
  }
  return grid.map((r) => r.join(''));
}

/**
 * How far (sprite pixels, + = right) the glasshouse row `row` moves when the
 * car yaws `turn` steps: seen from behind, a car turning right shows its
 * right side, and everything further forward than the rear end moves right
 * with it, the rear window's base by GLASS_YAW[level][0], the roof by
 * GLASS_YAW[level][1]. So the side windows line up over the flank and the
 * boot lid shows its length on the other side.
 */
export function glassShift(turn, row) {
  const level = Math.max(-2, Math.min(2, Math.round(turn || 0)));
  if (!level) return 0;
  const [base, roof] = GLASS_YAW[Math.abs(level)];
  const up = Math.max(0, Math.min(1, (BOOT_TOP - 1 - row) / (BOOT_TOP - 1)));
  return Math.sign(level) * Math.round(base + (roof - base) * up);
}

// Glasshouse shift per turn level: [at the rear window's base, at the roof].
// (The door mirrors at rows 17 to 20 must stay inside the sprite's width.)
const GLASS_YAW = [
  [0, 0],
  [2, 4],
  [4, 7],
];

function shiftRow(row, n) {
  const pad = '.'.repeat(Math.abs(n));
  return n > 0 ? (pad + row).slice(0, row.length) : (row + pad).slice(-n);
}

// Pre-rendered 1x frames, created when first needed.
const frames = new Map();

function renderToCanvas(rows, palette) {
  const canvas = document.createElement('canvas');
  canvas.width = rows[0].length;
  canvas.height = SPRITE_HEIGHT;
  const ctx = canvas.getContext('2d');
  const grid = toColorGrid(rows, palette);
  for (let y = 0; y < SPRITE_HEIGHT; y++) {
    for (let x = 0; x < canvas.width; x++) {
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
  const turn = Math.max(-2, Math.min(2, Math.round(frame.turn || 0)));
  const tread = frame.tread ? 1 : 0;
  const bounce = frame.bounce ? 1 : 0;
  const key = `${braking ? 1 : 0}${roll}${turn}${tread}${bounce}`;
  let img = frames.get(key);
  if (!img) {
    img = renderToCanvas(turnRows(frameRows({ roll, tread, bounce, turn }), turn), braking ? BRAKE_PALETTE : PALETTE);
    frames.set(key, img);
  }
  return img;
}

/** How far the rear moves sideways in a turn frame (sprite pixels, + = right). */
export function turnShift(turn) {
  const level = Math.max(-2, Math.min(2, Math.round(turn || 0)));
  const half = Math.floor((Math.abs(level) * FLANK_STEP) / 2);
  return level > 0 ? -half : level < 0 ? half : 0;
}

/**
 * Draws the car.
 * @param ctx           canvas 2D context
 * @param x             left edge in canvas pixels
 * @param y             top edge in canvas pixels
 * @param scale         size multiplier (whole numbers keep pixels crisp)
 * @param wobbleOffset  sideways shift in sprite pixels
 * @param braking       true lights up the brake lights
 * @param frame         { turn, roll, tread, bounce, dust } animation frame (carmotion.js)
 *
 * In a turn frame the car is up to TURN_PAD pixels wider on each side, so
 * leave that much room around (x, y); renderer.js does (DUST_MARGIN).
 */
export function drawPeugeot(ctx, x, y, scale, wobbleOffset = 0, braking = false, frame = {}) {
  const img = getFrame(braking, frame);
  ctx.imageSmoothingEnabled = false;
  const dx = Math.round(x + wobbleOffset * scale);
  const dy = Math.round(y);
  const flank = Math.abs(Math.max(-2, Math.min(2, Math.round(frame.turn || 0)))) * FLANK_STEP;
  const rx = dx + turnShift(frame.turn) * scale; // where the rear is drawn

  // Soft shadow under the car so it sits on the road.
  ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
  const sx = rx + (frame.turn > 0 ? 3 : 3 - flank) * scale;
  ctx.fillRect(sx, dy + (SPRITE_HEIGHT - 3) * scale, (SPRITE_WIDTH - 6 + flank) * scale, 3 * scale);

  // Brake glow: a red halo behind each tail light.
  if (braking) {
    const by = (22 + (frame.bounce ? 1 : 0)) * scale;
    ctx.fillStyle = 'rgba(255, 40, 40, 0.28)';
    ctx.fillRect(rx + 3 * scale, dy + by, 32 * scale, 13 * scale);
    ctx.fillRect(rx + (SPRITE_WIDTH - 35) * scale, dy + by, 32 * scale, 13 * scale);
  }

  ctx.drawImage(img, dx - TURN_PAD * scale, dy, img.width * scale, SPRITE_HEIGHT * scale);
  if (frame.dust) drawDust(ctx, rx, dy, scale, frame.dust);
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
