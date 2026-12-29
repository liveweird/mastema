// In the dark its eyes are how the player knows where an enemy is and which way it faces: what the
// camera sees of them as it is, it sees all through every breath of one who is tired.
import { describe, expect, it } from 'vitest';

import { CHARACTERS, entry, LOOKS } from '../apps/game/src/content';
import { createShown, shownOf } from '../apps/game/src/render/characters/clips';
import type { Gait } from '../apps/game/src/render/characters/gait';
import type { Posed } from '../apps/game/src/render/characters/stance';
import { BREATH, breathOf, GUARDED } from '../apps/game/src/render/characters/tired';
import { isEnemy } from '../apps/game/src/level-factors';
import { readDrawn } from './drawn';

/** This much of an eye is seen, at the least, when it is seen: two of the nine points of it. */
const SEEN = 0.2;
/** How far it faces from the camera, in degrees: to either side, and at it. */
const TURNED = [-60, -30, 0, 30, 60];

const FREE: Posed = {
  kind: 'free',
  skill: null,
  elapsed: 0,
  left: 0,
  windup: 0,
  active: 0,
  recovery: 0,
  every: 0,
  fallen: 0,
  part: 1,
  own: false,
  sneaking: false,
  parrying: false,
  invulnerable: false,
  poisoned: false,
  alongX: 0,
  alongZ: 0,
  tick: 0,
  jarred: null,
  torch: false,
  atDoor: false,
  drinking: false,
  wields: null,
  spent: 0,
};
const GUARD: Posed = { ...FREE, kind: 'guard', elapsed: 60 };
const upTo = (count: number): number[] => Array.from({ length: count }, (_, i) => i);
/** Points all through one breath. */
const LUNGS = upTo(8).map((i) => breathOf(Math.round(((i + 0.5) * BREATH) / 8), 0));

const enemies = Object.values(LOOKS).filter(({ id }) => isEnemy(entry(CHARACTERS, id)));

describe.each(enemies)('the eyes of $id when it is tired', (look) => {
  const { walk, run, left, right, sneak } = look.clips;
  const moves = [walk, run, left, right, sneak].flatMap((stride) =>
    upTo(4).map((i): Gait => ({ stride, twist: 0, time: (i / 4) * stride.seconds })),
  );
  const still: Gait = { stride: null, time: 0, twist: 0 };
  const standing = [0, 24, 48].map((tick): Posed => ({ ...FREE, tick }));

  it.each([
    ['standing', standing.map((doing) => [still, doing] as const)],
    ['walking and running', moves.map((gait) => [gait, FREE] as const)],
    ['behind its guard', [still, ...moves].map((gait) => [gait, GUARD] as const)],
  ] as const)('are seen while it is %s, if they are seen without', async (_, stances) => {
    const { rig, eyesSeen } = await readDrawn(look);
    const shown = createShown();
    const lost: string[] = [];
    let seen = 0;
    for (const [gait, doing] of stances) {
      const pose = (spent: number, breath: number): void => {
        const winded = { spent, breath, guard: doing.kind === 'guard' };
        rig.pose(shownOf(look, doing, gait, shown), gait, false, 0, winded);
      };
      pose(0, 0);
      const fresh = TURNED.map((turned) => eyesSeen(turned));
      seen += fresh.flat().filter((part) => part >= SEEN).length;
      for (const breath of LUNGS) {
        pose(doing.kind === 'guard' ? GUARDED : 1, breath);
        TURNED.forEach((turned, i) => {
          eyesSeen(turned).forEach((part, eye) => {
            if (part >= SEEN || (fresh[i]?.[eye] ?? 0) < SEEN) return;
            lost.push(
              `eye ${String(eye)} at ${String(turned)}, breath ${breath.toFixed(2)}, ` +
                `${gait.stride?.clip ?? 'still'} ${gait.time.toFixed(2)}`,
            );
          });
        });
      }
    }
    // Or nothing was asked.
    expect(seen).toBeGreaterThan(0);
    expect(lost.length, `${String(lost.length)} lost\n${lost.slice(0, 12).join('\n')}`).toBe(0);
  });
});
