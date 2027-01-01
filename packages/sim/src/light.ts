// The light model: how a flame wavers, what a cone lets through, and how much light reaches a point.
// docs/design/light.md says the same in words.
import type { LightSource } from '@mastema/contracts';

import { cosDegrees } from './angles';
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
  /** The id of the character that carries it, and moves it; `null` for a light that stays. */
  readonly carriedBy: number | null;
  /** Whether its carrier has put it away: it is then in no hand, and out. */
  readonly stowed: boolean;
  /**
   * The id of the one on whom it burns, and whom it goes with; `null` for any other light. It is in
   * nobody's hand: `carriedBy` says that.
   */
  readonly burnsOn: number | null;
  /** The id of the one that carries it or carried it last; `null` for a light with a place of its own. */
  readonly lastCarrier: number | null;
  /** `null` for a light that gives light on every side. */
  readonly cone: Cone | null;
}

/** Where a light with a cone points, and how wide: cosines of its two angles from the axis. */
export interface Cone {
  /** A unit vector from the light along the middle of the cone. */
  readonly axis: Point;
  readonly cosInner: number;
  readonly cosOuter: number;
}

/**
 * The cone of a light at `position` that points at `towards`, or `null` for a source that has none.
 * It throws for a cone with no direction, or whose inner angle is not under its outer.
 */
export function createCone(
  source: LightSource,
  position: Point,
  towards: Point | null,
): Cone | null {
  const { shape } = source;
  if (shape.kind !== 'cone') return null;
  const x = (towards?.x ?? position.x) - position.x;
  const y = (towards?.y ?? position.y) - position.y;
  const z = (towards?.z ?? position.z) - position.z;
  const length = Math.sqrt(x * x + y * y + z * z);
  if (!(length > 0)) throw new Error(`The cone of '${source.id}' has nowhere to point`);
  const cosInner = cosDegrees(shape.inner);
  const cosOuter = cosDegrees(shape.outer);
  if (!(cosInner > cosOuter)) {
    throw new Error(`The cone of '${source.id}' needs an inner angle under its outer`);
  }
  return { axis: { x: x / length, y: y / length, z: z / length }, cosInner, cosOuter };
}

/**
 * The share of its light that a cone gives towards `dx`, `dy`, `dz`, `distance` metres away: the
 * form of the engine's curve for a spot light, smoothstep from the outer angle to the inner.
 */
function coneShare(
  { axis, cosInner, cosOuter }: Cone,
  dx: number,
  dy: number,
  dz: number,
  distance: number,
): number {
  const along = axis.x * dx + axis.y * dy + axis.z * dz;
  // The light itself counts as within, so nothing below divides by a distance of 0.
  if (along >= cosInner * distance) return 1;
  if (along <= cosOuter * distance) return 0;
  const t = (along / distance - cosOuter) / (cosInner - cosOuter);
  return t * t * (3 - 2 * t);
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
 * sight adds `brightness × (1 − (d/reach)²)²`, where `d` is its distance from the point; a cone
 * only the share that points that way. Sight goes as `lightWorld` has it, through a door that burns. A
 * test may ask it of another world than the simulation's own.
 * It allocates nothing.
 */
export function lightLevelAt(sim: Sim, point: Point, world: IWorldQuery = sim.lightWorld): number {
  let level = 0;
  for (const { source, position, brightness, cone } of sim.lights) {
    const dx = point.x - position.x;
    const dy = point.y - position.y;
    const dz = point.z - position.z;
    const squared = dx * dx + dy * dy + dz * dz;
    const share = squared / (source.reach * source.reach);
    if (brightness > 0 && share < 1 && level < 1) {
      const near = 1 - share;
      let added = brightness * near * near;
      if (cone !== null) added *= coneShare(cone, dx, dy, dz, Math.sqrt(squared));
      // The ray is the costly part, so it comes last, and only for a light that would add something.
      if (added > 0 && world.lineOfSight(position, point)) level += added;
    }
  }
  return Math.min(level, 1);
}
