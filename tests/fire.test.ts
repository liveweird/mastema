// Fire in the real room `fire`, with the real numbers (docs/design/light.md#things-that-burn): a
// barrel that catches is news to whoever sees it, and those who fight about barrels that burn get
// where they are going.
import type { Room } from '@mastema/contracts';
import {
  awareness,
  burnableOf,
  type Command,
  createSim,
  describeCombat,
  describeSenses,
  secondsToTicks,
  type Sim,
  step,
} from '@mastema/sim';
import { describe, expect, it } from 'vitest';

import { BURNABLES, entry, PIECES, ROOMS } from '../apps/game/src/content';
import { setupOf } from '../apps/game/src/duel';
import { worldBoxesOf } from '../apps/game/src/world/pieces';
import { FakeWorld } from '../packages/sim/src/testing/fake-world';

const room: Room = entry(ROOMS, 'fire');
const WARRIOR = 0;
const GOBLIN = 1;
const interact: Command = { kind: 'interact', character: WARRIOR };

/**
 * The room with the Warrior before the first of the two barrels, his torch lit, and one goblin with
 * its own brain facing him from this place.
 */
function scene(seed: number, x: number, z: number, who = 'goblin-skirmisher'): Sim {
  const [warrior] = room.spawns;
  if (!warrior) throw new Error('The room has no spawn');
  const changed: Room = {
    ...room,
    lights: room.lights.map((light, i) => (i === 0 ? { ...light, lit: true } : light)),
    spawns: [
      { ...warrior, position: { x: -1, y: 0, z: 1 }, facing: 90 },
      {
        character: who,
        control: 'brain',
        personality: who,
        position: { x, y: 0, z },
        facing: (Math.atan2(1 - z, -1 - x) * 180) / Math.PI,
      },
    ],
  };
  const world = new FakeWorld(worldBoxesOf(changed, PIECES, BURNABLES));
  return createSim({ ...setupOf(changed, seed), world });
}

const run = (sim: Sim, ticks: number, ...commands: Command[]): void => {
  step(sim, commands);
  for (let tick = 1; tick < ticks; tick++) step(sim);
};

const apart = (sim: Sim): number => {
  const [a, b] = sim.characters;
  return a && b ? Math.hypot(a.position.x - b.position.x, a.position.z - b.position.z) : NaN;
};

describe('a barrel that burns in the room of fire', () => {
  it('is a light that a goblin did not expect', () => {
    const sim = scene(1, -6, -4.5);
    /** The first of the dark lights that are there for what burns. */
    const spare = room.lights.length;

    run(sim, 30);
    expect(describeSenses(sim, GOBLIN).lights[spare]).toBeUndefined();
    run(sim, 90, interact);

    expect(burnableOf(sim, 1)).toMatchObject({ stage: 'burning', light: spare });
    expect(describeSenses(sim, GOBLIN).lights[spare]?.tick).toBeGreaterThan(0);
  });

  // Behind the barrel that he sets alight, and so through or round its flames: one that does not fear
  // fire. What goblins do about it is asked in fear-of-fire.test.ts.
  it.each([1, 2, 3, 4])(
    'does not stop an orc that comes for him from behind it (seed %i)',
    (seed) => {
      const sim = scene(seed, -1, 4.8, 'orc-warrior');
      let nearest = apart(sim);

      run(sim, 90, interact);
      for (let tick = 0; tick < 900; tick++) {
        step(sim);
        if (!sim.characters[GOBLIN]?.dead) nearest = Math.min(nearest, apart(sim));
      }

      expect(burnableOf(sim, 1)?.stage).toBe('burnt');
      // It has come to him, or fire was its end.
      expect(nearest < 2 || sim.characters[GOBLIN]?.dead).toBe(true);
    },
  );

  // It has no way onto the barrel, where the light is: it looks about, gives up, and is as before.
  it('leaves a goblin that saw only its light to give up in the end', () => {
    const sim = scene(1, -6, -4.5);

    run(sim, 1500, interact);

    expect(awareness(sim, GOBLIN, WARRIOR).stage).not.toBe('alerted');
    expect(describeSenses(sim, GOBLIN).noticed).toEqual([]);
  });
});

describe('a barrel that a burning arrow sets alight', () => {
  const HUNTER = 0;
  /** The lone barrel, across the hall from the torch on the wall. */
  const BARREL = { x: -4, y: 0, z: -2.5 };
  /** One who looks at the barrel, with the Hunter behind him and out of the way of his arrow. */
  const ITS_PLACE = { x: -1, y: 0, z: 0 };

  it('is news to a goblin, whose suspicion goes to the fire and not to the Hunter', () => {
    const [warrior] = room.spawns;
    if (!warrior) throw new Error('The room has no spawn');
    const changed: Room = {
      ...room,
      lights: room.lights.filter(({ mount }) => mount === 'wall'),
      spawns: [
        {
          ...warrior,
          character: 'hunter',
          personality: 'average-hunter',
          position: { x: 3, y: 0, z: -4.3 },
        },
        {
          character: 'goblin-skirmisher',
          control: 'brain',
          personality: 'goblin-skirmisher',
          position: ITS_PLACE,
          facing: (Math.atan2(BARREL.z - ITS_PLACE.z, BARREL.x - ITS_PLACE.x) * 180) / Math.PI,
        },
      ],
    };
    const world = new FakeWorld(worldBoxesOf(changed, PIECES, BURNABLES));
    const sim = createSim({ ...setupOf(changed, 1), world });

    run(
      sim,
      60,
      { kind: 'aim', character: HUNTER, x: 3, z: -5.5 },
      { kind: 'interact', character: HUNTER },
    );
    run(
      sim,
      120,
      { kind: 'aim', character: HUNTER, x: BARREL.x, z: BARREL.z },
      { kind: 'use', character: HUNTER, skill: 'quick-shot' },
    );

    expect(burnableOf(sim, 0)?.stage).toBe('burning');
    const noted = describeSenses(sim, GOBLIN).lights[changed.lights.length];
    expect(noted?.tick).toBeGreaterThan(0);
    expect(noted).toMatchObject({ x: BARREL.x, z: BARREL.z });
    const known = describeSenses(sim, GOBLIN).others[HUNTER];
    expect(known?.stage).toBe('suspicious');
    const { x = NaN, z = NaN } = known?.place ?? {};
    expect(Math.hypot(x - BARREL.x, z - BARREL.z)).toBeLessThan(1);
    expect(describeSenses(sim, GOBLIN).noticed).toEqual([]);
  });
});

describe('the fire of the real numbers', () => {
  /** The room with these things that burn and these lights more, and only its Warrior. */
  function burns(burnables: Room['burnables'], lights: Room['lights'] = []): Sim {
    const [warrior] = room.spawns;
    if (!warrior) throw new Error('The room has no spawn');
    const changed: Room = {
      ...room,
      burnables,
      lights: [...room.lights, ...lights],
      spawns: [warrior],
    };
    const world = new FakeWorld(worldBoxesOf(changed, PIECES, BURNABLES));
    return createSim({ ...setupOf(changed, 1), world });
  }
  const crate = (x: number, z: number) => ({
    kind: 'crate',
    position: { x, y: 0, z },
    turn: 0 as const,
  });
  const WARMS = secondsToTicks(entry(BURNABLES, 'crate').warms);
  const LASTS = secondsToTicks(entry(BURNABLES, 'crate').lasts);

  it('lets a pyre set a crate alight that stands beside it, and not one further off', () => {
    const pyre = {
      source: 'pyre',
      position: { x: 0, y: 1.7, z: -3 },
      lit: true,
      mount: 'none' as const,
      towards: null,
      carriedBy: null,
    };
    const sim = burns([crate(1.4, -3), crate(-3.2, -3)], [pyre]);

    run(sim, WARMS);

    expect(burnableOf(sim, 0)?.stage).toBe('burning');
    expect(burnableOf(sim, 1)).toMatchObject({ stage: 'whole', warmth: 0 });
  });

  // The row of the room, by heat alone: the last catches when all before it have warmed the next.
  it('takes each crate of the row in turn, and all are burnt after their warming and fuel', () => {
    const row = room.burnables.filter(({ position }) => position.x === -6.2);
    expect(row).toHaveLength(5);
    const pyre = {
      source: 'pyre',
      position: { x: -6.2, y: 1.7, z: -2.6 },
      lit: true,
      mount: 'none' as const,
      towards: null,
      carriedBy: null,
    };
    const sim = burns(row, [pyre]);
    const caught: number[] = [];

    for (let tick = 0; tick < 5 * WARMS + LASTS; tick++) {
      step(sim);
      row.forEach((_, thing) => {
        const now = burnableOf(sim, thing);
        if (now?.stage === 'burning') caught[thing] ??= now.since;
      });
    }

    expect(caught).toEqual([1, 2, 3, 4, 5].map((place) => place * WARMS));
    expect(row.map((_, thing) => burnableOf(sim, thing)?.stage)).toEqual(row.map(() => 'burnt'));
  });
});

// The two of the room lie some steps off, so this one lays one at the Warrior's feet instead.
describe('a flask of oil with the real numbers', () => {
  const [warrior] = room.spawns;
  if (!warrior) throw new Error('The room has no spawn');
  const flask = { item: 'oil-flask', position: { x: -1, y: 0, z: 1 }, heldBy: null };
  const laid: Room = {
    ...room,
    finds: [flask],
    lights: room.lights.map((light, i) => (i === 0 ? { ...light, lit: true } : light)),
    spawns: [
      { ...warrior, position: flask.position, facing: 0 },
      {
        character: 'goblin-skirmisher',
        control: 'player',
        personality: 'goblin-skirmisher',
        position: { x: -3.4, y: 0, z: -1.9 },
        facing: 180,
      },
    ],
  };
  const setup = setupOf(laid, 1);

  it('brings one pool for it, flat and as wide as it burns', () => {
    const pools = setup.burnables?.filter(({ loose }) => loose);

    expect(pools).toEqual([
      expect.objectContaining({ height: 0, radius: 0.75, kind: entry(BURNABLES, 'oil') }),
    ]);
    expect(setupOf({ ...room, finds: [] }, 1).burnables?.some(({ loose }) => loose)).toBe(false);
  });

  it('is picked up, thrown with a lit torch, and burns a goblin where it lands', () => {
    const world = new FakeWorld(worldBoxesOf(laid, PIECES, BURNABLES));
    const sim = createSim({ ...setup, world });
    const pool = (setup.burnables?.length ?? 0) - 1;
    run(sim, 60, interact);

    run(
      sim,
      // The first harm comes a second after he caught.
      140,
      { kind: 'aim', character: WARRIOR, x: -3.4, z: -1.9 },
      { kind: 'use', character: WARRIOR, skill: 'oil-flask' },
    );

    expect(burnableOf(sim, pool)).toMatchObject({ kind: 'oil', stage: 'burning' });
    const goblin = sim.characters[GOBLIN];
    expect(describeCombat(sim, GOBLIN).health).toBeLessThan(goblin?.stats.health ?? 0);
  });
});
