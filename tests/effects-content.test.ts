// The effects of content/, as the rules meet them.
import { describe, expect, it } from 'vitest';

import { AMMUNITION, CHARACTERS, EFFECTS, entry, SKILLS } from '../apps/game/src/content';

it('every effect that a skill gives is in content', () => {
  for (const skill of Object.values(SKILLS)) {
    for (const { effect } of skill.gives) expect(Object.keys(EFFECTS), skill.id).toContain(effect);
  }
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

it('no character resists all harm of a kind', () => {
  for (const { id, resists } of Object.values(CHARACTERS)) {
    for (const [kind, factor] of Object.entries(resists)) {
      expect(factor, `${id}: ${kind}`).toBeGreaterThan(0);
    }
  }
});
