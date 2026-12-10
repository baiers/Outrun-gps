/*
 * instructions.js
 * ---------------
 * Turns a routing step (an OSRM "maneuver") into what the driver sees:
 * a pixel arrow icon and a short Danish sentence, e.g.
 *
 *   { type: 'turn', modifier: 'left', name: 'Stormgade' }
 *     -> icon 'left', text 'Drej til venstre ad Stormgade'
 *   { type: 'roundabout', exit: 2, name: 'Vesterbrogade' }
 *     -> icon 'roundabout', exit 2, text 'Tag 2. afkørsel ad Vesterbrogade'
 *
 * OSRM maneuver types:
 * https://project-osrm.org/docs/v5.24.0/api/#stepmaneuver-object
 */

// modifier -> icon name (see sprites.js)
const MODIFIER_ICON = {
  uturn: 'uturn',
  'sharp right': 'sharp-right',
  right: 'right',
  'slight right': 'slight-right',
  straight: 'straight',
  'slight left': 'slight-left',
  left: 'left',
  'sharp left': 'sharp-left',
};

// modifier -> Danish direction phrase
const MODIFIER_TEXT = {
  uturn: 'Foretag en U-vending',
  'sharp right': 'Drej skarpt til højre',
  right: 'Drej til højre',
  'slight right': 'Drej let til højre',
  straight: 'Fortsæt ligeud',
  'slight left': 'Drej let til venstre',
  left: 'Drej til venstre',
  'sharp left': 'Drej skarpt til venstre',
};

const SIDE = {
  right: 'til højre',
  'slight right': 'til højre',
  'sharp right': 'til højre',
  left: 'til venstre',
  'slight left': 'til venstre',
  'sharp left': 'til venstre',
};

/** The road we end up on: name, else road number (E20), else ''. */
export function roadName(step) {
  const name = (step.name || '').trim();
  const ref = (step.ref || '').split(';')[0].trim();
  if (name && ref) return `${name} (${ref})`;
  return name || ref;
}

function ad(step) {
  const n = roadName(step);
  return n ? ` ad ${n}` : '';
}

function mod(step) {
  return step.modifier || 'straight';
}

/** Ramps, forks and merges only need "a bit left" or "a bit right". */
function sideIcon(step) {
  return mod(step).includes('left') ? 'slight-left' : 'slight-right';
}

/** " til højre" / " til venstre" / "" */
function side(step) {
  const s = SIDE[mod(step)];
  return s ? ` ${s}` : '';
}

function lowerFirst(text) {
  return text.charAt(0).toLowerCase() + text.slice(1);
}

/**
 * Returns { icon, text, exit } for a step. `exit` is the roundabout exit
 * number or null.
 */
export function describeStep(step) {
  const type = step.type || 'turn';
  const m = mod(step);
  const name = roadName(step);
  const towards = step.destinations ? ` mod ${step.destinations.split(',')[0].trim()}` : '';

  switch (type) {
    case 'depart':
      return { icon: 'straight', text: name ? `Kør ad ${name}` : 'Kør', exit: null };

    case 'arrive': {
      const where = SIDE[m];
      return {
        icon: 'arrive',
        text: where ? `Destinationen er ${where}` : 'Du er ved destinationen',
        exit: null,
      };
    }

    case 'roundabout':
    case 'rotary': {
      const exit = Number.isFinite(step.exit) ? step.exit : null;
      if (exit) return { icon: 'roundabout', text: `Tag ${exit}. afkørsel${ad(step)}`, exit };
      return { icon: 'roundabout', text: `Kør ind i rundkørslen${ad(step)}`, exit: null };
    }

    case 'roundabout turn':
      return {
        icon: MODIFIER_ICON[m] || 'straight',
        text: `I rundkørslen: ${lowerFirst(MODIFIER_TEXT[m] || 'Fortsæt')}${ad(step)}`,
        exit: null,
      };

    case 'exit roundabout':
    case 'exit rotary':
      return { icon: MODIFIER_ICON[m] || 'straight', text: `Forlad rundkørslen${ad(step)}`, exit: null };

    case 'merge':
      return { icon: sideIcon(step), text: `Flet ind${side(step)}${ad(step)}`, exit: null };

    case 'on ramp':
      return { icon: sideIcon(step), text: `Tag tilkørslen${side(step)}${towards || ad(step)}`, exit: null };

    case 'off ramp':
      return { icon: sideIcon(step), text: `Tag afkørslen${side(step)}${towards || ad(step)}`, exit: null };

    case 'fork':
      return { icon: sideIcon(step), text: `Hold${side(step) || ' ligeud'}${towards || ad(step)}`, exit: null };

    case 'end of road':
      return {
        icon: MODIFIER_ICON[m] || 'right',
        text: `For enden af vejen: ${lowerFirst(MODIFIER_TEXT[m] || 'Drej')}${ad(step)}`,
        exit: null,
      };

    case 'new name':
    case 'continue':
    case 'notification':
    case 'use lane':
      if (m === 'uturn') return { icon: 'uturn', text: `Foretag en U-vending${ad(step)}`, exit: null };
      if (m === 'straight' || type !== 'continue') {
        return { icon: MODIFIER_ICON[m] || 'straight', text: name ? `Fortsæt ad ${name}` : 'Fortsæt', exit: null };
      }
      return { icon: MODIFIER_ICON[m] || 'straight', text: `${MODIFIER_TEXT[m]}${ad(step)}`, exit: null };

    case 'turn':
    default:
      return { icon: MODIFIER_ICON[m] || 'straight', text: `${MODIFIER_TEXT[m] || 'Fortsæt'}${ad(step)}`, exit: null };
  }
}

/**
 * True for steps that are real decisions for the driver (used by demo mode
 * to slow down). Name changes on a straight road are not.
 */
export function isTurn(step) {
  if (!step) return false;
  if (step.type === 'depart') return false;
  if (step.type === 'new name' || step.type === 'continue' || step.type === 'notification') {
    return step.modifier && step.modifier !== 'straight';
  }
  return true;
}
