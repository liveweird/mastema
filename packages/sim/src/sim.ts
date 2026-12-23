import type { LightSource } from '@mastema/contracts';

import {
  advanceFlicker,
  createFlicker,
  type Flicker,
  flickeredBrightness,
  type SimLight,
} from './light';
import { createRng } from './rng';
import type { Point } from './world-query';

/** A light to put into a new simulation. */
export interface LightPlacement {
  readonly source: LightSource;
  /** Where the flame is. */
  readonly position: Point;
  /** Left out, the light is lit. */
  readonly lit?: boolean;
}

/** A running simulation. Only `step` changes it. */
export interface Sim {
  /** Whole ticks since the start, 60 a second. */
  readonly tick: number;
  /** In the order they were given. */
  readonly lights: readonly SimLight[];
}

interface RunningLight extends SimLight {
  brightness: number;
  readonly flicker: Flicker;
}

interface RunningSim extends Sim {
  tick: number;
  readonly lights: readonly RunningLight[];
}

/** The same seed and lights give the same run, tick for tick. */
export function createSim(options: {
  readonly seed: number;
  readonly lights: readonly LightPlacement[];
}): Sim {
  // Each light draws from a generator of its own, so one more at the end leaves the others as they were.
  const seeds = createRng(options.seed);
  const sim: RunningSim = {
    tick: 0,
    lights: options.lights.map(({ source, position: { x, y, z }, lit = true }) => {
      const flicker = createFlicker(seeds.next() * 2 ** 32);
      const brightness = lit ? flickeredBrightness(source, flicker) : 0;
      return { source, position: { x, y, z }, lit, brightness, flicker };
    }),
  };
  return sim;
}

/** Advances the simulation by one tick. It runs 60 times a second, so it changes lights in place. */
export function step(sim: Sim): void {
  // Every Sim comes from createSim.
  const running = sim as RunningSim;
  running.tick += 1;
  for (const light of running.lights) {
    advanceFlicker(light.flicker, light.source.flicker.perSecond);
    light.brightness = light.lit ? flickeredBrightness(light.source, light.flicker) : 0;
  }
}
