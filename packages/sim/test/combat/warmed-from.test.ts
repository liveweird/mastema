// The flame that warms a thing, as the picture reads it (`from` of `burnableOf`): it draws the thing
// charring from that side. No rule goes by it.
import { describe, expect, it } from 'vitest';

import { burnableOf, type Point, type Sim, step } from '../../src';
import { putOut } from '../../src/burnables';
import type { RunningSim } from '../../src/sim';
import { barrel, FAR, FLAME, interact, type Options, pyre, scene, stageOf } from './fire';
import { run } from './fixtures';

const state = (sim: Sim, thing: number) => burnableOf(sim, thing) ?? expect.fail();

/** A Warrior with a lit torch before the first barrel, and a second 1.4 m beyond it. */
const two = (options: Options = {}, warms = 10): Sim =>
  scene([{}, FAR], { burnables: [barrel(1), barrel(1, 1.4, 0, { warms })], ...options });

const until = (sim: Sim, done: () => boolean): void => {
  while (!done()) {
    expect(sim.tick).toBeLessThan(2000);
    step(sim);
  }
};

describe('the flame that warms a thing', () => {
  it('is none for one that nothing has warmed, nor for one set alight by hand', () => {
    const sim = two({}, 1);

    expect(state(sim, 0).from).toBeNull();
    expect(state(sim, 1).from).toBeNull();

    run(sim, 1, interact(0));
    until(sim, () => stageOf(sim, 0) === 'burning');
    expect(state(sim, 0).from).toBeNull();
  });

  it('is that of the thing that burns beside it, and stays so while it cools', () => {
    const sim = two();
    run(sim, 1, interact(0));
    until(sim, () => state(sim, 1).warmth > 0);

    expect(state(sim, 1).from).toEqual({ x: 1, y: FLAME, z: 0 });

    until(sim, () => stageOf(sim, 0) === 'burnt');
    step(sim);

    expect(state(sim, 1).warmth).toBeGreaterThan(0);
    expect(state(sim, 1).from).toEqual({ x: 1, y: FLAME, z: 0 });

    until(sim, () => state(sim, 1).warmth === 0);
    expect(state(sim, 1).from).toBeNull();
  });

  it('stays that of a thing that was put out, while it cools', () => {
    const sim = two();
    run(sim, 1, interact(0));
    until(sim, () => state(sim, 1).warmth > 0.1);

    putOut(sim as RunningSim, 0);
    step(sim);

    expect(state(sim, 1).warmth).toBeGreaterThan(0);
    expect(state(sim, 1).from).toEqual({ x: 1, y: FLAME, z: 0 });
    until(sim, () => state(sim, 1).warmth === 0);
    expect(state(sim, 1).from).toBeNull();
  });

  it('is that of a light that burns, as a pyre does, and is still told once it has caught', () => {
    const fire = pyre(2.2);
    const sim = scene([{}, FAR], { torches: [], lights: [fire], burnables: [barrel(1)] });
    until(sim, () => state(sim, 0).warmth > 0);

    expect(state(sim, 0).from).toEqual(fire.position);

    until(sim, () => stageOf(sim, 0) === 'burning');
    expect(state(sim, 0).from).toEqual(fire.position);
  });
});

/** Runs to the tick `tick`. */
const to = (sim: Sim, tick: number): void => {
  while (sim.tick < tick) step(sim);
};

/** Every place from which the patch of a thing is told to come, from now on until the tick `end`. */
const sidesOf = (sim: Sim, thing: number, end: number): Point[] => {
  const sides = new Map<string, Point>();
  while (sim.tick < end) {
    step(sim);
    const { from } = state(sim, thing);
    if (from) sides.set(`${String(from.x)} ${String(from.z)}`, { ...from });
  }
  return [...sides.values()];
};

/** The flame of a thing that stands on the floor here. */
const flameAt = (x: number, z: number): Point => ({ x, y: FLAME, z });

/**
 * A barrel before each of two Warriors, 2.4 m apart, and between them one that takes long to catch:
 * it is nearer to the second. The first is lit on the first tick, the second by `lightSecond`.
 */
const between = (first: number, second: number, warms = 10): Sim =>
  scene([{}, { z: 2.4 }], {
    torches: ['lit', 'lit'],
    burnables: [
      barrel(1, 0, 0, { lasts: first }),
      barrel(1, 1.4, 0, { warms }),
      barrel(1, 2.4, 0, { lasts: second }),
    ],
  });
const [FIRST, MIDDLE, SECOND] = [0, 1, 2];

/** Lights the first, and at the tick `at` the second. It ends once the second burns. */
const lightBoth = (sim: Sim, at: number): void => {
  run(sim, 1, interact(0));
  to(sim, at);
  run(sim, 1, interact(1));
  until(sim, () => stageOf(sim, SECOND) === 'burning');
};

describe('the side of a thing that chars', () => {
  it('stays for two that catch beside one another, warmed by the same fire', () => {
    const sim = scene([{}, FAR], { burnables: [barrel(1), barrel(2, 0.7), barrel(1, 1.3)] });
    run(sim, 1, interact(0));
    until(sim, () => state(sim, 1).warmth > 0);
    const end = sim.tick + 200;

    const sides = [1, 2].map(() => new Set<string>());
    while (sim.tick < end) {
      for (const [at, thing] of [1, 2].entries()) {
        const { from } = state(sim, thing);
        if (from) sides[at]?.add(`${String(from.x)} ${String(from.z)}`);
      }
      step(sim);
    }

    expect(sides.map((each) => [...each])).toEqual([['1 0'], ['1 0']]);
    expect([1, 2].map((thing) => stageOf(sim, thing))).toEqual(['burnt', 'burnt']);
  });

  it('is not taken over by a fire that starts while it warms, nor once it burns', () => {
    const sim = between(20, 20);
    lightBoth(sim, 100);
    expect(stageOf(sim, MIDDLE)).toBe('whole');

    expect(sidesOf(sim, MIDDLE, sim.tick + 1)).toEqual([flameAt(1, 0)]);
    until(sim, () => stageOf(sim, MIDDLE) === 'burning');

    expect(sidesOf(sim, MIDDLE, sim.tick + 60)).toEqual([flameAt(1, 0)]);
  });

  it('stays at the oldest fire when that goes out and a later one still burns', () => {
    const sim = between(3, 20);
    lightBoth(sim, 100);
    until(sim, () => stageOf(sim, FIRST) === 'burnt');
    expect(stageOf(sim, MIDDLE)).toBe('whole');

    expect(sidesOf(sim, MIDDLE, sim.tick + 30)).toEqual([flameAt(1, 0)]);
  });

  it('stays there while it cools, once both are out', () => {
    const sim = between(3, 4);
    lightBoth(sim, 100);
    until(sim, () => stageOf(sim, SECOND) === 'burnt');
    step(sim);
    expect(state(sim, MIDDLE).warmth).toBeGreaterThan(0);

    expect(state(sim, MIDDLE).from).toEqual(flameAt(1, 0));
  });

  it('forgets a fire that had gone out before the one that warms it caught', () => {
    const sim = between(1, 20);
    run(sim, 1, interact(0));
    until(sim, () => stageOf(sim, FIRST) === 'burnt');
    until(sim, () => state(sim, MIDDLE).warmth === 0);

    lightBoth(sim, sim.tick);
    step(sim);

    expect(state(sim, MIDDLE).from).toEqual(flameAt(1, 2.4));
  });

  it('is that of a light that burns, before any thing, however long that has burnt', () => {
    const fire = pyre(1, 2.6);
    const sim = two({ lights: [fire] });
    run(sim, 1, interact(0));
    until(sim, () => stageOf(sim, 0) === 'burning');

    expect(sidesOf(sim, 1, sim.tick + 30)).toEqual([fire.position]);
  });

  it('stays at a light that is out while the thing cools', () => {
    const fire = pyre(2.2);
    const sim = scene([{}, FAR], { torches: [], lights: [fire], burnables: [barrel(1)] });
    to(sim, 30);
    // No hand can put a pyre out: the run is written here.
    const light = (sim as RunningSim).lights[0] ?? expect.fail();
    light.lit = false;
    step(sim);

    expect(state(sim, 0).warmth).toBeGreaterThan(0);
    expect(state(sim, 0).from).toEqual(fire.position);
  });
});
