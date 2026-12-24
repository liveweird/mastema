import { describe, expect, it } from 'vitest';

import { CHARACTERS, entry, LOOKS } from '../src/content';
import { eyeGlint } from '../src/render/characters/glow';
import { eyesOf, type Part, partsOf, yawDegrees } from '../src/render/characters/layout';

const warrior = entry(CHARACTERS, 'warrior');
const goblin = entry(CHARACTERS, 'goblin-skirmisher');

function part(parts: readonly Part[], name: Part['name']): Part {
  const found = parts.find((each) => each.name === name);
  if (!found) throw new Error(`There is no ${name}`);
  return found;
}

// A part is placed as if its character stood at the origin and faced +z. Its right is then −x.
describe.each([warrior, goblin])('the shapes of $id', (character) => {
  const parts = partsOf(character, 0);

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
    expect(part(partsOf(warrior, 'own'), 'body').colour).not.toEqual(
      part(partsOf(goblin, 0.1), 'body').colour,
    );
  });

  it('lets every part of the player’s own figure be seen, some of them better', () => {
    const glows = partsOf(warrior, 'own').map(({ glow }) => glow);

    expect(Math.min(...glows)).toBeGreaterThan(0);
    expect(new Set(glows).size).toBeGreaterThan(1);
  });

  // docs/milestones/m2.md, decision 7. A part that gave off more would tell more than the pose.
  it('gives every part of any other the same faint glow', () => {
    expect(partsOf(goblin, 0.1).every(({ glow }) => glow === 0.1)).toBe(true);
  });
});

describe('the blades', () => {
  const blade = (character: typeof goblin) => part(partsOf(character, 0), 'weapon');
  const light = ([r, g, b]: Part['colour']): number => 0.2126 * r + 0.7152 * g + 0.0722 * b;

  // The player reads its windup to parry, so it has to be seen.
  it('gives the goblin one that is wider and lighter than the Warrior’s', () => {
    expect(blade(goblin).size.x / goblin.radius).toBeGreaterThan(
      (blade(warrior).size.x / warrior.radius) * 1.8,
    );
    expect(blade(goblin).size.x).toBeGreaterThan(blade(warrior).size.x);
    expect(light(blade(goblin).colour)).toBeGreaterThan(light(blade(warrior).colour));
  });
});

describe('eyes that glint', () => {
  it('are the goblin’s and not the Warrior’s, with models and with shapes', () => {
    expect(eyesOf(warrior)).toBeNull();
    expect(eyesOf(goblin)?.at.y).toBe(goblin.eyeHeight);
    expect(entry(LOOKS, warrior.id).eyes).toBeNull();
    expect(entry(LOOKS, goblin.id).eyes).not.toBeNull();
  });

  it('stand out of the front of the face', () => {
    const face = part(partsOf(goblin, 0), 'face');
    const eyes = eyesOf(goblin);
    const front = (eyes?.at.z ?? 0) + (eyes?.size ?? 0) / 2;

    expect(front).toBeGreaterThan(face.at.z + face.size.z / 2);
    expect(eyes?.at.x).toBeLessThan(face.size.x / 2);
  });

  it('glint only where the light level is under 0.3, and more the darker it is', () => {
    expect([1, 0.5, 0.3].map(eyeGlint)).toEqual([0, 0, 0]);
    expect(eyeGlint(0.25)).toBeGreaterThan(0);
    expect(eyeGlint(0.2)).toBeGreaterThan(eyeGlint(0.25));
    expect(eyeGlint(0)).toBe(1);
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
