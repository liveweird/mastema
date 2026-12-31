// The flame that warms a thing, as the picture reads it (`from` of `burnableOf`): it draws the thing
// charring from that side. No rule goes by it.
import { describe, expect, it } from 'vitest';

import { burnableOf, type Sim, step } from '../../src';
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

  it('is that of a light that burns, as a pyre does, and is still told once it has caught', () => {
    const fire = pyre(2.2);
    const sim = scene([{}, FAR], { torches: [], lights: [fire], burnables: [barrel(1)] });
    until(sim, () => state(sim, 0).warmth > 0);

    expect(state(sim, 0).from).toEqual(fire.position);

    until(sim, () => stageOf(sim, 0) === 'burning');
    expect(state(sim, 0).from).toEqual(fire.position);
  });
});
