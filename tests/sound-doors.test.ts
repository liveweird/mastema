// Sound and doors with the real content, in the room `doors`. It is here, and not under packages/sim,
// because a package may not read content/.
import type { Room } from '@mastema/contracts';
import { describeSenses, type Pace, soundDistance, step } from '@mastema/sim';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import {
  BURNABLES,
  CHARACTERS,
  entry,
  PIECES,
  ROOMS,
  SENSES_RULES,
} from '../apps/game/src/content';
import { createFight } from '../apps/game/src/duel';
import { boxesOf } from '../apps/game/src/world/pieces';
import { createWorld, type World } from '../apps/game/src/world/world';

const WARRIOR = 0;
const GOBLIN = 1;

const room = entry(ROOMS, 'doors');
const [shutDoor, gap] = room.doorways;
if (!shutDoor || !gap) throw new Error('The room doors has two doorways');
/** The room as content gives it, and with its door open. */
const ROOMS_OF: Readonly<Record<'open' | 'shut', Room>> = {
  shut: room,
  open: { ...room, doorways: [{ ...shutDoor, door: 'open' }, gap] },
};

const { hearing } = entry(CHARACTERS, 'goblin-skirmisher');
const { noise } = entry(SENSES_RULES, 'rules');

describe('the goblin in the room doors', () => {
  let world: World;
  beforeAll(async () => {
    world = await createWorld(boxesOf(room, PIECES, BURNABLES));
  });
  afterAll(() => {
    world.destroy();
  });

  /** One tick on which the Warrior moves off from where he starts, the way he faces. */
  function heard(door: 'open' | 'shut', pace: Pace): { heard: boolean; way: number } {
    const sim = createFight(ROOMS_OF[door], 1, world);
    const [warrior, goblin] = sim.characters;
    if (!warrior || !goblin) throw new Error('The room has two');
    const way = soundDistance(sim.world, warrior.position, goblin.position);
    step(sim, [{ kind: 'move', character: WARRIOR, x: -1, z: 0, pace }]);
    expect(warrior.noise).toBe(pace === 'run' ? noise.running : noise.walking);
    return { heard: describeSenses(sim, GOBLIN).others[WARRIOR]?.heard ?? false, way };
  }

  // A walk carries 7.8 m to it and a run 15.6 m. The way is 5.9 m through the open door, and
  // 13.6 m round by the other doorway: a change of the room shows here.
  it.each([
    ['open', 'walk', 5.9, true],
    ['shut', 'walk', 13.6, false],
    ['shut', 'run', 13.6, true],
  ] as const)(
    'with the door %s, a %s goes %s m to it, and it hears: %s',
    (door, pace, metres, is) => {
      expect(noise.walking * hearing).toBeCloseTo(7.8, 6);
      expect(noise.running * hearing).toBeCloseTo(15.6, 6);

      const told = heard(door, pace);

      expect(told.way).toBeCloseTo(metres, 1);
      expect(told.heard).toBe(is);
    },
  );
});
