// The senses in the duel room, with the numbers of content/. It is here, and not under packages/sim,
// because a package may not read content/.
import {
  createSim,
  describeSenses,
  type IWorldQuery,
  type Pace,
  type Sim,
  step,
} from '@mastema/sim';
import { FakeWorld } from '@mastema/sim/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import {
  BURNABLES,
  CHARACTERS,
  CONTENT,
  entry,
  LIGHT_SOURCES,
  PERSONALITIES,
  PIECES,
  ROOMS,
  SKILLS,
} from '../apps/game/src/content';
import { rulesOf } from '../apps/game/src/duel';
import { boxesOf } from '../apps/game/src/world/pieces';
import { createWorld, type World } from '../apps/game/src/world/world';

const WARRIOR = 0;
const GOBLIN = 1;

const room = entry(ROOMS, 'duel');

function duel(world: IWorldQuery): Sim {
  return createSim({
    seed: 1,
    world,
    lights: room.lights.map(({ source, position, lit }) => ({
      source: entry(LIGHT_SOURCES, source),
      position,
      lit,
    })),
    rules: rulesOf(CONTENT),
    characters: room.spawns.map(({ character, control, personality, position, facing }) => ({
      character: entry(CHARACTERS, character),
      skills: entry(CHARACTERS, character).skills.map((id) => entry(SKILLS, id)),
      personality: entry(PERSONALITIES, personality),
      control,
      position,
      facing,
    })),
  });
}

const goblinKnows = (sim: Sim) => describeSenses(sim, GOBLIN).others[WARRIOR];

function between(sim: Sim): number {
  const [a, b] = sim.characters;
  if (!a || !b) throw new Error('The duel needs two');
  return Math.hypot(a.position.x - b.position.x, a.position.z - b.position.z);
}

interface Walked {
  /** How far apart they were when the goblin first noticed him, or `null` if it never did. */
  readonly noticedAt: number | null;
  readonly sense: string | undefined;
  /** How far apart they ended. */
  readonly end: number;
}

/**
 * The Warrior goes through the points in turn, at one pace, until he is `near` metres from the goblin
 * or has passed them all.
 */
function go(sim: Sim, pace: Pace, near: number, points: readonly (readonly [number, number])[]) {
  let noticedAt: number | null = null;
  let sense: string | undefined;
  let next = 0;
  for (let tick = 0; tick < 3600 && between(sim) > near; tick += 1) {
    const here = sim.characters[WARRIOR]?.position;
    const there = points[next];
    if (!here || !there) break;
    const [x, z] = [there[0] - here.x, there[1] - here.z];
    if (Math.hypot(x, z) < 0.1) {
      next += 1;
      continue;
    }
    step(sim, [
      { kind: 'move', character: WARRIOR, x, z, pace },
      { kind: 'aim', character: WARRIOR, x: there[0], z: there[1] },
    ]);
    if (noticedAt === null && goblinKnows(sim)?.stage !== 'unaware') {
      noticedAt = between(sim);
      sense = goblinKnows(sim)?.sense;
    }
  }
  return { noticedAt, sense, end: between(sim) } satisfies Walked;
}

describe.each(['FakeWorld', 'Jolt'])('the senses in the duel room, on %s', (kind) => {
  let world: IWorldQuery;
  let jolt: World | undefined;

  beforeAll(async () => {
    if (kind === 'Jolt') jolt = await createWorld(boxesOf(room, PIECES, BURNABLES));
    world = jolt ?? new FakeWorld(boxesOf(room, PIECES, BURNABLES));
  });
  afterAll(() => jolt?.destroy());

  it('lets nobody notice anybody at tick 1', () => {
    const sim = duel(world);
    step(sim);

    expect(sim.events).toEqual([]);
    expect(describeSenses(sim, WARRIOR).noticed).toEqual([]);
    expect(describeSenses(sim, GOBLIN).noticed).toEqual([]);
    expect(goblinKnows(sim)?.stage).toBe('unaware');
  });

  it('makes the goblin suspicious when the Warrior walks to within 7.8 m', () => {
    const { noticedAt, sense } = go(duel(world), 'walk', 7.5, [[-4, -3.5]]);

    expect(sense).toBe('hearing');
    // The first step within the reach: a step of walking is 5.5 cm.
    expect(noticedAt).toBeLessThanOrEqual(7.8 + 1e-9);
    expect(noticedAt).toBeGreaterThan(7.745);
  });

  it('lets him sneak to 1.9 m behind it', () => {
    // Round to the far side of the goblin from the torch it faces, and up to it.
    const { noticedAt, end } = go(duel(world), 'sneak', 1.9, [
      [3, 1],
      [-4, 1],
      [-4, -3.5],
    ]);

    expect(end).toBeLessThanOrEqual(1.9);
    expect(end).toBeGreaterThan(1.87);
    expect(noticedAt).toBeNull();
  });

  it('hears him sneaking within 1.82 m', () => {
    const { noticedAt, sense } = go(duel(world), 'sneak', 1.6, [
      [3, 1],
      [-4, 1],
      [-4, -3.5],
    ]);

    expect(sense).toBe('hearing');
    expect(noticedAt).toBeLessThanOrEqual(1.82 + 1e-9);
    expect(noticedAt).toBeGreaterThan(1.79);
  });

  it('hears him run at 11.5 m', () => {
    const sim = duel(world);
    expect(between(sim)).toBeCloseTo(11.54, 2);

    const { noticedAt, sense } = go(sim, 'run', 11.5, [[-4, -3.5]]);

    expect(sense).toBe('hearing');
    expect(noticedAt).toBeGreaterThan(11.4);
    expect(noticedAt).toBeLessThanOrEqual(11.5);
  });
});
