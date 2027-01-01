// A brain where a barrel has fallen apart: its ways go round the place for good, and it walks over it
// where it walks straight at what it sees. docs/design/ai.md says the same in words.
import { describe, expect, it } from 'vitest';

import { type PathQuery, type Point, type Sim, step, type Waypoint } from '../../src';
import { ignite } from '../../src/burnables';
import type { RunningSim } from '../../src/sim';
import { FakeWorld } from '../../src/testing/fake-world';
import type { Box } from '../../src/world-query';
import { barrel, boxOf, SCORCHING } from '../combat/fire';
import { block, slab } from '../walks';
import { LIT, meeting, only, personalityOf, tell } from './scenes';

const FLOOR = slab(-12, 12, -12, 12, 0);
/** A wall along x = 0 with a gap of 0.9 m in its middle, which the barrel fills. */
const GAP: readonly Box[] = [block(-0.15, 0.15, -6, -0.45), block(-0.15, 0.15, 0.45, 6)];
const IN_THE_GAP = barrel(0);

const pathsOf = (sim: Sim): PathQuery =>
  (sim as RunningSim).paths ?? expect.fail('the run has no paths');

/** A goblin that only walks up to its foe, 3 m on one side of the gap, and the Warrior as far on the other. */
function split(inner: readonly Box[] = GAP) {
  const boxes = [FLOOR, ...inner];
  return meeting({
    world: new FakeWorld(boxes),
    boxes,
    lights: LIT,
    rules: SCORCHING,
    personality: personalityOf({ weights: only('approach'), lapses: 0, randomness: 0 }),
    warrior: { x: 3 },
    goblin: { x: -3 },
    burnables: [{ ...IN_THE_GAP, solid: [boxOf(IN_THE_GAP)] }],
  });
}

function burnOut(sim: Sim): void {
  ignite(sim as RunningSim, 0, -1);
  Object.assign((sim as RunningSim).burnables?.fuel ?? [], { [0]: 1 });
  step(sim);
}

/** How far to the side of the straight line the goblin goes on its way to the Warrior, in metres. */
function strays(sim: Sim, goblin: number, ticks: number): number {
  let most = 0;
  for (let tick = 0; tick < ticks; tick += 1) {
    step(sim);
    const { x, z } = sim.characters[goblin]?.position ?? { x: 0, z: 0 };
    most = Math.max(most, Math.abs(z));
    // It comes no nearer than 2.9 m, the distance that it keeps: just past the gap.
    if (x > 0) break;
  }
  return most;
}

const FROM: Point = { x: -3, y: 0, z: 0 };
const TO: Point = { x: 3, y: 0, z: 0 };
const BODY = { radius: 0.3, height: 1.4 };

describe('a brain and the remains of a barrel', () => {
  it('walks straight through where it stood to a foe that it sees', () => {
    const { sim, goblin } = split();
    burnOut(sim);

    const most = strays(sim, goblin, 600);

    expect(sim.characters[goblin]?.position.x).toBeGreaterThan(0);
    expect(most).toBeLessThan(0.5);
  });

  it('goes round while it stands', () => {
    const { sim, goblin } = split();
    tell(sim, 'searching', { x: 3, y: 0, z: 0 }, goblin, 0);

    expect(strays(sim, goblin, 900)).toBeGreaterThan(5);
  });

  it('keeps its ways round it, and only says that it may walk straight', () => {
    const { sim } = split();
    const paths = pathsOf(sim);
    const radius = sim.characters[1]?.stats.radius ?? 0;
    const route = (): number => {
      const out: Waypoint[] = [];
      const count = paths.route(radius, FROM, TO, out);
      return Math.max(...out.slice(0, count).map(({ z }) => Math.abs(z)));
    };
    const before = route();
    expect(paths.straight(BODY, FROM, TO)).toBe(false);

    burnOut(sim);

    expect(paths.straight(BODY, FROM, TO)).toBe(true);
    expect(before).toBeGreaterThan(5);
    expect(route()).toBe(before);
  });

  it('comes from where it stood to a place that needs a way', () => {
    const inner = [...GAP, block(0.15, 6, 1.5, 1.8)];
    const { sim, goblin, warrior } = split(inner);
    burnOut(sim);
    const him = (sim as RunningSim).characters[goblin] ?? expect.fail();
    Object.assign(him.position, { x: 0, y: 0, z: 0 });
    // The Warrior stands behind the short wall, where it does not see him.
    Object.assign((sim as RunningSim).characters[warrior]?.position ?? {}, { x: 3, z: 4 });
    const place = { x: 3, y: 0, z: 4 };
    let nearest = Infinity;

    for (let tick = 0; tick < 900; tick += 1) {
      tell(sim, 'searching', place, goblin, warrior);
      step(sim);
      const { x, z } = him.position;
      nearest = Math.min(nearest, Math.hypot(x - place.x, z - place.z));
    }

    expect(nearest).toBeLessThan(1.5);
  });
});
