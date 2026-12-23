// The light model: how a flame wavers, and how much light reaches a point.
// docs/design/light.md says the same in words.
import type { LightSource } from '@mastema/contracts';

import { createRng, type Rng } from './rng';
import type { Sim } from './sim';
import { TICKS_PER_SECOND } from './time';
import type { IWorldQuery, Point } from './world-query';

/** A light in a running simulation. Only `step` changes it. */
export interface SimLight {
  readonly source: LightSource;
  readonly position: Point;
  readonly lit: boolean;
  /** The light level at the source now, after flicker; 0 while the light is out. */
  readonly brightness: number;
}

/** No swing is smaller than this share of the flicker amount, so every cycle can be seen. */
const SMALLEST_SWING = 0.5;

/** Where one light's flicker has got to. Its wave runs between -1 and 1. */
export interface Flicker {
  readonly rng: Rng;
  /** The wave at the start of this half cycle and at its end: one above 0, one below. */
  from: number;
  to: number;
  /** How far through the half cycle, from 0 to 1. */
  progress: number;
}

function swing(rng: Rng): number {
  return SMALLEST_SWING + (1 - SMALLEST_SWING) * rng.next();
}

/** A flicker that starts at a random point of its cycle, so that lights do not move in step. */
export function createFlicker(seed: number): Flicker {
  const rng = createRng(seed);
  const progress = rng.next();
  const direction = rng.next() < 0.5 ? 1 : -1;
  return { rng, progress, from: -direction * swing(rng), to: direction * swing(rng) };
}

/** Moves the flicker on by one tick. A cycle is one swing up and one swing down. */
export function advanceFlicker(flicker: Flicker, perSecond: number): void {
  // A tick holds one half cycle at most: nothing faster can be shown at 60 ticks a second.
  flicker.progress += Math.min(1, (2 * perSecond) / TICKS_PER_SECOND);
  if (flicker.progress >= 1) {
    flicker.progress -= 1;
    flicker.from = flicker.to;
    flicker.to = flicker.from > 0 ? -swing(flicker.rng) : swing(flicker.rng);
  }
}

export function flickeredBrightness(source: LightSource, flicker: Flicker): number {
  const { amount, perSecond } = source.flicker;
  if (perSecond === 0) return source.brightness;

  // Smoothstep, not a cosine: plain arithmetic gives the same bits in every JavaScript engine.
  const p = flicker.progress;
  const eased = p * p * (3 - 2 * p);
  const wave = flicker.from + (flicker.to - flicker.from) * eased;
  return source.brightness * (1 + amount * wave);
}

/**
 * The light level at a point, from 0 (dark) to 1 (fully lit). Each light in reach and in line of
 * sight adds `brightness × (1 − (d/reach)²)²`, where `d` is its distance from the point. A test may
 * ask it of another world than the simulation's own.
 */
export function lightLevelAt(sim: Sim, point: Point, world: IWorldQuery = sim.world): number {
  let level = 0;
  for (const { source, position, brightness } of sim.lights) {
    const dx = point.x - position.x;
    const dy = point.y - position.y;
    const dz = point.z - position.z;
    const share = (dx * dx + dy * dy + dz * dz) / (source.reach * source.reach);
    // The ray is the costly part, so it comes last.
    if (brightness > 0 && share < 1 && world.lineOfSight(position, point)) {
      const near = 1 - share;
      level += brightness * near * near;
    }
  }
  return Math.min(level, 1);
}
