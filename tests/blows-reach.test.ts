// Nobody keeps an enemy striking at a thing by standing behind it. A brain takes a blow only where the
// middle of its body sees the middle of its foe, which the hit asks, and else it comes round. Its
// eyes look over the bowl of a fire, so before that it stood there and swung. docs/design/ai.md says
// the same in words. docs/milestones/m4.md, step 20d.
//
// The whole of it asks every place of a grid of 1 m in every hall, against both orcs and the goblin
// from every post: some 4,800 fights, too many for `make check`. Before the rule he was hit within a
// minute in each of them, but in 42 a blow was struck at a thing. Kept here are all of those, some
// that a sweep every half metre found, two of the nave in which one who does not come round never
// hits him, and of the rest each fourth place, from one post and against one foe by turns.
import type { Template } from '@mastema/contracts';
import type { Point } from '@mastema/sim';
import { FakeWorld } from '@mastema/sim/testing';
import { describe, expect, it } from 'vitest';

import { BURNABLES, CHARACTERS, entry, PIECES } from '../apps/game/src/content';
import { boxesOf } from '../apps/game/src/world/pieces';
import { walkedFrom } from '../apps/game/test/standing';
import { arena, fight } from './arena';
import { burnsAt, EVERY_TEMPLATE } from './every-template';

const HALLS = EVERY_TEMPLATE.filter(({ roles }) => roles.includes('hall'));
/** The places that are asked are so far apart, in metres. */
const APART = 1;
/** Of those, the sample asks each so many. */
const EACH = 4;
const BRUTE = 'orc-brute';
const ORC = 'orc-warrior';
const GOBLIN = 'goblin-skirmisher';
/** Everyone who is put to guard a hall. */
const FOES = [BRUTE, ORC, GOBLIN];

/** A fight: the foe, where it starts, and where he stands. */
type Asked = readonly [string, readonly number[], readonly number[]];

/**
 * Fights in which a blow was struck at a thing before the rule, or in which he is never hit without
 * it, by the template.
 */
const NAMED: Readonly<Record<string, readonly Asked[]>> = {
  chapel: [[BRUTE, [3, 0.75, 4.6], [3, 0.75, 7]]],
  'charnel-pit': [
    [GOBLIN, [14, 3, 6], [7, 0, 6]],
    [GOBLIN, [14, 3, 6], [6, 0, 6]],
    [BRUTE, [14, 3, 6], [6, 0, 6]],
    [GOBLIN, [8, 0, 6], [10.5, 0.25, 8]],
    [GOBLIN, [8.5, 0, 6], [10, 0.5, 8.5]],
  ],
  collapse: [
    [GOBLIN, [3, 0, 2], [8, 0, 4]],
    [GOBLIN, [3, 0, 2], [7, 0, 4]],
    [GOBLIN, [3, 0, 2], [7, 0, 5]],
    [GOBLIN, [3, 0, 2], [7, 0, 3]],
    [GOBLIN, [5.6, 0, 6], [7, 0, 3]],
    [GOBLIN, [3, 0, 2], [7, 0.19799999999999998, 2]],
    [GOBLIN, [10.2, 0, 3], [5, 0, 4]],
    [GOBLIN, [10.2, 0, 3], [5, 0, 3]],
    [GOBLIN, [5.6, 0, 6], [6, 0, 2]],
    [GOBLIN, [10.2, 0, 3], [10, 0, 6]],
  ],
  'crypt-chamber': [
    [GOBLIN, [3, 0, 3], [6, 0, 4]],
    [GOBLIN, [3, 0, 3], [6, 0, 5]],
    [GOBLIN, [3, 0, 3], [6, 0, 3]],
    [GOBLIN, [9, 0, 5], [6, 0, 3]],
    [GOBLIN, [9, 0, 5], [3, 0, 4]],
    [GOBLIN, [3, 0, 3], [9, 0, 4]],
    [GOBLIN, [3, 0, 3], [5, 0, 6]],
  ],
  'crypt-hall': [
    [BRUTE, [3, 0, 3], [7, 0, 6]],
    [BRUTE, [9, 0, 3], [5, 0, 6]],
    [BRUTE, [3, 0, 9], [5, 0, 6]],
    [BRUTE, [3, 0, 3], [8, 0, 6]],
    [BRUTE, [3, 0, 3], [7, 0, 5]],
    [BRUTE, [3, 0, 9], [4, 0, 6]],
    [BRUTE, [9, 0, 3], [5, 0, 5]],
    [BRUTE, [3, 0, 9], [5, 0, 5]],
    [BRUTE, [3, 0, 3], [10, 0, 7]],
    [BRUTE, [3, 0, 3], [10, 0.19799999999999998, 9]],
    [ORC, [3, 0, 3], [7, 0, 5]],
    [ORC, [9, 0, 3], [5, 0, 5]],
  ],
  'gallery-hall': [
    [GOBLIN, [9, 0, 8.5], [10, 0.625, 6]],
    [GOBLIN, [8, 0, 8.5], [9, 1, 6]],
    [GOBLIN, [8.5, 0, 5], [10.5, 0.375, 7.5]],
    [GOBLIN, [7, 0, 8.5], [10, 0.625, 7]],
    [GOBLIN, [9.5, 0, 9], [9.5, 0.75, 6]],
    [GOBLIN, [6.5, 0, 4], [9, 1, 6.5]],
  ],
  nave: [
    [BRUTE, [8, 0, 2], [13, 0, 6]],
    [BRUTE, [8, 0, 2], [13, 0, 5]],
    [BRUTE, [13.5, 0, 6], [6, 0, 8]],
    [BRUTE, [2.5, 0, 6], [10, 0, 3]],
    [BRUTE, [8, 0, 2], [9, 0.19799999999999998, 5]],
    [BRUTE, [2.5, 0, 6], [10, 0, 8]],
    [BRUTE, [2.5, 0, 6], [10, 0, 9]],
    [ORC, [8, 0, 2], [8, 0.19799999999999998, 4.5]],
    [GOBLIN, [8, 0, 2], [14, 0, 6]],
    [GOBLIN, [8, 0, 2], [13, 0, 6]],
    // Without the coming round he is never hit in these two.
    [GOBLIN, [2.5, 0, 6], [13, 0, 5]],
    [GOBLIN, [13.5, 0, 6], [11, 0, 5]],
    // It sees only his torch at first, whose flame stands over a rim that he does not hang on.
    [GOBLIN, [13.5, 0, 6], [7, 0, 9.5]],
  ],
};

const pointOf = ([x = 0, y = 0, z = 0]: readonly number[]): Point => ({ x, y, z });

/** The fights of the sample: every fourth place, from one post and against one foe by turns. */
function sampleOf(template: Template): Asked[] {
  const [first, second] = template.marks;
  if (!first || !second) throw new Error(`${template.id} has no two marks`);
  const room = arena(template, first.position, second.position, BRUTE);
  const places = walkedFrom(
    new FakeWorld(boxesOf(room, PIECES, BURNABLES)),
    entry(CHARACTERS, 'warrior'),
    template.marks.map(({ position }) => position),
  ).filter(({ x, z }) => x % APART === 0 && z % APART === 0);
  const posts = template.marks.filter(({ mark }) => mark === 'post');
  return places
    .filter((_, index) => index % EACH === 0)
    .flatMap((stands, turn): Asked[] => {
      const from = posts[turn % posts.length]?.position;
      const foe = FOES[turn % FOES.length];
      if (!from || !foe) return [];
      // Nobody begins where the other stands.
      if (from.y === stands.y && Math.hypot(from.x - stands.x, from.z - stands.z) < 1.2) return [];
      return [[foe, [from.x, from.y, from.z], [stands.x, stands.y, stands.z]]];
    });
}

describe.each(HALLS)('the hall $name', (template) => {
  it('has no place where a foe strikes at what stops its blow, or never hits', () => {
    // In a fire he loses health whatever the foe does.
    const { height } = entry(CHARACTERS, 'warrior');
    const asked = [...(NAMED[template.id] ?? []), ...sampleOf(template)].filter(
      ([, , stands]) => !burnsAt(template, pointOf(stands), height),
    );
    const wrong: string[] = [];
    let known = 0;
    for (const [foe, from, stands] of asked) {
      const { noticed, fair, stopped } = fight(template, pointOf(stands), pointOf(from), foe);
      if (noticed) known += 1;
      if (!fair || stopped) {
        wrong.push(
          `${foe} from ${from.join()}, he at ${stands.join()}, stopped ${String(stopped)}`,
        );
      }
    }

    expect(wrong).toEqual([]);
    // Where a floor hides him from the foe nothing is asked: more than half of the fights are some.
    expect(known).toBeGreaterThan(asked.length / 2);
  });
});
