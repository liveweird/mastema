// The player hears by the way of the sound: in the room `doors`, round the wall between its halves.
import { type Point, soundDistance } from '@mastema/sim';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { BURNABLES, CONTENT, entry, FEEL, PIECES, ROOMS } from '../src/content';
import { createFight } from '../src/duel';
import { placeSound } from '../src/feel/heard';
import { boxesOf } from '../src/world/pieces';
import { createWorld, type World } from '../src/world/world';

const room = entry(ROOMS, 'doors');
const { sound: numbers } = entry(FEEL, 'standard');

/** The listener on the Warrior's side of the wall, and a noise on the goblin's. */
const EARS = { position: { x: 1.4, y: 0, z: -3 }, hearing: 1 };
const FROM: Point = { x: -4, y: 0, z: -1 };

describe('the player in the room doors', () => {
  let world: World;
  beforeAll(async () => {
    world = await createWorld(boxesOf(room, PIECES, BURNABLES));
  });
  afterAll(() => {
    world.destroy();
  });

  it('hears a sound through a doorway as far and as loud as its way says', () => {
    // Through the doorway whose door is shut, the muffle added, the way is longer than round by
    // the other one.
    const sim = createFight(room, 1, world, CONTENT);
    const way = soundDistance(sim.world, FROM, EARS.position);
    expect(way).toBeCloseTo(13.6, 1);
    const hear = (reach: number) =>
      placeSound(sim.world, EARS, { from: FROM, reach, own: false }, numbers);

    expect(hear(way - 0.01)).toBeNull();
    // Straight through the wall it would be heard: that is 5.8 m.
    expect(hear(12)).toBeNull();
    expect(hear(way + 0.01)?.gain).toBe(numbers.fullWithin / way);
  });
});
