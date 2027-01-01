// The effects of content/, as the rules meet them.
import { describe, expect, it } from 'vitest';

import {
  AMMUNITION,
  CHARACTERS,
  COMBAT_RULES,
  EFFECTS,
  entry,
  ITEMS,
  LIGHT_SOURCES,
  SKILLS,
} from '../apps/game/src/content';

it('every effect that a skill gives is in content', () => {
  for (const skill of Object.values(SKILLS)) {
    for (const { effect } of skill.gives) expect(Object.keys(EFFECTS), skill.id).toContain(effect);
  }
});

describe.each(Object.values(ITEMS))(
  'the item $id',
  ({ slot, most, drink, wield, throw: thrown }) => {
    it('is drunk, wielded or thrown, exactly one, and wielded where it is a weapon', () => {
      const weapon = slot === 'weapon';
      expect([drink !== null, wield !== null, thrown !== null]).toEqual([
        !weapon && slot !== 'oil',
        weapon,
        slot === 'oil',
      ]);
    });

    it('does something as it is drunk: it heals, or it gives an effect that there is', () => {
      if (!drink) return;
      expect(drink.heals !== null || drink.gives !== null).toBe(true);
      if (drink.gives !== null) expect(Object.keys(EFFECTS)).toContain(drink.gives);
    });

    // By the skills that he holds the rules tell which weapon it is.
    it('replaces each skill once, by one that no character has', () => {
      const swaps = wield?.skills ?? [];
      const own = Object.values(CHARACTERS).flatMap(({ skills }) => skills);

      expect(new Set(swaps.map((swap) => swap.for)).size).toBe(swaps.length);
      expect(new Set(swaps.map((swap) => swap.skill)).size).toBe(swaps.length);
      expect(swaps.filter((swap) => own.includes(swap.skill))).toEqual([]);
    });

    // The picture makes its marking once, at the load, and the line of a shot goes by the skills that
    // he has there (render/markings).
    it('gives no skill that aims along a line', () => {
      for (const swap of wield?.skills ?? []) {
        expect(entry(SKILLS, swap.skill).aim.kind, swap.skill).not.toBe('line');
      }
    });

    // The room of a slot is one, whatever lies in it.
    it('states the most of its slot as every other item of it does', () => {
      const others = Object.values(ITEMS).filter((item) => item.slot === slot);

      expect(others.map((item) => item.most)).toEqual(others.map(() => most));
    });
  },
);

it('every light that burns gives the effect of one who is on fire', () => {
  const burning = Object.values(LIGHT_SOURCES).flatMap(({ id, burns }) =>
    burns ? [{ id, effect: burns.effect }] : [],
  );

  expect(burning.length).toBeGreaterThan(0);
  const { catches } = entry(COMBAT_RULES, 'rules').fire;
  expect(burning.filter(({ effect }) => effect !== catches.effect)).toEqual([]);
});

it('a cut or a thrust of the duel bleeds only when it is critical', () => {
  for (const id of ['cleave', 'goblin-stab', 'goblin-lunge']) {
    expect(entry(SKILLS, id).gives, id).toEqual([{ effect: 'bleeding', on: 'critical' }]);
  }
});

// The arrow is anybody's: what is the goblins' own is in their shot.
it('the poison and the scatter of the goblins are in their shot, the leg wound in the arrow', () => {
  const { aim, gives, ammunition, damage, guardCost, stagger } = entry(SKILLS, 'goblin-shot');

  expect({ aim, gives, ammunition, damage, guardCost, stagger }).toEqual({
    aim: { kind: 'line', length: 16, scatter: 2.5 },
    gives: [{ effect: 'poison', on: 'hit' }],
    ammunition: 'arrow',
    damage: 0,
    guardCost: 0,
    stagger: 0,
  });
  expect(entry(AMMUNITION, 'arrow').gives).toEqual([{ effect: 'leg-wound', on: 'critical' }]);
});

describe.each(Object.values(EFFECTS))('the effect $id', (effect) => {
  // A harm that no time ends would be a slow death with no end.
  it('takes no harm for ever', () => {
    if (effect.harm) expect(effect.lasts).not.toBeNull();
  });

  it('stacks only when it takes harm, for nothing else counts its stacks', () => {
    if (effect.stacks > 1) expect(effect.harm).not.toBeNull();
  });
});

it('a lit arrow takes no harm, and no dodge rolls it out', () => {
  const { harm, rolledOut, lasts } = entry(EFFECTS, 'lit-arrow');

  expect({ harm, rolledOut, lasts }).toEqual({ harm: null, rolledOut: false, lasts: 10 });
});

it('no character resists all harm of a kind', () => {
  for (const { id, resists } of Object.values(CHARACTERS)) {
    for (const [kind, factor] of Object.entries(resists)) {
      expect(factor, `${id}: ${kind}`).toBeGreaterThan(0);
    }
  }
});
