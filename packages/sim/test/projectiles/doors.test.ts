// Arrows and a door that a hand works: one stuck in it comes down as it opens, and one in the air
// inside it as it shuts sticks there (slice 15c of docs/milestones/m4-doors.md).
import type { RoomDoorway } from '@mastema/contracts';
import { describe, expect, it } from 'vitest';

import { type Command, createSim, doorOf, type Sim, step } from '../../src';
import type { Arrow } from '../../src/projectiles';
import type { RunningSim } from '../../src/sim';
import { FakeWorld } from '../../src/testing/fake-world';
import { placed, run } from '../combat/fixtures';
import { block, slab } from '../walks';
import { archer, arrowsIn, rulesWith, SHOT } from './fixtures';

/** The ticks of a work at a door, by the rules. */
const WORK = 30;
/** How far above the floor an arrow lies. */
const LIES = 0.02;

const BOXES = [
  slab(-6.3, 6.3, -4.3, 4.3, 0),
  block(-0.15, 0.15, -4, -0.95),
  block(-0.15, 0.15, 0.95, 4),
];
const doorway = (door: RoomDoorway['door']): RoomDoorway => ({
  centre: { x: 0, y: 1.5, z: 0 },
  size: { x: 0.3, y: 3, z: 2 },
  between: [0, 1],
  door,
});
/** No arrow breaks, and none leaves its way. */
const SURE = rulesWith({ scatter: 0, survives: { body: 1, stone: 1 } });

/** A Warrior a metre before the door on one side, and an archer on the other. */
function range(door: RoomDoorway['door']): Sim {
  const sim = createSim({
    seed: 1,
    world: new FakeWorld(BOXES),
    boxes: BOXES,
    lights: [],
    rules: SURE,
    characters: [placed({ x: -1 }), placed(archer(3))],
    doorways: [doorway(door)],
  });
  step(sim);
  return sim;
}

const interact: Command = { kind: 'interact', character: 0 };
const shoot: Command = { kind: 'use', character: 1, skill: SHOT.id };
const chance = (sim: Sim): number => (sim as RunningSim).chance.state();
const first = (sim: Sim): Arrow => arrowsIn(sim)[0] ?? expect.fail();

/** Puts the first arrow of the run at a place, in this state. */
function put(sim: Sim, state: Arrow['state'], x: number, y: number, z: number): Arrow {
  const arrow = first(sim);
  arrow.state = state;
  arrow.owner = -1;
  Object.assign(arrow.position, { x, y, z });
  Object.assign(arrow.way, { x: -1, y: 0, z: 0 });
  return arrow;
}

describe('an arrow and a door', () => {
  it('stuck in it lies at its foot once it opens, and no chance is drawn', () => {
    const sim = range('shut');
    run(sim, 90, shoot);
    const arrow = first(sim);
    expect(arrow.state).toBe('stuck');
    expect(arrow.position.x).toBeCloseTo(0.15 + LIES, 9);
    expect(arrow.position.y).toBeGreaterThan(1);
    const { x, z } = arrow.position;
    const before = chance(sim);

    const events = run(sim, WORK + 1, interact);

    expect(events.map(({ kind }) => kind)).toContain('opened');
    expect(arrow.state).toBe('lying');
    expect(arrow.position).toEqual({ x, y: LIES, z });
    expect(chance(sim)).toBe(before);
  });

  it.each<[string, number, number]>([
    ['on top of it', 0.05, 3.02],
    ['stuck 4 cm before its face', -0.19, 2],
  ])('comes down from %s', (_what, x, y) => {
    const sim = range('shut');
    const arrow = put(sim, y > 3 ? 'lying' : 'stuck', x, y, 0.4);

    run(sim, WORK + 1, interact);

    expect(doorOf(sim, 0)?.shut).toBe(false);
    expect(arrow.state).toBe('lying');
    expect(arrow.position.y).toBeCloseTo(LIES, 9);
  });

  it('stays where it is in a wall further off', () => {
    const sim = range('shut');
    const arrow = put(sim, 'stuck', -0.2, 2, 0.4);

    run(sim, WORK + 1, interact);

    expect(arrow.state).toBe('stuck');
    expect(arrow.position).toEqual({ x: -0.2, y: 2, z: 0.4 });
  });

  it('in the air inside a door that shuts sticks there', () => {
    const sim = range('open');
    run(sim, WORK, interact);
    const arrow = put(sim, 'flight', 0.05, 1.5, 0.4);
    arrow.skill = SHOT.id;

    const events = run(sim, 1);

    expect(events.map(({ kind }) => kind)).toEqual(['shut', 'struck']);
    expect(arrow.state).toBe('stuck');
    expect(arrow.position.x).toBeCloseTo(0.05 + LIES, 9);
    expect(arrow.position.y).toBe(1.5);
  });

  it('does not keep a door from shutting, stuck or lying', () => {
    for (const state of ['stuck', 'lying'] as const) {
      const sim = range('open');
      put(sim, state, 0, state === 'lying' ? LIES : 1.5, 0.4);
      // The hand is to take the door and not the arrow.
      step(sim, [{ kind: 'aim', character: 0, x: -0.3, z: 0 }]);

      run(sim, WORK + 1, interact);

      expect(doorOf(sim, 0)?.shut).toBe(true);
    }
  });
});
