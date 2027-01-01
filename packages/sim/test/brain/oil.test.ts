// What a brain makes of a pool of oil (docs/design/ai.md#fear-of-fire): it throws none, heeds no dark
// one, and one that burns is a fire as any, known by its light where the flask left it.
import type { Character } from '@mastema/contracts';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { createSim, type Point, step } from '../../src';
import { spill } from '../../src/burnables';
import type { RunningSim } from '../../src/sim';
import { FakeWorld } from '../../src/testing/fake-world';
import type { Box } from '../../src/world-query';
import { barrel, boxOf, FLOOR, kindle, SCORCHING } from '../combat/fire';
import { GOBLIN, placed, WARRIOR } from '../combat/fixtures';
import { flasks, OILED, pool } from '../combat/oil';
import { seeds } from '../fixtures';
import { GOBLINS, LIT, meeting, tell, viewOf } from './scenes';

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
  it('is no fire while it is nowhere, and is known where it lies once it has', () => {
    const { sim, goblin } = scene(SHY);
    const known = () => viewOf(sim, goblin).kindling[0];
    step(sim);
    expect(known()).toMatchObject({ there: false });

    spill(sim, 0, { x: 2, y: 0, z: 1 });
    step(sim);

    expect(known()).toMatchObject({ there: true, x: 2, y: 1.1, z: 1, foot: 0 });
  });

  it.each(['nowhere yet', 'burnt'])('that is %s is no fire beside one that it has seen', (what) => {
    // A barrel burns 1.5 m from where the pool is, or is taken to be while it is nowhere.
    const things = [barrel(1.5, 0, 0, { lasts: 20 }), pool({ lasts: 0.1 })];
    const boxes = [FLOOR, boxOf(things[0] ?? barrel(0))];
    const made = meeting({
      rules: SCORCHING,
      world: new FakeWorld(boxes),
      boxes,
      lights: LIT,
      goblin: { stats: SHY, x: 8, facing: 180 },
      warrior: { x: -18, z: 15 },
      burnables: things,
    });
    const sim = made.sim as RunningSim;
    if (what === 'burnt') {
      spill(sim, 1, HERE);
      kindle(sim, 1);
    }
    kindle(sim);

    for (let tick = 0; tick < 60; tick += 1) step(sim);

    expect(viewOf(sim, made.goblin).fires.list).toHaveLength(1);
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

describe('a brain that carries flasks', () => {
  /** A wall across x = 0 with a gap of 1.6 m, in which its foe stands. */
  const walls: readonly Box[] = [
    { centre: { x: 0, y: 2, z: -10.8 }, size: { x: 0.5, y: 4, z: 20 } },
    { centre: { x: 0, y: 2, z: 10.8 }, size: { x: 0.5, y: 4, z: 20 } },
  ];

  it('throws none, whatever the fight', async () => {
    await fc.assert(
      fc.property(seeds, (seed) => {
        const boxes = [FLOOR, ...walls];
        const sim = createSim({
          seed,
          world: new FakeWorld(boxes),
          boxes,
          lights: LIT,
          rules: OILED,
          characters: [
            { ...placed({ stats: { ...WARRIOR, health: 10_000 } }) },
            {
              ...placed({ stats: BOLD, x: 5, facing: 180, carries: flasks(2) }),
              control: 'brain',
              personality: GOBLINS,
            },
          ],
          burnables: [pool(), pool()],
        });
        for (let tick = 0; tick < 150; tick += 1) {
          step(sim);
          const told = sim.events.filter(({ kind }) => kind === 'threw' || kind === 'refused');
          if (told.length > 0) expect(told).toEqual([]);
        }
      }),
      { seed: 319, numRuns: 200 },
    );
  });
});
