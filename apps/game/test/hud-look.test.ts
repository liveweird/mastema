// The rules of the HUD's look that need no page: the glass of a slot, the panes of the rose, the
// signs of the mouse, and whether every picture that the HUD asks for is drawn.
import { describe, expect, it } from 'vitest';

import { AMMUNITION, CHARACTERS, EFFECTS, entry, ITEMS, SKILLS } from '../src/content';
import { glassOf, isLow, paneShare } from '../src/hud/glass';
import { pictureOf, signOf } from '../src/hud/pictures';
import { weaponsFor } from '../src/weapons';

/** The skills of the three classes, and those that a weapon puts in their places. */
const SKILL_IDS = [
  ...new Set(
    ['warrior', 'rogue', 'hunter'].flatMap((name) => {
      const { skills } = entry(CHARACTERS, name);
      const wielded = weaponsFor(skills).flatMap(({ wield }) =>
        wield.skills.map(({ skill }) => skill),
      );
      return [...skills, ...wielded];
    }),
  ),
].sort();

describe('the glass of a slot', () => {
  it('is blue for a blow or a shot, green for what steadies, violet for what heals', () => {
    const glass = SKILL_IDS.map((id) => [id, glassOf(entry(SKILLS, id))]);

    expect(Object.fromEntries(glass)).toEqual({
      'aimed-shot': 'blue',
      backstab: 'blue',
      bandage: 'violet',
      chop: 'blue',
      cleave: 'blue',
      'crippling-bolt': 'blue',
      hamstring: 'blue',
      'hold-ground': 'green',
      kick: 'green',
      knife: 'blue',
      'overhead-smash': 'blue',
      'poisoned-blade': 'blue',
      'quick-shot': 'blue',
      'shield-bash': 'green',
      snuff: 'green',
      stab: 'blue',
      sunder: 'blue',
      'throw-sand': 'green',
      whirlwind: 'blue',
    });
  });
});

describe('the rose', () => {
  it('has no pane at nothing, one step at anything, and every pane when full', () => {
    expect(paneShare(0)).toBe(0);
    expect(paneShare(0.001)).toBe(0.1);
    expect(paneShare(1)).toBe(1);
  });

  it('shows whole steps of a tenth, rounded up', () => {
    expect(paneShare(0.3)).toBe(0.3);
    expect(paneShare(0.301)).toBe(0.4);
    expect(paneShare(0.7)).toBe(0.7);
  });

  it('is low from 35 % down', () => {
    expect(isLow(0.351)).toBe(false);
    expect(isLow(0.35)).toBe(true);
    expect(isLow(0)).toBe(true);
  });
});

describe('the signs of the mouse', () => {
  it('stand for its three buttons, and for no key', () => {
    expect(['LMB', 'MMB', 'RMB', 'Space', 'Q'].map(signOf)).toEqual([
      'sign/mouse-left',
      'sign/mouse-middle',
      'sign/mouse-right',
      null,
      null,
    ]);
  });
});

describe('the pictures', () => {
  /** Those that are not drawn yet: a new one of content stands here until it is. */
  const NOT_DRAWN: readonly string[] = ['icon/item/oil-flask'];

  it('are there for every skill, item, ammunition and effect, but those not drawn yet', () => {
    const asked = [
      ...[...SKILL_IDS, 'guard', 'dodge'].map((id) => `icon/skill/${id}`),
      ...[...Object.keys(ITEMS), 'elixir-none', 'weapon-none'].map((id) => `icon/item/${id}`),
      ...Object.keys(AMMUNITION).map((id) => `icon/ammunition/${id}`),
      ...Object.keys(EFFECTS).map((id) => `icon/effect/${id}`),
    ];

    expect(asked.filter((name) => pictureOf(name) === undefined).sort()).toEqual(NOT_DRAWN);
  });

  it('has the sign of each button of the mouse', () => {
    for (const label of ['LMB', 'MMB', 'RMB']) {
      expect(pictureOf(signOf(label) ?? ''), label).toBeDefined();
    }
  });
});
