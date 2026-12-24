// The characters that borrow a look until they have their own.
import { describe, expect, it } from 'vitest';

import { CHARACTERS, entry, LOOKS } from '../src/content';
import { lookOf } from '../src/render/characters/look-of';
import { STAND_INS } from '../src/render/characters/stand-ins';

it('a character with a look of its own is drawn with it', () => {
  for (const id of Object.keys(LOOKS)) expect(lookOf(entry(CHARACTERS, id))).toBe(entry(LOOKS, id));
});

describe.each(Object.keys(STAND_INS))('the borrowed look of %s', (id) => {
  const character = entry(CHARACTERS, id);
  const lender = entry(LOOKS, STAND_INS[id] ?? '');
  const look = lookOf(character);

  it('goes by its own id and has a clip for each of its skills', () => {
    expect(look.id).toBe(id);
    expect(look.strikes.map(({ skill }) => skill)).toEqual(character.skills);
  });

  it("is the lender's figure made as tall as its body", () => {
    const body = entry(CHARACTERS, lender.id);

    expect(look.model).toBe(lender.model);
    expect(look.scale / lender.scale).toBeCloseTo(character.height / body.height, 9);
  });

  it('holds a shield exactly when it has one', () => {
    expect(look.shield !== null).toBe(character.shield);
  });
});
