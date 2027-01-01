// What a class does of its own on the way through a dungeon (`difficulty/habits.ts`): each rule in a
// small room, and whole ways for a few seeds that nobody gets stuck on.
import type { Room, RoomDoorway } from '@mastema/contracts';
import { arrowsIn, arrowsOf, type Command, type Sim, step } from '@mastema/sim';
import { FakeWorld } from '@mastema/sim/testing';
import { describe, expect, it } from 'vitest';

import { CLASSES, type PlayerClass } from '../src/classes';
import { BURNABLES, entry, PIECES, ROOMS } from '../src/content';
import { createFight, withClass } from '../src/duel';
import { worldBoxesOf } from '../src/world/pieces';
import { createWorld } from '../src/world/world';
import { HABITS, type Tally } from './difficulty/habits';
import { createSneaking } from './difficulty/sneaking';
import { goWhole, type Way, WAYS } from './difficulty/whole';
import { walking } from './walker';
import { type Errand, goThrough } from './whole-way';

const practice = entry(ROOMS, 'practice');
/** A bare floor 24 m by 8 m, with nothing on it and no light. */
const bare: Room = {
  ...practice,
  boxes: [{ centre: { x: 0, y: -0.2, z: 0 }, size: { x: 24, y: 0.4, z: 8 }, stone: 'floor' }],
  pieces: [],
  lights: [],
  spawns: practice.spawns.filter(({ control }) => control === 'player'),
  finds: [],
  burnables: [],
  webs: [],
};

const simOf = (room: Room): Sim =>
  createFight(room, 1, new FakeWorld(worldBoxesOf(room, PIECES, BURNABLES)));

const he = (sim: Sim): Sim['characters'][number] => {
  const found = sim.characters[0];
  if (!found) throw new Error('Nobody is there');
  return found;
};

describe('the pace of a walk', () => {
  it('is the one asked for, and a change of it is told', () => {
    const sim = simOf(bare);
    let pace: 'sneak' | 'walk' = 'sneak';
    const paces: string[] = [];
    const way = walking(
      sim,
      { x: he(sim).position.x + 4, y: 0, z: he(sim).position.z },
      () => pace,
    );
    for (let next = way.next(), tick = 0; !next.done; next = way.next(), tick++) {
      for (const command of next.value) if (command.kind === 'move') paces.push(command.pace);
      step(sim, next.value);
      if (tick === 20) pace = 'walk';
    }

    expect(paces[0]).toBe('sneak');
    expect(paces).toContain('walk');
  });
});

describe('a door a storey below the walk', () => {
  // Its doorway lies under the floor that he walks, as one of the storey below does.
  const below: Room = {
    ...bare,
    areas: [{ centre: { x: 0, y: 0, z: 0 }, size: { x: 24, y: 8, z: 8 } }],
    doorways: [
      {
        between: [0, 0],
        centre: { x: 1, y: -1.8, z: 0 },
        size: { x: 0.4, y: 2.4, z: 2 },
        door: 'shut',
      },
    ],
    spawns: bare.spawns.map((spawn) => ({ ...spawn, position: { x: 0, y: 0, z: 0 } })),
  };
  const presses = (pace?: () => 'walk') => {
    const sim = simOf(below);
    let count = 0;
    for (const commands of walking(sim, { x: 4, y: 0, z: 0 }, pace)) {
      count += commands.filter(({ kind }) => kind === 'interact').length;
      step(sim, commands);
    }
    return count;
  };

  it('is pressed at by the Warrior’s walk, and not by one that has a pace of its own', () => {
    expect(presses()).toBeGreaterThan(0);
    expect(presses(() => 'walk')).toBe(0);
  });
});

describe('the pace of one who opens from the dark', () => {
  // Two rooms side by side, joined by a doorway at x = 0.
  const areas = [
    { centre: { x: -6, y: 1.5, z: 0 }, size: { x: 12, y: 3, z: 8 } },
    { centre: { x: 6, y: 1.5, z: 0 }, size: { x: 12, y: 3, z: 8 } },
  ];
  const doorways: RoomDoorway[] = [
    {
      between: [0, 1],
      centre: { x: 0, y: 1.2, z: 0 },
      size: { x: 0.4, y: 2.4, z: 2 },
      door: 'none',
    },
  ];
  const at = (x: number) => ({
    ...bare,
    spawns: bare.spawns.map((spawn) => ({ ...spawn, position: { x, y: 0, z: 0 } })),
  });

  it('walks in the room that he began in, but sneaks from the door to one that he has not been through', () => {
    const far = simOf(at(-8));
    const near = simOf(at(-2));

    expect(createSneaking({ areas, doorways }, far).pace()).toBe('walk');
    const sneaking = createSneaking({ areas, doorways }, far);
    Object.assign(he(far).position, near.characters[0]?.position);
    sneaking.seen();
    expect(sneaking.pace()).toBe('sneak');
  });

  it('sneaks in a room until he has been through it, and then walks there', () => {
    const sim = simOf(at(-8));
    const sneaking = createSneaking({ areas, doorways }, sim);
    const goTo = (x: number) => {
      Object.assign(he(sim).position, { x });
      sneaking.seen();
    };

    goTo(8);
    expect(sneaking.pace()).toBe('sneak');
    goTo(-8);
    goTo(8);

    expect(sneaking.pace()).toBe('walk');
  });
});

/** The room `watch` for a class, with its goblin turned so many degrees from +x. */
const watched = (playerClass: PlayerClass, facing: number): Room => {
  const watch = entry(ROOMS, 'watch');
  const spawns = watch.spawns.map((spawn) =>
    spawn.control === 'brain' ? { ...spawn, facing } : spawn,
  );
  return withClass({ ...watch, spawns }, playerClass);
};

/** Takes him to a place beyond the goblin with the habits of his class, and says what came of it. */
async function played(room: Room, way: keyof typeof HABITS, to = { x: -10, y: 0, z: 3 }) {
  const world = await createWorld(worldBoxesOf(room, PIECES, BURNABLES));
  try {
    const sim = createFight(room, 1, world);
    const habits = HABITS[way](room, sim);
    const uses: string[] = [];
    const errands: Errand[] = [{ what: 'the far side', at: to, work: 'pass' }];
    const given: Command['kind'][] = [];
    const end = goThrough(
      sim,
      errands,
      () => {
        for (const event of sim.events) {
          if (event.kind === 'committed' && event.character === 0) uses.push(event.skill);
          if (event.kind === 'dropped') given.push('drop');
        }
      },
      habits,
    );
    const tally: Tally = habits.tally();
    return { sim, end, uses, tally, drops: given.length };
  } finally {
    world.destroy();
  }
}

describe('one who opens from the dark', () => {
  it('lets his torch fall at the start and does not take it up again', async () => {
    const lit: Room = {
      ...watched(CLASSES.rogue, 180),
      lights: [
        ...entry(ROOMS, 'watch').lights,
        {
          source: 'torch',
          position: { x: -8, y: 1.5, z: 0 },
          lit: true,
          mount: 'hand',
          towards: null,
          carriedBy: 0,
        },
      ],
    };

    const { sim, drops } = await played(lit, 'rogue way out');

    expect(drops).toBe(1);
    expect(sim.lights.filter(({ carriedBy }) => carriedBy === 0)).toEqual([]);
  });

  it('opens on a foe that he sees from behind with a Backstab, as the Rogue', async () => {
    const { uses, tally } = await played(watched(CLASSES.rogue, 180), 'rogue way out');

    expect(uses[0]).toBe('backstab');
    expect(tally).toMatchObject({ tried: 1, cameOff: 1, passedBy: 0 });
  });

  it('opens with an Aimed Shot from where he stands, as the Hunter', async () => {
    const { uses, tally } = await played(watched(CLASSES.hunter, 180), 'hunter way out');

    expect(uses[0]).toBe('aimed-shot');
    expect(tally).toMatchObject({ tried: 1, cameOff: 1, passedBy: 0 });
  });

  it('goes on by the way out where there is no way behind', async () => {
    // The goblin looks at him with its back to the edge of the floor, and he sees further in the
    // dark than it does.
    const goblin = entry(ROOMS, 'watch').spawns.filter(({ control }) => control === 'brain');
    const room = withClass(
      {
        ...bare,
        spawns: [
          ...bare.spawns.map((spawn) => ({ ...spawn, position: { x: 4.3, y: 0, z: 0 } })),
          ...goblin.map((spawn) => ({ ...spawn, position: { x: 11.5, y: 0, z: 0 }, facing: 180 })),
        ],
      },
      CLASSES.rogue,
    );

    const { end, tally } = await played(room, 'rogue way out', { x: 9, y: 0, z: 0 });

    expect(tally).toMatchObject({ tried: 0, passedBy: 1 });
    expect(end.end).not.toBe('did not get to the far side');
  });

  it('picks up his arrows after his fight, as the Hunter', async () => {
    const { sim, uses } = await played(watched(CLASSES.hunter, 180), 'hunter way out');

    expect(uses).toContain('aimed-shot');
    const lying = arrowsIn(sim).filter(({ state }) => state === 'stuck' || state === 'lying');
    expect(lying).toEqual([]);
    const broken = arrowsIn(sim).filter(({ state }) => state === 'broken').length;
    expect(arrowsOf(sim, 0)).toBe(30 - broken);
  });
});

describe('whole dungeons for each class', () => {
  const ways = Object.keys(WAYS).filter(
    (way) => way.startsWith('rogue') || way.startsWith('hunter'),
  );

  // In 45 a door is right by the start, where the torch that he lets fall lies.
  it.each(ways)('end with him out or dead and never stuck, %s', async (way) => {
    for (const seed of [0, 1, 2, 45]) {
      const run = await goWhole(seed, way as Way);

      expect(['left', 'dead']).toContain(run.end);
      expect(run.ofClass).toBeDefined();
    }
  });

  // In 11 he comes to the first of its two potions, hurt enough to drink it. In 3 he lives long
  // enough to need both that he carries.
  it.each([
    ['by the potions', 11, { lay: 2, found: 1, drunk: 1 }],
    ['way out with two potions', 3, { lay: 2, found: 0, drunk: 2 }],
  ] as const)('count the potions of the Warrior, %s', async (way, seed, potions) => {
    expect(await goWhole(seed, way)).toMatchObject({ potions });
  });
});
