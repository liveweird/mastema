// The goblin in the duel room, with the numbers of content/. It is here, and not under packages/sim,
// because a package may not read content/.
import {
  type Command,
  createSim,
  describeBrain,
  describeSenses,
  hashSim,
  type IWorldQuery,
  type Sim,
  step,
} from '@mastema/sim';
import { FakeWorld } from '@mastema/sim/testing';
import * as fc from 'fast-check';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import {
  CHARACTERS,
  COMBAT_RULES,
  entry,
  LIGHT_SOURCES,
  PERSONALITIES,
  PIECES,
  ROOMS,
  SENSES_RULES,
  SKILLS,
} from '../apps/game/src/content';
import { boxesOf } from '../apps/game/src/world/pieces';
import { createWorld, type World } from '../apps/game/src/world/world';

const room = entry(ROOMS, 'duel');
const boxes = boxesOf(room, PIECES);
const SECOND = 60;

interface Spot {
  readonly x: number;
  readonly z: number;
  readonly facing: number;
}

interface Duel {
  readonly sim: Sim;
  readonly warrior: number;
  readonly goblin: number;
}

interface Options {
  readonly seed?: number;
  readonly goblinFirst?: boolean;
  /** Where they stand, if not where the room puts them. */
  readonly him?: Spot;
  readonly it?: Spot;
}

function duel(world: IWorldQuery, { seed = 1, goblinFirst = false, him, it }: Options = {}): Duel {
  const spawns = room.spawns.map(({ character, control, personality, position, facing }) => {
    const spot = control === 'player' ? him : it;
    return {
      character: entry(CHARACTERS, character),
      skills: entry(CHARACTERS, character).skills.map((id) => entry(SKILLS, id)),
      personality: entry(PERSONALITIES, personality),
      control,
      position: spot ? { x: spot.x, y: 0, z: spot.z } : position,
      facing: spot?.facing ?? facing,
    };
  });
  const sim = createSim({
    seed,
    world,
    lights: room.lights.map(({ source, position, lit }) => ({
      source: entry(LIGHT_SOURCES, source),
      position,
      lit,
    })),
    rules: { combat: entry(COMBAT_RULES, 'rules'), senses: entry(SENSES_RULES, 'rules') },
    characters: goblinFirst ? spawns.reverse() : spawns,
  });
  const goblin = sim.characters.findIndex(({ control }) => control === 'brain');
  return { sim, goblin, warrior: 1 - goblin };
}

/** The two 4 m apart in the open, face to face. */
const FACED: Options = {
  him: { x: 0, z: 2.5, facing: 217 },
  it: { x: -3.2, z: 0.1, facing: 37 },
};

/** How the goblin's enemy stands to it. */
function between({ sim, warrior, goblin }: Duel) {
  const from = sim.characters[warrior]?.position;
  const to = sim.characters[goblin]?.position;
  if (!from || !to) throw new Error('The duel needs two');
  const x = to.x - from.x;
  const z = to.z - from.z;
  return { x, z, far: Math.hypot(x, z), to, from };
}

type Player = (duel: Duel) => readonly Command[];

const stands: Player = () => [];

const hides: Player = (fight) => {
  const { to } = between(fight);
  const character = fight.warrior;
  return [
    { kind: 'aim', character, x: to.x, z: to.z },
    { kind: 'guard', character, up: true },
  ];
};

/** Runs up and Cleaves as often as he can. */
const spams: Player = (fight) => {
  const { x, z, far, to } = between(fight);
  const character = fight.warrior;
  return [
    { kind: 'aim', character, x: to.x, z: to.z },
    { kind: 'move', character, x: far > 1.2 ? x : 0, z: far > 1.2 ? z : 0, pace: 'run' },
    { kind: 'use', character, skill: 'cleave' },
  ];
};

const runsAway: Player = (fight) => {
  const { x, z, from } = between(fight);
  const character = fight.warrior;
  return [
    { kind: 'aim', character, x: from.x - x, z: from.z - z },
    { kind: 'move', character, x: -x, z: -z, pace: 'run' },
  ];
};

/** Fights until someone dies, but no longer than so many seconds. Gives who has won, if anyone. */
function fightOut(fight: Duel, player: Player, seconds: number): string | null {
  const { sim } = fight;
  while (sim.tick < seconds * SECOND) {
    step(sim, player(fight));
    for (const event of sim.events) if (event.kind === 'ended') return event.winner;
  }
  return null;
}

/** How many of the fights with the seeds 1 to `count` the goblin wins. */
function wins(
  world: IWorldQuery,
  player: Player,
  count: number,
  seconds: number,
  options: Options,
) {
  let won = 0;
  for (let seed = 1; seed <= count; seed += 1) {
    if (fightOut(duel(world, { ...options, seed }), player, seconds) === 'greenskins') won += 1;
  }
  return won;
}

const stageOf = ({ sim, goblin, warrior }: Duel) =>
  describeSenses(sim, goblin).others[warrior]?.stage;

describe.each(['FakeWorld', 'Jolt'])('the goblin in the duel room, on %s', (kind) => {
  let world: IWorldQuery;
  let jolt: World | undefined;

  beforeAll(async () => {
    if (kind === 'Jolt') jolt = await createWorld(boxes);
    world = jolt ?? new FakeWorld(boxes);
  });
  afterAll(() => jolt?.destroy());

  describe.each([false, true])('listed first: %s', (goblinFirst) => {
    it('kills a player who stands still', () => {
      expect(wins(world, stands, 20, 60, { ...FACED, goblinFirst })).toBe(20);
    });

    it('mostly beats one who only Cleaves', () => {
      expect(wins(world, spams, 40, 60, { ...FACED, goblinFirst })).toBeGreaterThanOrEqual(24);
    });

    it('strikes back after it blocks a Cleave, before he strikes again', () => {
      let blocked = 0;
      let answered = 0;
      for (let seed = 1; seed <= 40; seed += 1) {
        const fight = duel(world, { ...FACED, goblinFirst, seed });
        const { sim, goblin } = fight;
        // Whether its last deed was a block that no blow has followed yet.
        let open = false;
        for (let over = false; !over && sim.tick < 60 * SECOND;) {
          step(sim, spams(fight));
          for (const event of sim.events) {
            if (event.kind === 'ended') over = true;
            if (event.kind !== 'hit' && event.kind !== 'blocked' && event.kind !== 'parried')
              continue;
            if (open && event.kind === 'hit' && event.by === goblin) answered += 1;
            open = event.kind === 'blocked' && event.by !== goblin;
            if (open) blocked += 1;
          }
        }
      }

      expect(blocked).toBeGreaterThan(40);
      expect(answered / blocked).toBeGreaterThan(0.6);
    });

    it('breaks the guard of one who only hides behind it', () => {
      expect(wins(world, hides, 20, 90, { ...FACED, goblinFirst })).toBeGreaterThanOrEqual(12);
    });

    it('hunts down one who runs away', () => {
      expect(wins(world, runsAway, 20, 60, { ...FACED, goblinFirst })).toBeGreaterThanOrEqual(18);
    });

    it('does not turn to one who sneaks up from behind, and does to one who runs', () => {
      // It stands at its post and faces the torch. He comes from the far side of the room.
      const come = (pace: 'sneak' | 'run') => {
        const fight = duel(world, { goblinFirst, him: { x: -4, z: 4, facing: 270 } });
        const { sim, warrior: character, goblin } = fight;
        const before = { ...sim.characters[goblin]?.facing };
        while (between(fight).far > 2.7 && sim.tick < 30 * SECOND) {
          step(sim, [{ kind: 'move', character, x: 0, z: -1, pace }]);
        }
        const { x = 0, z = 0 } = sim.characters[goblin]?.facing ?? {};
        return x * (before.x ?? 0) + z * (before.z ?? 0);
      };

      expect(come('sneak')).toBe(1);
      expect(come('run')).toBeLessThan(0);
    });

    it('goes to look for one it has heard, and finds him behind the pillar', () => {
      const fight = duel(world, { goblinFirst });
      const { sim, warrior: character } = fight;
      // He runs a few steps in the dark, out of its sight, and waits.
      for (let tick = 0; tick < 40; tick += 1) {
        step(sim, [
          { kind: 'aim', character, x: 0, z: 0.5 },
          { kind: 'move', character, x: tick < 30 ? -1 : 0, z: 0, pace: 'run' },
        ]);
      }
      expect(stageOf(fight)).toBe('suspicious');

      for (let tick = 0; tick < 8 * SECOND && stageOf(fight) !== 'alerted'; tick += 1) step(sim);

      expect(stageOf(fight)).toBe('alerted');
    });

    it('goes back to its post, to within 0.3 m, when it has lost him', () => {
      const fight = duel(world, { goblinFirst, him: { x: 2, z: 5.5, facing: 180 } });
      const { sim, warrior: character, goblin } = fight;
      const post = { ...sim.characters[goblin]?.position };
      step(sim, [{ kind: 'use', character, skill: 'cleave' }]);
      // Out of the world, for he could not leave the room unheard.
      for (let tick = 0; tick < 66; tick += 1) step(sim);
      Object.assign(sim.characters[character]?.position ?? {}, { x: 900, z: 900 });
      let furthest = 0;
      const away = () => {
        const { x = NaN, z = NaN } = sim.characters[goblin]?.position ?? {};
        return Math.hypot(x - (post.x ?? NaN), z - (post.z ?? NaN));
      };

      for (let tick = 0; tick < 30 * SECOND; tick += 1) {
        step(sim);
        furthest = Math.max(furthest, away());
      }

      expect(furthest).toBeGreaterThan(3);
      expect(stageOf(fight)).toBe('unaware');
      expect(away()).toBeLessThanOrEqual(0.3);
    });
  });

  it('gives the same run for the same seed and commands', () => {
    const hashes = (seed: number): number[] => {
      const fight = duel(world, { ...FACED, seed });
      return Array.from({ length: 600 }, () => {
        step(fight.sim, spams(fight));
        return hashSim(fight.sim);
      });
    };

    expect(hashes(5)).toEqual(hashes(5));
    expect(hashes(5).at(-1)).not.toBe(hashes(6).at(-1));
  });

  it('always arrives: from any free point to any other in under 20 s', async () => {
    const free = fc
      .record({
        x: fc.integer({ min: -860, max: 860 }).map((cm) => cm / 100),
        z: fc.integer({ min: -660, max: 660 }).map((cm) => cm / 100),
      })
      .filter(({ x, z }) => {
        const at = { x, y: 0, z };
        const hit = { fraction: 0, normalX: 0, normalZ: 0 };
        return !world.sweep({ radius: 0.35, height: 1.2 }, at, at, hit);
      });
    await fc.assert(
      fc.property(free, free, (from, to) => {
        fc.pre(Math.hypot(from.x - to.x, from.z - to.z) > 1);
        // The Warrior starts at his spawn, which has to be free too.
        const [spawn] = room.spawns;
        const { x: hisX = 0, z: hisZ = 0 } = spawn?.position ?? {};
        fc.pre(Math.hypot(from.x - hisX, from.z - hisZ) > 1);
        const { sim, goblin, warrior } = duel(world, { it: { ...from, facing: 0 } });
        // It believes that it heard him there, and searches the place. He himself is far away.
        Object.assign(sim.characters[warrior]?.position ?? {}, { x: 900, z: 900 });
        const inside = sim as unknown as {
          senses: { now: Record<number, object>; ring: Record<number, object>[] }[];
        };
        const heard = () => ({ stage: 'searching', sense: 'hearing', tick: sim.tick });
        let nearest = Infinity;
        for (let tick = 0; tick < 20 * SECOND && nearest > 0.5; tick += 1) {
          const { now, ring } = inside.senses[goblin] ?? { now: {}, ring: [] };
          for (const known of [now, ...ring]) {
            Object.assign(known[warrior] ?? {}, heard(), { place: { ...to, y: 0 } });
          }
          step(sim);
          const { x = NaN, z = NaN } = sim.characters[goblin]?.position ?? {};
          nearest = Math.min(nearest, Math.hypot(x - to.x, z - to.z));
        }
        expect(nearest).toBeLessThanOrEqual(0.5);
      }),
      { seed: 319, numRuns: 300 },
    );
  });
});

it('gives the overlay every score, the choice and the reason', () => {
  const fight = duel(new FakeWorld(boxes), FACED);
  for (let tick = 0; tick < 120; tick += 1) step(fight.sim, spams(fight));

  const { decision } = describeBrain(fight.sim, fight.goblin);

  expect(decision?.option).not.toBe('none');
  expect(decision?.why).not.toBe('');
  expect(Object.keys(decision?.scores ?? {})).toHaveLength(9);
  // The Warrior's brain is there too, for the bot, and does nothing while the player has him.
  expect(describeBrain(fight.sim, fight.warrior).decision?.option).toBe('none');
});
