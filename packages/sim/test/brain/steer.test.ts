// Finding the way without a path: round what stands alone, and along walls.
import { expect, it } from 'vitest';

import { cosDegrees, sinDegrees } from '../../src/angles';
import { createMind } from '../../src/brain/mind';
import { clearance, steer } from '../../src/brain/steer';
import { createView } from '../../src/brain/view';
import { createCharacter } from '../../src/characters';
import { createPaths } from '../../src/paths';
import { createAwareness } from '../../src/senses';
import { FakeWorld } from '../../src/testing/fake-world';
import type { Box } from '../../src/world-query';
import { GOBLIN, placed, RULES } from '../combat/fixtures';
import { between, RUNS } from '../fixtures';
import { fc, GOBLINS } from './scenes';

const box = (x: number, z: number, width: number, depth: number): Box => ({
  centre: { x, y: 1.5, z },
  size: { x: width, y: 3, z: depth },
});

/** A view of one who stands at x, z in this world, with nobody about. */
function standing(world: FakeWorld, x = 0, z = 0) {
  const character = createCharacter(placed({ stats: GOBLIN, x, z }), 0);
  return {
    character,
    view: createView(character, [], GOBLINS, RULES, world, createAwareness),
    mind: createMind(),
  };
}

it('goes straight where nothing is in the way', () => {
  const { view, mind } = standing(new FakeWorld([]));
  const way = { x: 0, z: 0 };

  expect(steer(view, mind, 0.6, 0.8, 5, way)).toBe(true);
  expect(way).toEqual({ x: 0.6, z: 0.8 });
  expect(mind.veer).toBe(0);
});

it('does not mind a wall beyond where it goes', () => {
  const { view, mind } = standing(new FakeWorld([box(1.5, 0, 1, 10)]));
  const way = { x: 0, z: 0 };

  expect(steer(view, mind, 1, 0, 0.5, way)).toBe(true);
  expect(steer(view, mind, 1, 0, 5, way)).toBe(false);
});

it('turns to the side where the wall lets it by, by as little as it can', async () => {
  await fc.assert(
    fc.property(fc.integer({ min: -60, max: 60 }), (angle) => {
      fc.pre(Math.abs(angle) > 1);
      const { view, mind } = standing(new FakeWorld([box(1, 0, 1, 40)]));
      const way = { x: 0, z: 0 };
      const x = cosDegrees(angle);
      const z = sinDegrees(angle);

      expect(steer(view, mind, x, z, 3, way)).toBe(false);

      // Still on the side it was going to, and free.
      expect(Math.sign(way.z)).toBe(Math.sign(z));
      expect(clearance(view, way.x, way.z, 1.2)).toBe(1);
      expect(Math.hypot(way.x, way.z)).toBeCloseTo(1, 12);
    }),
    RUNS,
  );
});

it('keeps to the side that it began to go round', () => {
  const { view, mind, character } = standing(new FakeWorld([box(1, 0, 1, 2)]));
  const way = { x: 0, z: 0 };
  steer(view, mind, 1, 0.01, 3, way);
  const { veer } = mind;
  expect(veer).toBe(1);

  // A little to the other side of the middle: the surface would now send it back.
  character.position.z = 0.1;
  steer(view, mind, 1, -0.05, 3, way);

  expect(mind.veer).toBe(veer);
});

it('turns to the other side in a corner, and back out of a dead end', () => {
  const corner = standing(new FakeWorld([box(1, 0, 1, 40), box(0, 1, 40, 1)]));
  const way = { x: 0, z: 0 };
  steer(corner.view, corner.mind, cosDegrees(20), sinDegrees(20), 3, way);
  expect(way.z).toBeLessThan(0);

  const end = standing(new FakeWorld([box(1, 0, 1, 40), box(0, 1, 40, 1), box(0, -1, 40, 1)]));
  steer(end.view, end.mind, 1, 0, 3, way);
  expect(way.x).toBeLessThan(0);
});

it('leans on the wall when there is no way at all', () => {
  const walls = [box(1, 0, 1, 40), box(-1, 0, 1, 40), box(0, 1, 40, 1), box(0, -1, 40, 1)];
  const { view, mind } = standing(new FakeWorld(walls));
  const way = { x: 0, z: 0 };

  expect(steer(view, mind, 1, 0, 3, way)).toBe(false);
  expect(way).toEqual({ x: 1, z: 0 });
});

it('looks as far ahead as it has room, and no further', async () => {
  await fc.assert(
    fc.property(between(0, 0.9), (gap) => {
      const { view } = standing(new FakeWorld([box(0.31 + gap + 0.5, 0, 1, 10)]));

      expect(clearance(view, 1, 0, 1)).toBeCloseTo(gap, 6);
    }),
    RUNS,
  );
});

it('goes round a fire that no wall stands about, and walks out of one', () => {
  const FIRE = { x: 3, y: 1, z: 0, radius: 0.9, edge: 0.45 };
  const walk = (x: number, z: number) => {
    const { character, view, mind } = standing(new FakeWorld([]), x, z);
    view.paths = createPaths(new FakeWorld([]), [], [GOBLIN], [FIRE]);
    let least = Infinity;
    const way = { x: 0, z: 0 };
    for (let tick = 0; tick < 400; tick += 1) {
      const dx = 6 - character.position.x;
      const dz = -character.position.z;
      const far = Math.sqrt(dx * dx + dz * dz);
      if (far < 0.05) return { arrived: true, least };
      steer(view, mind, dx / far, dz / far, far, way);
      character.position.x += way.x * 0.03;
      character.position.z += way.z * 0.03;
      const fromX = character.position.x - FIRE.x;
      const fromZ = character.position.z - FIRE.z;
      least = Math.min(least, Math.sqrt(fromX * fromX + fromZ * fromZ));
    }
    return { arrived: false, least };
  };

  for (const z of [-0.8, -0.1, 0, 0.3, 0.8]) {
    const { arrived, least } = walk(0, z);
    expect(arrived).toBe(true);
    expect(least).toBeGreaterThan(FIRE.radius);
  }
  // From within it: out on the far side, for that is where it wants to go.
  expect(walk(3.2, 0).arrived).toBe(true);
});
