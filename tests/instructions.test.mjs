import { test } from 'node:test';
import assert from 'node:assert/strict';
import { describeStep, isTurn, roadName } from '../js/instructions.js';

const d = (step) => describeStep(step);

test('turns', () => {
  assert.deepEqual(d({ type: 'turn', modifier: 'left', name: 'Stormgade' }), {
    icon: 'left',
    text: 'Drej til venstre ad Stormgade',
    exit: null,
  });
  assert.equal(d({ type: 'turn', modifier: 'sharp right', name: '' }).text, 'Drej skarpt til højre');
  assert.equal(d({ type: 'turn', modifier: 'slight left', name: 'X' }).icon, 'slight-left');
});

test('roundabout shows the exit number', () => {
  const r = d({ type: 'roundabout', modifier: 'right', exit: 3, name: 'Roskildevej' });
  assert.equal(r.icon, 'roundabout');
  assert.equal(r.exit, 3);
  assert.equal(r.text, 'Tag 3. afkørsel ad Roskildevej');
  assert.equal(d({ type: 'rotary', name: '' }).text, 'Kør ind i rundkørslen');
});

test('arrival and departure', () => {
  assert.equal(d({ type: 'arrive', modifier: 'left' }).text, 'Destinationen er til venstre');
  assert.equal(d({ type: 'arrive' }).icon, 'arrive');
  assert.equal(d({ type: 'depart', name: 'Vesterbrogade' }).text, 'Kør ad Vesterbrogade');
});

test('motorway ramps use destinations', () => {
  assert.equal(d({ type: 'off ramp', modifier: 'slight right', destinations: 'Køge, E20' }).text, 'Tag afkørslen til højre mod Køge');
});

test('road number fallback', () => {
  assert.equal(roadName({ name: '', ref: 'E45;E20' }), 'E45');
  assert.equal(roadName({ name: 'Motorring 3', ref: 'O3' }), 'Motorring 3 (O3)');
});

test('isTurn ignores straight name changes', () => {
  assert.equal(isTurn({ type: 'new name', modifier: 'straight' }), false);
  assert.equal(isTurn({ type: 'turn', modifier: 'left' }), true);
  assert.equal(isTurn({ type: 'depart' }), false);
});
