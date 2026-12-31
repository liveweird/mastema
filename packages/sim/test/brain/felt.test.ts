// What a brain does in flames and after them: it runs out of them, and keeps out of the fire that it
// last felt, both once it has had its reaction to them. docs/design/ai.md says the same in words.
import { describe, expect, it } from 'vitest';

import { type BurnablePlacement, burnableOf, type Sim, step } from '../../src';
import { ignite } from '../../src/burnables';
import type { Stage } from '../../src/senses/awareness';
import type { RunningSim } from '../../src/sim';
import { FakeWorld } from '../../src/testing/fake-world';
import type { Box, Point } from '../../src/world-query';
import { barrel, boxOf, FLOOR, SCORCHING } from '../combat/fire';
import { GOBLIN } from '../combat/fixtures';
import { LIT, meeting, ordersOf, type Setting, viewOf } from './scenes';

/** The ticks of the reaction of a goblin here. */
const REACTION = 12;
/** How far from its flame the fire of a barrel reaches, in metres. */
const REACH = 0.9;
/** The ticks that a goblin needs at the most to run out of them from 0.7 m. */
const WALK = 8;
/** For how long a barrel of these tests burns, in seconds and in ticks. */
const LASTS = 4;
const BURNING = LASTS * 60;

/** A goblin 0.7 m from the barrel at the origin, on the +x side of it, facing away from it. */
const POST: Point = { x: 0.7, y: 0, z: 0 };
/** A place beyond the barrel: the straight way there from the post leads through the flames. */
const BEYOND: Point = { x: -3, y: 0, z: 0 };

const NEAR = barrel(0, 0, 0, { lasts: LASTS });

interface Scene extends Setting {
  readonly things?: readonly BurnablePlacement[];
  readonly walls?: readonly Box[];
  readonly at?: Point;
  readonly control?: 'player' | 'brain';
}

/** A goblin at its post and a Warrior far behind it who does nothing. */
function scene({
  things = [NEAR],
  walls = [],
  at = POST,
  control = 'brain',
  warrior,
  ...setting
}: Scene = {}) {
  const boxes = [FLOOR, ...walls, ...things.map(boxOf)];
  const made = meeting({
    rules: SCORCHING,
    world: new FakeWorld(boxes),
    boxes,
    lights: LIT,
    warrior: warrior ?? { x: -15, z: 12 },
    goblin: { x: at.x, z: at.z, facing: 0, control, stats: { ...GOBLIN, health: 500 } },
    burnables: things,
    ...setting,
  });
  return { sim: made.sim as RunningSim, goblin: made.goblin, warrior: made.warrior };
}

/** Writes over all that the goblin knows of the Warrior, so that its stage is this. */
function tell(sim: RunningSim, stage: Stage, place: Point, id = 1, warrior = 0): void {
  const senses = sim.senses[id] ?? expect.fail();
  for (const known of [senses.now, ...senses.ring]) {
    Object.assign(known[warrior] ?? {}, {
      stage,
      sense: 'sight',
      seen: stage === 'alerted',
      tick: sim.tick,
      place: { ...place },
    });
  }
}

const positionOf = (sim: Sim, id: number) => sim.characters[id]?.position ?? expect.fail();
/** How far it is from the middle of the barrel at the origin. */
const away = (sim: Sim, id: number): number => {
  const { x, z } = positionOf(sim, id);
  return Math.sqrt(x * x + z * z);
};
const burns = (sim: Sim, id: number): boolean =>
  (sim as RunningSim).effects[id]?.some(({ effect }) => effect === 'burning') ?? false;

/** What the goblin did from the tick on which the barrel was set alight until it was burnt. */
function watch(sim: RunningSim, id: number, told?: { stage: Stage; place: Point }) {
  ignite(sim, 0, -1);
  const lit = sim.tick;
  let entered: number | null = null;
  let left: number | null = null;
  let moved: number | null = null;
  let back = 0;
  let nearest = Infinity;
  const start = { ...positionOf(sim, id) };
  while (burnableOf(sim, 0)?.stage === 'burning') {
    if (told) tell(sim, told.stage, told.place);
    step(sim);
    const { x, z } = positionOf(sim, id);
    const inside = away(sim, id) <= REACH;
    if (inside) entered ??= sim.tick;
    if (moved === null && (x !== start.x || z !== start.z)) moved = sim.tick;
    if (entered !== null && !inside) left ??= sim.tick;
    if (left !== null) {
      nearest = Math.min(nearest, away(sim, id));
      if (inside) back += 1;
    }
  }
  return { lit, entered, moved, left, back, nearest, burnt: sim.tick };
}

describe('a brain that stands in flames', () => {
  it('runs out of them one reaction after it is first in them, and does not catch fire', () => {
    const { sim, goblin } = scene();

    const { entered, moved, left, back } = watch(sim, goblin);

    expect(entered).not.toBeNull();
    expect(moved).toBe((entered ?? 0) + REACTION);
    expect(left).toBeLessThanOrEqual((entered ?? 0) + REACTION + WALK);
    expect(back).toBe(0);
    expect(burns(sim, goblin)).toBe(false);
    expect(sim.characters[goblin]?.dead).toBe(false);
  });

  it.each([
    ['suspicious', BEYOND],
    ['searching', BEYOND],
    ['alerted', BEYOND],
    ['gaveUp', POST],
  ] as const)('leaves them and keeps out of them as it is %s', (stage, place) => {
    const { sim, goblin } = scene(
      stage === 'alerted' ? { warrior: { x: BEYOND.x, facing: 0 } } : {},
    );

    const { entered, left, back } = watch(sim, goblin, { stage, place });

    expect(left).toBeLessThanOrEqual((entered ?? 0) + REACTION + WALK);
    expect(back).toBe(0);
    expect(burns(sim, goblin)).toBe(false);
    expect(sim.characters[goblin]?.dead).toBe(false);
    // And it does not only stand before the fire when there is a way round.
    if (place === BEYOND) expect(positionOf(sim, goblin).x).toBeLessThan(-REACH);
  });

  it('keeps to what it does until it has had its reaction', () => {
    // One that walks through the place of the barrel, which burns in one run and not in the other.
    const paths = [false, true].map((alight) => {
      const { sim, goblin } = scene({ at: { x: 3, y: 0, z: 0 } });
      if (alight) ignite(sim, 0, -1);
      let entered: number | null = null;
      const way: (readonly [number, number, number])[] = [];
      for (let tick = 0; tick < 200; tick += 1) {
        tell(sim, 'searching', BEYOND);
        step(sim);
        const { x, z } = positionOf(sim, goblin);
        way.push([sim.tick, x, z]);
        if (alight && away(sim, goblin) <= REACH) entered ??= sim.tick;
      }
      return { way, entered };
    });
    const [dark, lit] = paths;
    if (!dark || !lit || lit.entered === null) expect.fail();
    const differs = lit.way.find(
      ([, x, z], at) => x !== dark.way[at]?.[1] || z !== dark.way[at][2],
    );

    expect(differs?.[0]).toBe(lit.entered + REACTION);
  });

  it('goes back once nothing that it could have felt still burns', () => {
    // A second barrel far off, which burns longer: nobody knows which of them it was.
    const long = barrel(12, -12, 0, { lasts: 2 * LASTS });
    const { sim, goblin } = scene({ things: [NEAR, long] });
    ignite(sim, 0, -1);
    let felt = 0;
    let back: number | null = null;
    for (let tick = 0; tick < 4 * BURNING; tick += 1) {
      tell(sim, 'gaveUp', POST);
      step(sim);
      const inside = away(sim, goblin) <= REACH;
      if (back === null && inside && burnableOf(sim, 0)?.stage === 'burning') felt = sim.tick;
      else if (felt > 0 && inside) back ??= sim.tick;
    }

    expect(back).toBeGreaterThan(felt + 2 * BURNING);
    expect(positionOf(sim, goblin).x).toBeCloseTo(POST.x, 0);
  });

  it('does as before where it is hemmed in', () => {
    const wall = (x: number, z: number, wide: number, deep: number): Box => ({
      centre: { x, y: 1, z },
      size: { x: wide, y: 2, z: deep },
    });
    const { sim, goblin } = scene({
      walls: [wall(1.55, 0, 1, 2), wall(0.55, 0.86, 3, 1), wall(0.55, -0.86, 3, 1)],
    });
    ignite(sim, 0, -1);
    const faced = new Set<number>();
    let ordered = 0;
    for (let tick = 0; tick < BURNING; tick += 1) {
      step(sim);
      ordered += ordersOf(sim).length;
      faced.add(sim.characters[goblin]?.facing.x ?? 0);
    }

    expect(positionOf(sim, goblin)).toEqual(POST);
    expect(ordered).toBe(0);
    expect(faced.size).toBe(1);
    expect(viewOf(sim, goblin).own.alight).toBe(true);
  });

  it('is not steered where a player commands it', () => {
    const { sim, goblin } = scene({ control: 'player' });
    const body = sim.characters[goblin] ?? expect.fail();
    ignite(sim, 0, -1);

    for (let tick = 0; tick < 120; tick += 1) step(sim);

    expect(body.position).toEqual(POST);
  });
});
