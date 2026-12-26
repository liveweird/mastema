// Nobody keeps an enemy striking at a thing by standing behind it. A brain takes a blow only where the
// middle of its body sees the middle of its foe, which the hit asks, and else it comes round. Its
// eyes look over the bowl of a fire, so before that it stood there and swung. docs/design/ai.md says
// the same in words. docs/milestones/m4.md, step 20d.
//
// The whole of it asks every place of a grid of 1 m in every hall, against both orcs from every post,
// and in a hall with a stair the goblin too: some 4,000 fights, too many for `make check`. Before the
// rule he was hit within a minute in each of them, but blows were struck at things. Kept here are
// every fight of those, some of the goblin's from the floor beside a stair, which a sweep every half
// metre found, and of the rest each fourth place, from one post and against one foe by turns.
import type { Template } from '@mastema/contracts';
import type { Point } from '@mastema/sim';
import { FakeWorld } from '@mastema/sim/testing';
import { describe, expect, it } from 'vitest';

import { CHARACTERS, entry, PIECES, TEMPLATES } from '../apps/game/src/content';
import { boxesOf } from '../apps/game/src/world/pieces';
import { walkedFrom } from '../apps/game/test/standing';
import { arena, fight } from './arena';

const HALLS = Object.values(TEMPLATES).filter(({ roles }) => roles.includes('hall'));
/** The places that are asked are so far apart, in metres. */
const APART = 1;
/** Of those, the sample asks each so many. */
const EACH = 4;
const ORCS = ['orc-brute', 'orc-warrior'];
const BRUTE = 'orc-brute';
const ORC = 'orc-warrior';
const GOBLIN = 'goblin-skirmisher';

/** A fight: the foe, where it starts, and where he stands. */
type Asked = readonly [string, readonly number[], readonly number[]];

/** Fights in which a blow was struck at a thing before the rule, by the template. */
const NAMED: Readonly<Record<string, readonly Asked[]>> = {
  chapel: [[BRUTE, [3, 0.75, 4.6], [3, 0.75, 7]]],
  'charnel-pit': [
    [GOBLIN, [14, 3, 6], [7, 0, 6]],
    [GOBLIN, [14, 3, 6], [6, 0, 6]],
    [BRUTE, [14, 3, 6], [6, 0, 6]],
    [GOBLIN, [8, 0, 6], [10.5, 0.25, 8]],
    [GOBLIN, [8.5, 0, 6], [10, 0.5, 8.5]],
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
  ],
};

const pointOf = ([x = 0, y = 0, z = 0]: readonly number[]): Point => ({ x, y, z });

/** The fights of the sample: every fourth place, from one post and against one foe by turns. */
function sampleOf(template: Template): Asked[] {
  const [first, second] = template.marks;
  if (!first || !second) throw new Error(`${template.id} has no two marks`);
  const room = arena(template, first.position, second.position, BRUTE);
  const places = walkedFrom(
    new FakeWorld(boxesOf(room, PIECES)),
    entry(CHARACTERS, 'warrior'),
    template.marks.map(({ position }) => position),
  ).filter(({ x, z }) => x % APART === 0 && z % APART === 0);
  const posts = template.marks.filter(({ mark }) => mark === 'post');
  const storeyed = template.sockets.some(({ storey }) => storey > 0);
  const foes = storeyed ? [...ORCS, GOBLIN] : ORCS;
  return places
    .filter((_, index) => index % EACH === 0)
    .flatMap((stands, turn): Asked[] => {
      const from = posts[turn % posts.length]?.position;
      const foe = foes[turn % foes.length];
      if (!from || !foe) return [];
      // Nobody begins where the other stands.
      if (from.y === stands.y && Math.hypot(from.x - stands.x, from.z - stands.z) < 1.2) return [];
      return [[foe, [from.x, from.y, from.z], [stands.x, stands.y, stands.z]]];
    });
}

describe.each(HALLS)('the hall $id', (template) => {
  it('has no place where a foe strikes at what stops its blow, or never hits', () => {
    const asked = [...(NAMED[template.id] ?? []), ...sampleOf(template)];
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
