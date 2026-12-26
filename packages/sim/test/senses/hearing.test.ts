// What is heard: how far the loudest thing done this tick carries, times the listener's hearing.
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { createSim, soundDistance, step } from '../../src';
import { FakeWorld } from '../../src/testing/fake-world';
import { between, GOBLIN, open, RULES, RUNS, source, spawn, WARRIOR } from '../fixtures';
import { ARENA, block, commandsFor, orders, walk } from '../walks';
import { inside, known, put, sceneOf, sense, split } from './scenes';

const BODIES = [spawn(WARRIOR, -2, -2, 0), spawn(GOBLIN, 2, 2.5, 180, 'brain')];
const world = new FakeWorld(ARENA.boxes);
const arena = (characters = BODIES) =>
  createSim({ seed: 1, world, lights: [], rules: RULES, characters });

// Thousands of ticks each: quick alone, and several times slower beside the rest of `make check`.
describe('hearing', () => {
  it('measures the straight distance, through walls too', () => {
    const walls = new FakeWorld([block(1, 2, -5, 5)]);

    expect(soundDistance(walls, { x: 0, y: 0, z: 0 }, { x: 3, y: 4, z: 12 })).toBe(13);
  });

  // The listener is the goblin, whose hearing is 1.3.
  it.each<[string, number, number]>([
    ['sneaking', 2, 2.6],
    ['walking', 6, 7.8],
    ['running', 12, 15.6],
    ['fighting', 20, 26],
  ])('hears %s, a noise of %s m, as far as %s m', (_noise, noise, far) => {
    for (const [distance, heard] of [
      [far - 0.001, true],
      [far + 0.001, false],
    ] as const) {
      const sim = sceneOf();
      put(sim, 0, 3 - distance, 0);
      sense(sim, [noise]);

      expect(known(sim, 1, 0).heard).toBe(heard);
    }
  });

  it('hears nothing of one who makes no noise, however near', () => {
    const sim = sceneOf();
    sense(sim, [0]);

    expect(known(sim, 1, 0).heard).toBe(false);
  });

  it('does not depend on the way the listener faces', async () => {
    const heard = { yes: 0, no: 0 };
    await fc.assert(
      fc.property(
        between(0, 30),
        between(0, 360),
        between(0, 360),
        between(0, 360),
        between(0, 25),
        (far, way, first, second, noise) => {
          const listen = (facing: number) => {
            const sim = sceneOf();
            put(sim, 0, 0, 0);
            const radians = (way * Math.PI) / 180;
            put(sim, 1, far * Math.cos(radians), far * Math.sin(radians), facing);
            sense(sim, [noise]);
            return known(sim, 1, 0).heard;
          };

          expect(listen(first)).toBe(listen(second));
          heard[listen(first) ? 'yes' : 'no'] += 1;
        },
      ),
      RUNS,
    );
    expect(heard.yes).toBeGreaterThan(10);
    expect(heard.no).toBeGreaterThan(10);
  });

  it('hears nothing of a body that stands still, on its own or against a wall', async () => {
    const met = { still: 0, held: 0, moving: 0, heard: 0 };
    await fc.assert(
      fc.property(orders, (given) => {
        const sim = arena();
        const wanted = [false, false];
        walk(sim, given, ARENA.spots, ({ before, commands }) => {
          for (const command of commands) {
            if (command.kind !== 'move') continue;
            wanted[command.character] = command.x !== 0 || command.z !== 0;
          }
          for (const { id, position, noise } of sim.characters) {
            const from = before[id] ?? position;
            const moved = Math.hypot(position.x - from.x, position.z - from.z) > 1e-6;
            const heard = known(sim, 1 - id, id).heard;
            if (heard) met.heard += 1;
            if (moved) {
              met.moving += 1;
              continue;
            }
            met[wanted[id] ? 'held' : 'still'] += 1;
            expect(noise).toBe(0);
            expect(heard).toBe(false);
          }
        });
      }),
      RUNS,
    );
    console.log(`hearing over random walks, ticks per character: ${JSON.stringify(met)}`);
    expect(met.still).toBeGreaterThan(1000);
    expect(met.held).toBeGreaterThan(100);
    expect(met.moving).toBeGreaterThan(1000);
    expect(met.heard).toBeGreaterThan(1000);
  });

  it('hears the noise of the tick it was made, and only of that one', () => {
    const sim = arena([spawn(WARRIOR, -2, -2, 0), spawn(GOBLIN, -2, 2, 90, 'brain')]);
    const move = commandsFor(
      sim,
      { who: 0, goal: 'way', degrees: 0, spot: 0, pace: 'walk', stand: false, aim: null, ticks: 1 },
      ARENA.spots,
    );

    step(sim, move);
    expect(known(sim, 1, 0)).toMatchObject({ heard: true, seen: false, sense: 'hearing' });

    step(sim, [{ kind: 'move', character: 0, x: 0, z: 0, pace: 'walk' }]);
    expect(known(sim, 1, 0)).toMatchObject({ heard: false, seen: false, tick: 1 });
    expect(inside(sim).characters[0]?.noise).toBe(0);
  });

  it('is deaf when its hearing is 0', () => {
    const sim = sceneOf({
      world: open,
      characters: [spawn(WARRIOR, 0, 0, 0), spawn({ ...GOBLIN, hearing: 0 }, 1, 0, 0, 'brain')],
    });
    sense(sim, [20]);

    expect(known(sim, 1, 0).heard).toBe(false);
  });
});

// Both in the line of the doorway, so that the way is as long as they are apart.
describe('hearing through doorways', () => {
  it.each([
    ['open', true],
    ['shut', false],
  ] as const)('a goblin hears a walker through a doorway that is %s: %s', (door, heard) => {
    const sim = sceneOf(split(1.5, door));
    put(sim, 0, -3, 0);
    put(sim, 1, 3, 0);

    sense(sim, [RULES.senses.noise.walking]);

    expect(known(sim, 1, 0).heard).toBe(heard);
  });

  // A walk carries 7.8 m to the goblin, and the shut door adds 10 m.
  it('hears as far along the way as along the straight one', () => {
    for (const [far, heard] of [
      [25.999 - 10, true],
      [26.001 - 10, false],
    ] as const) {
      const sim = sceneOf(split(1.5, 'shut'));
      put(sim, 0, -3, 0);
      put(sim, 1, far - 3, 0);

      sense(sim, [RULES.senses.noise.fighting]);

      expect(known(sim, 1, 0).heard).toBe(heard);
    }
  });

  // It comes down 10 m from the goblin, and is heard for 8 m times its hearing of 1.3. The door of
  // the doorway at 15 m is between the two, and not between the thrower and the place.
  it.each([
    ['open', true],
    ['shut', false],
  ] as const)('a torch that lands behind a doorway that is %s is heard: %s', (door, heard) => {
    const blind = { ...GOBLIN, sight: { ...GOBLIN.sight, flame: 0 } };
    const sim = sceneOf({
      ...split(15, door),
      lights: [{ source: source(), position: { x: 0, y: 0, z: 0 }, carriedBy: 0 }],
      characters: [spawn(WARRIOR, 0, 0, 0), spawn(blind, 20, 0, 0, 'brain')],
    });
    step(sim, [{ kind: 'aim', character: 0, x: 20, z: 0 }]);
    step(sim, [{ kind: 'throw', character: 0 }]);
    const light = inside(sim).lights[0];
    if (!light) throw new Error('There is no light');

    while (light.landedAt < 0 && sim.tick < 120) step(sim);

    expect(light.position.x).toBeCloseTo(10, 0);
    expect(known(sim, 1, 0).heard).toBe(heard);
  });
});
