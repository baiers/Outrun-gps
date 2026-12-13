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
 * @param turn    -2..2: the car yaws this many steps (+ = nose right). The
 *                glasshouse then keeps still here: turnRows moves it
 *                towards the turn instead of the roll's lean.
 * @param rows    the picture, PEUGEOT_ROWS or a squeezed copy (squeezeRows)
 */
export function frameRows({ roll = 0, tread = 0, bounce = 0, turn = 0 } = {}, rows = PEUGEOT_ROWS) {
  const out = rows.slice();
  const blank = '.'.repeat(rows[0].length);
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
      const shift = row < BOOT_TOP ? (yaw ? 0 : lean) : row < BUMPER_TOP ? boot : 0;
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
// bend, so you see its side, on the side it turns towards: a car turning
// right swings its nose right and its tail left, which shows its right
// flank to a camera behind it. The rear stays the same picture, a little
// narrower (seen at an angle); the flank is drawn next to it, its far end
// higher (further away, nearer the horizon), the glasshouse moves towards
// the turn and the whole car stays centred.
// ---------------------------------------------------------------------------

// Room on each side of a turn frame for the flank (sprite pixels).
export const TURN_PAD = 14;
// Flank width per turn level (14 or 28 pixels): the whole side, from the
// tail light to the bonnet and the front wheel.
const FLANK_STEP = 14;
// The flank's far end rises one pixel every this many pixels: the roof is
// nearer the horizon than the tyres, so it rises least and the side tapers
// towards the front like a real car's in perspective.
const RISE_GLASS = 8;
const RISE_BODY = 5;
const RISE_TYRES = 4;
// The last row that rises with the glasshouse: the shoulder line and its
// crease, so the tiers meet on plain white.
const SHOULDER_LAST = 22;
// Rows of the door mirrors, which stick out beside the glasshouse.
const MIRROR_TOP = 17;
const MIRROR_BOTTOM = 22;

// Seen at an angle the rear end is a little narrower, its far half most.
// The columns dropped from PEUGEOT_ROWS per turn level, turning right and
// turning left: in every row each lies inside a run of five or more equal
// pixels, so no detail is lost (the lettering, the plate, the lamps' ribs).
const SQUEEZE = {
  right: [[], [8, 77], [7, 8, 9, 77]],
  left: [[], [95, 9], [94, 95, 96, 9]],
};

function squeezed(level) {
  return SQUEEZE[level > 0 ? 'right' : 'left'][Math.abs(level)];
}

/** PEUGEOT_ROWS (or `rows`) squeezed for turn level `turn`. */
export function squeezeRows(rows, turn) {
  const drop = new Set(squeezed(clampLevel(turn)));
  if (!drop.size) return rows;
  return rows.map((row) => Array.from(row).filter((_, x) => !drop.has(x)).join(''));
}

// The side at full turn, in pixels forward of the rear corner (J, counted
// from the boot lid's edge); half a turn halves it.
//   cPillar     white C-pillar behind the rear door window
//   bPillar     the B-pillar at the roof and at the window's base
//   aPillar     the A-pillar at the roof and at the bonnet (it leans forward)
//   pillar      width of the B- and A-pillars
//   rearEdge, bGap, frontEdge   shut lines: the rear door's back edge,
//               between the doors, the front door's front edge
//   rearWheel   half width (the wheel sits against the rear tyre's edge)
//   frontWheel  [centre, half width]: seen at an angle a wheel is a narrow
//               ellipse, WHEEL_RADIUS rows high; at half a turn no less than
//               WHEEL_MIN wide, so it still reads as a wheel
const SIDE = {
  cPillar: 3, bPillar: [9, 11], aPillar: [13, 18], pillar: 2,
  rearEdge: 6, bGap: 12, frontEdge: 19,
  rearWheel: 2.5, frontWheel: [22.5, 3.5],
};
const WHEEL_MIN = [1.75, 2.25];
const SIDE_WIDTH = 28;
// The wheels' centre row and radius: they show under their arches, which
// reach up to just under the rubbing strip.
const WHEEL_ROW = 62;
const WHEEL_RADIUS = 10.5;
// Rows: the door handles, and the top of the bonnet beside the windscreen.
const FLANK_HANDLE_ROW = 25;
const BONNET_TOP = 17;
// A row of the boot lid: its edge is the rear corner the flank starts at.
const BONNET_WING_ROW = 25;

const layouts = new Map();

/** SIDE scaled to a flank `width` pixels wide. */
function sideLayout(width) {
  let l = layouts.get(width);
  if (l) return l;
  const k = width / SIDE_WIDTH;
  const at = (v) => Math.round(v * k);
  const size = (v) => Math.max(1, at(v));
  const pair = (p) => p.map(at);
  l = {
    width,
    cPillar: size(SIDE.cPillar), bPillar: pair(SIDE.bPillar), aPillar: pair(SIDE.aPillar), pillar: size(SIDE.pillar),
    rearEdge: at(SIDE.rearEdge), bGap: at(SIDE.bGap), frontEdge: at(SIDE.frontEdge),
    rearWheel: Math.max(WHEEL_MIN[0], SIDE.rearWheel * k),
    frontWheel: [SIDE.frontWheel[0] * k, Math.max(WHEEL_MIN[1], SIDE.frontWheel[1] * k)],
  };
  layouts.set(width, l);
  return l;
}

/**
 * The side of the car at sprite row `y` (as in PEUGEOT_ROWS), `J` pixels
 * forward of the rear corner and `j` pixels out from this row's own edge,
 * on the flank `l` (sideLayout). One palette character.
 *
 * The 405 is a saloon: behind the side windows sits a white C-pillar, then
 * come the rear door window, the black B-pillar, the front door window and
 * the raked A-pillar; in front of that the bonnet. Below them two doors
 * with their handles, the black rubbing strip and the dark sill; the
 * wheels are drawn over it (wheelPixel).
 */
function flankPixel(y, J, j, l) {
  const t = Math.max(0, Math.min(1, (y - 5) / 13));
  const a = Math.round(l.aPillar[0] + (l.aPillar[1] - l.aPillar[0]) * t);
  if (y <= 4) {
    // Roof, then the drip rail over the windows, as far as the windscreen.
    if (J > a + (y >= 3 ? 1 : 0)) return '.';
    return y <= 2 ? 'w' : 'W';
  }
  if (y <= 18) {
    if (J >= a + l.pillar) return y >= BONNET_TOP ? (y === BONNET_TOP ? 'W' : 'w') : '.'; // the bonnet
    if (J >= a || j < l.cPillar) return 'w';
    const b = Math.round(l.bPillar[0] + (l.bPillar[1] - l.bPillar[0]) * t);
    if (J >= b && J < b + l.pillar) return 'K';
    return y === 5 ? 'K' : 'G'; // the door frames along the top
  }
  if (y <= 21) return 'W'; // shoulder line under the windows
  if (y === 22) return 'H';
  if (J === l.width - 1) return y >= 57 ? '.' : 'g'; // the front corner in shadow
  const line = J === l.rearEdge || J === l.bGap || J === l.frontEdge;
  if (y <= 41) {
    if (j === 0 && y >= 31) return y === 31 || y === 41 ? 'l' : y <= 35 ? 'L' : 'p'; // the light wraps round
    if (j === 1 && y >= 31) return 'l';
    // The door handles, at the back of each door.
    const handle = (J > l.rearEdge && J <= l.rearEdge + l.pillar) || (J > l.bGap && J <= l.bGap + l.pillar);
    if (y === FLANK_HANDLE_ROW && handle) return 'K';
    return line ? 'g' : 'w';
  }
  if (y === 42) return 'w';
  if (y <= 48) {
    if (j < 3) return y === 45 ? 'n' : 'K'; // rear bumper corner
    if (y >= 44 && y <= 46) return 'K'; // black rubbing strip, bumper to bumper
    return line ? 'g' : 'w';
  }
  if (y <= 56) return line ? 'g' : 'w';
  if (y <= 58) return 'g';
  if (y <= 62) return 'k'; // sill and the shadow under it
  return '.'; // under the car, between the wheels
}

/**
 * A wheel on the flank at sprite row `y`, `u` half widths and `v` radii
 * from its centre: the tyre, the silver rim and the dark arch around the
 * top. null outside.
 */
function wheelPixel(y, u, v) {
  const r = Math.hypot(u, v);
  if (r <= 1) return r <= 0.3 ? 'n' : r <= 0.6 ? 'm' : 'k';
  return r <= 1.3 && y < WHEEL_ROW ? 'K' : null;
}

/** Index of the body's outermost pixel in `row` on one side (mirrors excluded). */
function bodyEdge(row, mirrorRow, right) {
  const skip = mirrorRow ? 'Kk.' : '.';
  if (right) {
    for (let x = row.length - 1; x >= 0; x--) if (!skip.includes(row[x])) return x;
  } else {
    for (let x = 0; x < row.length; x++) if (!skip.includes(row[x])) return x;
  }
  return -1;
}

function clampLevel(turn) {
  return Math.max(-2, Math.min(2, Math.round(turn || 0)));
}

/**
 * A turn frame: `rows` (a frame from frameRows, of PEUGEOT_ROWS squeezed
 * for this turn) widened by TURN_PAD on each side, with the flank of turn
 * level `turn` (-2..2, + = turning right, showing the right flank). The
 * glasshouse moves towards the turn (glassShift); `bounce` says whether the
 * frame's body sits a pixel lower. The rear moves to the other side, so the
 * car as a whole stays centred (turnShift).
 */
export function turnRows(rows, turn, bounce = 0) {
  const width = SPRITE_WIDTH + 2 * TURN_PAD;
  const level = clampLevel(turn);
  const flank = Math.abs(level) * FLANK_STEP;
  const right = level > 0;
  const dir = right ? 1 : -1;
  const offset = TURN_PAD + turnShift(level);
  const grid = rows.map(() => Array(width).fill('.'));
  // A frame row's row in PEUGEOT_ROWS: the body may sit a pixel lower.
  const source = (y) => (y >= TYRE_TOP ? y : y - (bounce ? 1 : 0));
  const isMirrorRow = (y) => source(y) >= MIRROR_TOP && source(y) <= MIRROR_BOTTOM;

  // The door mirrors are lifted off and put back where the turned car has
  // them; the glasshouse moves towards the turn.
  const mirrors = [];
  rows.forEach((row, y) => {
    let chars = Array.from(row);
    if (flank && isMirrorRow(y)) {
      const l = bodyEdge(row, true, false);
      const r = bodyEdge(row, true, true);
      chars.forEach((c, x) => {
        if (c !== '.' && (x < l || x > r)) mirrors.push({ y, x, c, near: right === x > r });
      });
      chars = chars.map((c, x) => (x < l || x > r ? '.' : c));
    }
    const s = source(y);
    const shift = flank && s >= 0 && s < BOOT_TOP ? glassShift(level, s) : 0;
    chars.forEach((c, x) => {
      if (c !== '.') grid[y][x + offset + shift] = c;
    });
  });
  if (!flank) return grid.map((r) => r.join(''));

  const l = sideLayout(flank);
  const rise = (J, s) => {
    if (J < 0) return 0;
    const every = s <= SHOULDER_LAST ? RISE_GLASS : s < TYRE_TOP ? RISE_BODY : RISE_TYRES;
    return Math.floor((J + 1) / every);
  };
  const edgeOf = (y) => bodyEdge(grid[y].join(''), false, right);
  // The rear corner: the boot lid's edge.
  const corner = edgeOf(BONNET_WING_ROW + (bounce ? 1 : 0));
  const drawn = rows.map(() => new Uint8Array(width));
  rows.forEach((_, y) => {
    const s = source(y);
    const edge = edgeOf(y);
    if (s < 0 || edge < 0) return;
    for (let x = edge + dir; dir * (x - corner) <= flank; x += dir) {
      const J = dir * (x - corner) - 1;
      const c = flankPixel(s, J, dir * (x - edge) - 1, l);
      const gy = y - rise(J, s);
      if (c !== '.' && gy >= 0 && grid[gy][x] === '.') {
        grid[gy][x] = c;
        drawn[gy][x] = 1;
      }
    }
  });
  // Where the body steps out (the rear window's slope, the bumper) the
  // risen columns leave a pixel or two of the flank empty: fill them from
  // the flank above, else from below.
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
  // The wheels, each under its arch: drawn over the flank, all risen as
  // much as the ground under its centre. The rear one sits against the
  // rear tyre seen from behind.
  const tyre = dir * (edgeOf(TYRE_TOP + 2) - corner) - 1;
  for (const [c, a] of [[tyre + l.rearWheel, l.rearWheel], l.frontWheel]) {
    const up = rise(Math.round(c), TYRE_TOP);
    for (let J = Math.floor(c - 1.3 * a); J <= Math.ceil(c + 1.3 * a); J++) {
      const x = corner + dir * (J + 1);
      for (let y = Math.floor(WHEEL_ROW - 1.3 * WHEEL_RADIUS); y < SPRITE_HEIGHT - 1; y++) {
        const ch = wheelPixel(y, (J - c) / a, (y - WHEEL_ROW) / WHEEL_RADIUS);
        const gy = y - up;
        if (ch && gy >= 0 && (grid[gy][x] === '.' || drawn[gy][x])) grid[gy][x] = ch;
      }
    }
  }
  // The mirror on the flank side sits on the front door at the foot of the
  // A-pillar; the other one is as far forward on the far side, mostly
  // hidden behind the glasshouse.
  const near = mirrors.filter((m) => m.near);
  if (near.length) {
    const inner = right ? Math.min(...near.map((m) => m.x)) : Math.max(...near.map((m) => m.x));
    const at = l.aPillar[1] - 3;
    const up = rise(at, MIRROR_TOP);
    const dx = corner + dir * (at + 1) - (inner + offset);
    for (const m of near) {
      const gy = m.y - up;
      if (gy >= 0) grid[gy][m.x + offset + dx] = m.c;
    }
  }
  const far = Math.round((l.aPillar[1] * 3) / 4) * dir;
  for (const m of mirrors) {
    if (m.near) continue;
    const gx = m.x + offset + far;
    if (grid[m.y][gx] === '.') grid[m.y][gx] = m.c;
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
  const level = clampLevel(turn);
  if (!level) return 0;
  const [base, roof] = GLASS_YAW[Math.abs(level)];
  const up = Math.max(0, Math.min(1, (BOOT_TOP - 1 - row) / (BOOT_TOP - 1)));
  return Math.sign(level) * Math.round(base + (roof - base) * up);
}

// Glasshouse shift per turn level: [at the rear window's base, at the roof].
const GLASS_YAW = [
  [0, 0],
  [4, 7],
  [7, 13],
];

function shiftRow(row, n) {
  const pad = '.'.repeat(Math.abs(n));
  return n > 0 ? (pad + row).slice(0, row.length) : (row + pad).slice(-n);
}

/**
 * The sprite rows of an animation frame (see drawPeugeot), turn frames
 * included: SPRITE_WIDTH + 2 * TURN_PAD wide.
 */
export function carRows({ roll = 0, tread = 0, bounce = 0, turn = 0 } = {}) {
  const level = clampLevel(turn);
  return turnRows(frameRows({ roll, tread, bounce, turn: level }, squeezeRows(PEUGEOT_ROWS, level)), level, bounce);
}

/** How far the rear moves sideways in a turn frame (sprite pixels, + = right). */
export function turnShift(turn) {
  const level = clampLevel(turn);
  if (!level) return 0;
  const flank = Math.abs(level) * FLANK_STEP;
  const squeeze = squeezed(level).length;
  return level > 0 ? Math.round((squeeze - flank) / 2) : Math.round((squeeze + flank) / 2);
}

/** Width of the rear in a turn frame: seen at an angle it is a little narrower. */
export function rearWidth(turn) {
  const level = clampLevel(turn);
  return level ? SPRITE_WIDTH - squeezed(level).length : SPRITE_WIDTH;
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
  const roll = clampLevel(frame.roll);
  const turn = clampLevel(frame.turn);
  const tread = frame.tread ? 1 : 0;
  const bounce = frame.bounce ? 1 : 0;
  const key = `${braking ? 1 : 0}${roll}${turn}${tread}${bounce}`;
  let img = frames.get(key);
  if (!img) {
    img = renderToCanvas(carRows({ roll, tread, bounce, turn }), braking ? BRAKE_PALETTE : PALETTE);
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
 * @param frame         { turn, roll, tread, bounce, dust } animation frame (carmotion.js)
 *
 * In a turn frame the car reaches past the sprite's sides (TURN_PAD), so
 * leave room around (x, y); renderer.js does (DUST_MARGIN).
 */
export function drawPeugeot(ctx, x, y, scale, wobbleOffset = 0, braking = false, frame = {}) {
  const img = getFrame(braking, frame);
  ctx.imageSmoothingEnabled = false;
  const dx = Math.round(x + wobbleOffset * scale);
  const dy = Math.round(y);
  const turn = clampLevel(frame.turn);
  const flank = Math.abs(turn) * FLANK_STEP;
  const rear = rearWidth(turn);
  const rx = dx + turnShift(turn) * scale; // where the rear is drawn

  // Soft shadow under the car so it sits on the road.
  ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
  const sx = rx + (turn > 0 ? 3 : 3 - flank) * scale;
  ctx.fillRect(sx, dy + (SPRITE_HEIGHT - 3) * scale, (rear - 6 + flank) * scale, 3 * scale);

  // Brake glow: a red halo behind each tail light (in a turn frame each
  // half of the rear may be a little narrower, see SQUEEZE).
  if (braking) {
    const by = (22 + (frame.bounce ? 1 : 0)) * scale;
    const lost = squeezed(turn);
    const left = lost.filter((c) => c < SPRITE_WIDTH / 2).length;
    const right = lost.length - left;
    ctx.fillStyle = 'rgba(255, 40, 40, 0.28)';
    ctx.fillRect(rx + 3 * scale, dy + by, (32 - left) * scale, 13 * scale);
    ctx.fillRect(rx + (rear - 35 + right) * scale, dy + by, (32 - right) * scale, 13 * scale);
  }

  ctx.drawImage(img, dx - TURN_PAD * scale, dy, img.width * scale, SPRITE_HEIGHT * scale);
  if (frame.dust) drawDust(ctx, rx, dy, scale, frame.dust, rear);
}

// Room on each side of the car (sprite pixels) for the dust to billow out
// and for the side of the car in a turn frame: the car canvas is this much
// wider than the sprite on both sides.
export const DUST_MARGIN = 24;

// Dust puffs at the rear tyres, three animation frames: [x, y, radius] in
// sprite pixels for the left tyre (x may be negative, into the margin); the
// right tyre is mirrored. They grow and drift outwards and upwards.
const DUST = [
  [[8, 70, 4], [1, 69, 3]],
  [[7, 68, 5], [-2, 67, 4], [13, 71, 3]],
  [[5, 66, 6], [-6, 64, 5], [12, 70, 4], [-1, 71, 3]],
];

/** Puffs of dust kicked up by the rear tyres (frame 1..3), the rear `width` pixels wide. */
export function drawDust(ctx, dx, dy, scale, frame, width = SPRITE_WIDTH) {
  const puffs = DUST[(frame - 1) % DUST.length];
  for (const mirror of [false, true]) {
    for (const [px, py, r] of puffs) {
      const cx = mirror ? width - px : px;
      // Pixel discs: light on top, a darker rim at the bottom.
      for (let y = -r; y <= r; y++) {
        const half = Math.round(Math.sqrt(Math.max(0, r * r - y * y)));
        if (!half) continue;
        const row = py + y;
        if (row >= SPRITE_HEIGHT) continue;
        ctx.fillStyle = y > r / 2 ? 'rgba(170, 166, 160, 0.85)' : 'rgba(236, 232, 226, 0.9)';
        const x0 = Math.max(-DUST_MARGIN, cx - half);
        const x1 = Math.min(width + DUST_MARGIN, cx + half);
        ctx.fillRect(dx + x0 * scale, dy + row * scale, (x1 - x0) * scale, scale);
      }
    }
  }
}
