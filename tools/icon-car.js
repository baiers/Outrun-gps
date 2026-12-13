/*
 * icon-car.js
 * -----------
 * The app icons' car (tools/make-icons.py): a white Peugeot 405 seen from
 * behind, drawn as pixel art, modelled on the real car (AT 36 205): two-
 * field tail lights, the grey ribbed panel between them with the lion
 * badge, PEUGEOT lettering on the boot lid, a dark rubbing strip on the
 * bumper, a Danish number plate, black door mirrors. Up to version 1.3 this
 * was the car in the game too; since 1.4 the game draws the car from a
 * sheet of rendered frames (js/carsprite.js).
 *
 * HOW TO EDIT THE ICON CAR
 * The sprite below IS the picture: one string per row, one character per
 * pixel (104 x 74). Change a character and run python3 tools/make-icons.py.
 * The legend (PALETTE) maps characters to colours. '.' means transparent.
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
  L: '#b00000', // baglygte
  P: '#e85050', // baglygte highlight
  p: '#f0c4c4',
  S: '#5a5a5a',
  s: '#3a3a3a',
  A: '#c8c8d0',
  B: '#cc0000',
  E: '#1a3a99',
  T: '#202020',
};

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
