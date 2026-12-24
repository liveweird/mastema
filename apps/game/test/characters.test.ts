import { describe, expect, it } from 'vitest';

import { CHARACTERS, entry } from '../src/content';
import { type Part, partsOf, yawDegrees } from '../src/render/characters/layout';

const warrior = entry(CHARACTERS, 'warrior');
const goblin = entry(CHARACTERS, 'goblin-skirmisher');

function part(parts: readonly Part[], name: Part['name']): Part {
  const found = parts.find((each) => each.name === name);
  if (!found) throw new Error(`There is no ${name}`);
  return found;
}

// A part is placed as if its character stood at the origin and faced +z. Its right is then −x.
describe.each([warrior, goblin])('the shapes of $id', (character) => {
  const parts = partsOf(character, false);

  it('holds the weapon on the right and the shield on the left, both to the front', () => {
    expect(part(parts, 'weapon').at.x).toBeLessThan(-character.radius);
    expect(part(parts, 'weapon').at.z).toBeGreaterThan(0);
    expect(part(parts, 'shield').at.x).toBeGreaterThan(0);
    expect(part(parts, 'shield').at.z).toBeGreaterThan(0);
  });

  it('shows its front with a face at the height of its eyes', () => {
    expect(part(parts, 'face').at.z).toBeGreaterThan(character.radius * 0.5);
    expect(part(parts, 'face').at.y).toBe(character.eyeHeight);
  });

  it('has a body as large as the simulation takes it for', () => {
    const body = part(parts, 'body');

    // The engine's capsule is 1 m across and 2 m tall.
    expect(body.size.x).toBeCloseTo(2 * character.radius, 9);
    expect(body.size.y * 2).toBeCloseTo(character.height, 9);
    expect(body.at).toEqual({ x: 0, y: character.height / 2, z: 0 });
  });
});

describe('who is who', () => {
  it('gives each side its own colour of body', () => {
    expect(part(partsOf(warrior, false), 'body').colour).not.toEqual(
      part(partsOf(goblin, false), 'body').colour,
    );
  });

  it('lets every part of one that glows be seen, and none of one that does not', () => {
    expect(partsOf(warrior, true).every(({ glow }) => glow > 0)).toBe(true);
    expect(partsOf(warrior, false).every(({ glow }) => glow === 0)).toBe(true);
  });
});

describe('the blades', () => {
  const blade = (character: typeof goblin, glows = false) =>
    part(partsOf(character, glows), 'weapon');
  const light = ([r, g, b]: Part['colour']): number => 0.2126 * r + 0.7152 * g + 0.0722 * b;

  // The player reads its windup to parry, so it has to be seen.
  it('gives the goblin one that is wider and lighter than the Warrior’s', () => {
    expect(blade(goblin).size.x / goblin.radius).toBeGreaterThan(
      (blade(warrior).size.x / warrior.radius) * 1.8,
    );
    expect(blade(goblin).size.x).toBeGreaterThan(blade(warrior).size.x);
    expect(light(blade(goblin).colour)).toBeGreaterThan(light(blade(warrior).colour));
  });

  it('gives it no glow of its own, so that it shows nothing in the dark', () => {
    expect(blade(goblin).glow).toBe(0);
  });
});

describe('the turn of a shape', () => {
  it.each([
    [0, 1, 0],
    [1, 0, 90],
    [0, -1, 180],
    [-1, 0, -90],
  ])('brings its front from +z to the facing %s, %s', (x, z, degrees) => {
    expect(yawDegrees(x, z)).toBeCloseTo(degrees, 9);
  });
});
