// Where a flask of oil would come down, asked before it is thrown (`foreseeFlask`): each time the pool
// of the real throw lies at that very place.
import type { RoomDoorway } from '@mastema/contracts';
import { describe, expect, it } from 'vitest';

import { flaskOf, foreseeFlask, hashSim, type Sim, step } from '../../src';
import type { Box, Point } from '../../src/world-query';
import { block, pit, stair } from '../walks';
import { barrel, boxOf, FAR, FLOOR } from './fire';
import { aim, GOBLIN, type Placed, run } from './fixtures';
import { FLASK, flasks, FLIES, oiled, toss, tossAt } from './oil';

/** The tick on which a flask breaks that was asked for on the first. */
const LANDS = 1 + FLIES;

/** A Warrior who faces +x and carries flasks. */
const thrower = (rest: Placed = {}): Placed => ({ carries: flasks(2), ...rest });

const doorway = (x: number, door: RoomDoorway['door'] = 'shut'): RoomDoorway => ({
  centre: { x, y: 1.5, z: 0 },
  size: { x: 0.2, y: 3, z: 2 },
  between: [0, 1],
  door,
});

const wall: Box = { centre: { x: 3, y: 1.5, z: 0 }, size: { x: 0.2, y: 3, z: 8 } };

const asked = (sim: Sim, at: { x: number; z: number } | null): Point =>
  foreseeFlask(sim, 0, FLASK.id, at, { x: 0, y: 0, z: 0 });

/** Throws at `at`, or with `null` without an aim, and gives where the `place`th pool then lies. */
function thrown(sim: Sim, at: { x: number; z: number } | null, place = 0): Point {
  run(sim, LANDS, ...(at ? tossAt(at.x, at.z) : [toss()]));
  const flask = flaskOf(sim, place);
  if (!flask || flask.flying) throw new Error('No flask has broken');
  return flask.position;
}

interface Case {
  readonly name: string;
  readonly made: () => Sim;
  readonly at: { readonly x: number; readonly z: number } | null;
  /** Where the pool comes to lie, to two places. */
  readonly lies: { readonly x?: number; readonly y: number; readonly z?: number };
}

const CASES: readonly Case[] = [
  {
    name: 'on the open floor',
    made: () => oiled([thrower(), FAR]),
    at: { x: 5, z: 2 },
    lies: { x: 5, y: 0, z: 2 },
  },
  {
    name: 'behind him, before he has turned',
    made: () => oiled([thrower(), FAR]),
    at: { x: -3, z: -4 },
    lies: { x: -3, y: 0, z: -4 },
  },
  {
    name: 'over somebody who stands in the way',
    made: () => oiled([thrower(), { stats: GOBLIN, x: 3, z: 0, facing: 180 }]),
    at: { x: 6, z: 0 },
    lies: { x: 6, y: 0, z: 0 },
  },
  {
    name: 'short of a wall',
    made: () => oiled([thrower(), FAR], { boxes: [FLOOR, wall] }),
    at: { x: 8, z: 0 },
    lies: { x: 2.85, y: 0 },
  },
  {
    name: 'short of a shut door',
    made: () => oiled([thrower(), FAR], { doorways: [doorway(4)] }),
    at: { x: 8, z: 0 },
    lies: { x: 3.85, y: 0 },
  },
  {
    name: 'through an open door',
    made: () => oiled([thrower(), FAR], { doorways: [doorway(4, 'open')] }),
    at: { x: 8, z: 0 },
    lies: { x: 8, y: 0 },
  },
  {
    name: 'short of a web',
    made: () => oiled([thrower(), FAR], { doorways: [doorway(5, 'web')] }),
    at: { x: 8, z: 0 },
    lies: { x: 4.85, y: 0 },
  },
  {
    name: 'short of a barrel',
    made: () => oiled([thrower(), FAR], { boxes: [FLOOR, boxOf(barrel(4))] }),
    at: { x: 8, z: 0 },
    lies: { x: 3.6, y: 0 },
  },
  {
    name: 'before a ledge that it does not clear',
    made: () => oiled([thrower(), FAR], { boxes: [FLOOR, block(3, 10, -10, 10, 1)] }),
    at: { x: 6, z: 0 },
    lies: { x: 2.95, y: 0 },
  },
  {
    name: 'on a tread of a stair',
    made: () => oiled([thrower({ x: -3 }), FAR], { boxes: stair(4, 0.25, 1) }),
    at: { x: 3, z: 0 },
    lies: { y: 0.5 },
  },
  {
    name: 'down off a ledge',
    made: () => oiled([thrower({ y: 2 }), FAR], { boxes: [FLOOR, block(-5, 2, -10, 10, 2)] }),
    at: { x: 6, z: 0 },
    lies: { x: 6, y: 0 },
  },
  {
    name: 'at the bottom of a pit',
    made: () => oiled([thrower({ x: -2 }), FAR], { boxes: pit(4) }),
    at: { x: 2, z: 0 },
    lies: { x: 2, y: -2 },
  },
  {
    name: 'straight ahead without an aim',
    made: () => oiled([thrower(), FAR]),
    at: null,
    // From the hand, which is a little to a side of him.
    lies: { y: 0, z: -0.25 },
  },
];

describe('where a flask would come down', () => {
  it.each(CASES)('is where the thrown one lies, $name', ({ made, at, lies }) => {
    const sim = made();

    const said = asked(sim, at);
    const found = thrown(sim, at);

    expect(found).toEqual(said);
    for (const axis of ['x', 'y', 'z'] as const) {
      const want = lies[axis];
      if (want !== undefined) expect(said[axis], axis).toBeCloseTo(want, 2);
    }
  });

  it('is no farther than the throw reaches, from the hand', () => {
    const sim = oiled([thrower(), FAR]);

    const said = asked(sim, { x: 18, z: 0 });

    // The hand is a little ahead of him and to a side of him.
    expect(said.x).toBeGreaterThan(10);
    expect(said.x).toBeLessThan(10.6);
    expect(thrown(sim, { x: 18, z: 0 })).toEqual(said);
  });

  it('is so in the middle of a run too, once he has turned to where he aims', () => {
    const sim = oiled([thrower(), FAR], { boxes: [FLOOR, wall] });
    run(sim, 90, aim(0, -2, 6));
    const first = asked(sim, { x: -2, z: 6 });
    const found = thrown(sim, { x: -2, z: 6 });
    expect(found).toEqual(first);

    const second = asked(sim, { x: 7, z: 1 });
    expect(thrown(sim, { x: 7, z: 1 }, 1)).toEqual(second);
  });

  it('writes nothing of the run', () => {
    const sim = oiled([thrower(), FAR], { boxes: [FLOOR, wall] });
    step(sim, [aim(0, 2, 2)]);
    const before = hashSim(sim);
    const events = sim.events.length;
    const out = { x: 0, y: 0, z: 0 };

    expect(foreseeFlask(sim, 0, FLASK.id, { x: 8, z: 0 }, out)).toBe(out);

    expect(hashSim(sim)).toBe(before);
    expect(sim.events).toHaveLength(events);
    expect(flaskOf(sim, 0)).toBeNull();
  });
});
