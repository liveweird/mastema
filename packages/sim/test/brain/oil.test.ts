// What a brain makes of a pool of oil (docs/design/ai.md#fear-of-fire): it heeds no dark one, and one
// that burns is a fire as any, known by its light where the flask left it. That it throws none is a
// refusal, asked in `combat/oil.test.ts`.
import type { Character } from '@mastema/contracts';
import { describe, expect, it } from 'vitest';

import { type Point, step } from '../../src';
import { spill } from '../../src/burnables';
import type { RunningSim } from '../../src/sim';
import { FakeWorld } from '../../src/testing/fake-world';
import { barrel, boxOf, FLOOR, kindle, SCORCHING } from '../combat/fire';
import { GOBLIN } from '../combat/fixtures';
import { pool } from '../combat/oil';
import { LIT, meeting, tell, viewOf } from './scenes';

const FEARS = { keeps: 3, near: 5, fear: 0.25 };
const SHY: Character = { ...GOBLIN, health: 500, fearsFire: FEARS };
const BOLD: Character = { ...GOBLIN, health: 500 };
/** How far from its flame the fire of oil reaches one of this body, in metres. */
const REACH = 0.75;
const HERE: Point = { x: 0, y: 0, z: 0 };

/** A goblin that thinks, and one pool of oil that is nowhere yet. */
function scene(stats: Character) {
  const made = meeting({
    rules: SCORCHING,
    world: new FakeWorld([FLOOR]),
    boxes: [FLOOR],
    lights: LIT,
    goblin: { stats, x: 8, facing: 180 },
    warrior: { x: -18, z: 15 },
    burnables: [pool({ lasts: 20 })],
  });
  return { sim: made.sim as RunningSim, goblin: made.goblin };
}

const apart = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.z - b.z);

describe('a pool of oil', () => {
  it('is no fire until it burns, and is then known where it lies', () => {
    const { sim, goblin } = scene(SHY);
    const known = () => viewOf(sim, goblin).kindling[0];
    step(sim);
    expect(known()).toMatchObject({ there: false });

    spill(sim, 0, { x: 2, y: 0, z: 1 });
    step(sim);
    expect(known()).toMatchObject({ there: false, x: 2, y: 1.1, z: 1, foot: 0 });

    kindle(sim);
    step(sim);
    expect(known()).toMatchObject({ there: true });
  });

  /**
   * One that has seen a barrel burn, and the pool 2 m from it: one of that pile, and too far for the
   * heat of it, or 2 m from where the pool is taken to be while it is nowhere.
   */
  function beside(stats: Character, pooled: 'nowhere yet' | 'dark' | 'burnt') {
    const things = [barrel(2, 0, 0, { lasts: 20 }), pool({ lasts: 0.1 })];
    const boxes = [FLOOR, boxOf(things[0] ?? barrel(0))];
    const made = meeting({
      rules: SCORCHING,
      world: new FakeWorld(boxes),
      boxes,
      lights: LIT,
      goblin: { stats, x: 8, facing: 180 },
      warrior: { x: -18, z: 15 },
      burnables: things,
    });
    const sim = made.sim as RunningSim;
    if (pooled !== 'nowhere yet') spill(sim, 1, HERE);
    if (pooled === 'burnt') kindle(sim, 1);
    kindle(sim);
    for (let tick = 0; tick < 60; tick += 1) step(sim);
    return { sim, fires: () => viewOf(sim, made.goblin).fires.list };
  }

  const KINDS = [
    { who: 'a goblin', stats: SHY },
    { who: 'an orc', stats: BOLD },
  ];

  it.each(KINDS.flatMap((kind) => ['nowhere yet', 'dark', 'burnt'].map((is) => ({ ...kind, is }))))(
    'that is $is is no fire to $who beside one that it has seen',
    ({ stats, is }) => {
      expect(beside(stats, is as 'nowhere yet' | 'dark' | 'burnt').fires()).toHaveLength(1);
    },
  );

  it.each(KINDS)('is one of that pile to $who from the tick on which it catches', ({ stats }) => {
    const { sim, fires } = beside(stats, 'dark');
    expect(fires()).toHaveLength(1);

    kindle(sim, 1);
    step(sim);

    expect(fires()).toHaveLength(2);
  });

  it.each([
    { name: 'one that fears fire stops 3 m from it', stats: SHY, keeps: FEARS.keeps },
    { name: 'one that does not comes to its flames', stats: BOLD, keeps: REACH },
  ])('that burns: $name', ({ stats, keeps }) => {
    const { sim, goblin } = scene(stats);
    spill(sim, 0, HERE);
    kindle(sim);
    let nearest = Infinity;
    for (let tick = 0; tick < 900; tick += 1) {
      step(sim);
      nearest = Math.min(nearest, apart(sim.characters[goblin]?.position ?? HERE, HERE));
    }

    expect(nearest).toBeGreaterThan(keeps);
    expect(nearest).toBeLessThanOrEqual(keeps + 0.5);
  });

  it.each([SHY, BOLD])('that is dark is walked over', (stats) => {
    const { sim, goblin } = scene(stats);
    spill(sim, 0, HERE);
    let nearest = Infinity;
    for (let tick = 0; tick < 600; tick += 1) {
      tell(sim, 'searching', { x: -6, y: 0, z: 0 });
      step(sim);
      nearest = Math.min(nearest, apart(sim.characters[goblin]?.position ?? HERE, HERE));
    }

    expect(nearest).toBeLessThan(0.5);
  });
});
