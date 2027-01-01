// Where the embers over a flame and the dust in a shaft are on a tick: a closed formula of a seed and
// the time, so that the same tick always gives the same picture. No engine here.
import type { Point } from '@mastema/sim';

import { beamShare } from './beam';
import { chance } from './chance';

/** One speck as it looks now. */
export interface SpeckShown {
  x: number;
  y: number;
  z: number;
  /** The radius, in metres. */
  size: number;
  /** From 0, when it is not there, to 1. */
  strength: number;
  /** How much of its life is over, from 0 to 1. */
  age: number;
}

/** The space over a fire that its embers keep to: an upright cylinder about its light. */
export interface EmberSpace {
  readonly radius: number;
  /** Its foot and its top, in metres from the light. */
  readonly from: number;
  readonly to: number;
}

/** The space that the dust of a shaft keeps to: the cone of its light, down to the floor. */
export interface DustSpace {
  readonly from: Point;
  /** A unit vector from the light along the middle of the cone. */
  readonly axis: Point;
  readonly length: number;
  /** How much wider the cone gets with each metre: the tangent of its outer angle. */
  readonly slope: number;
}

const TURN = 2 * Math.PI;

/** Which life of a speck it is, and how much of that is over. */
const life = { count: 0, age: 0 };
function lifeAt(seconds: number, length: number, start: number): typeof life {
  const lived = seconds / length + start;
  life.count = Math.floor(lived);
  life.age = lived - life.count;
  return life;
}

/** The share of the embers' lives that are lived: a fire spits now and then. */
const LIVED = 0.5;

/** Writes into `out` an ember, in metres from its light. */
export function emberAt(
  space: EmberSpace,
  seed: number,
  index: number,
  seconds: number,
  out: SpeckShown,
): SpeckShown {
  const own = seed * 1000 + index;
  const { count, age } = lifeAt(seconds, 1.1 + 1.3 * chance(own, 0, 0), chance(own, 1, 0));
  // It leaves the flame near the middle, and the warm air whirls it outwards.
  const out01 = 0.3 * chance(own, count, 2) + 0.7 * age * chance(own, count, 3);
  const angle = TURN * (chance(own, count, 4) + age * (chance(own, count, 5) - 0.5) * 1.6);
  out.x = space.radius * out01 * Math.cos(angle);
  out.z = space.radius * out01 * Math.sin(angle);
  // It slows down as it cools.
  const climb = (0.45 + 0.55 * chance(own, count, 6)) * age * (2 - age);
  out.y = space.from + (space.to - space.from) * climb;
  out.size = 0.012 + 0.012 * chance(own, count, 7);
  const glimmer = 0.75 + 0.25 * Math.sin(seconds * 19 + own);
  out.strength =
    chance(own, count, 8) < LIVED
      ? Math.min(1, age * 10) * (1 - age) * (1 - age * 0.5) * glimmer
      : 0;
  out.age = age;
  return out;
}

/** Writes into `out` a mote of dust, in metres of the room. */
export function dustAt(
  { from, axis, length, slope }: DustSpace,
  seed: number,
  index: number,
  seconds: number,
  out: SpeckShown,
): SpeckShown {
  const own = seed * 1000 + index;
  const { count, age } = lifeAt(seconds, 24 + 20 * chance(own, 0, 0), chance(own, 1, 0));
  // The beam is wider below, so there is more dust there.
  const start = Math.sqrt(chance(own, count, 2)) * length;
  const along = Math.min(
    length,
    start + 0.05 * length * (age - 0.5) * (chance(own, count, 3) + 0.5),
  );
  const away =
    Math.max(0, along) *
    slope *
    Math.sqrt(chance(own, count, 4)) *
    (0.9 + 0.1 * Math.sin(age * TURN));
  const angle = TURN * (chance(own, count, 5) + age * (chance(own, count, 6) - 0.5) * 0.7);
  const across = away * Math.cos(angle);
  const deep = away * Math.sin(angle);
  // Two directions square to the axis and to each other. A shaft never points level along x.
  const flat = Math.hypot(axis.y, axis.z);
  const ux = flat;
  const uy = flat > 0 ? (-axis.x * axis.y) / flat : 0;
  const uz = flat > 0 ? (-axis.x * axis.z) / flat : 1;
  const vy = flat > 0 ? axis.z / flat : 1;
  const vz = flat > 0 ? -axis.y / flat : 0;
  const reach = Math.max(0, along);
  out.x = from.x + axis.x * reach + ux * across;
  out.y = from.y + axis.y * reach + uy * across + vy * deep;
  out.z = from.z + axis.z * reach + uz * across + vz * deep;
  out.size = 0.009 + 0.011 * chance(own, count, 7) * chance(own, count, 7);
  const glint = 0.55 + 0.45 * Math.sin(seconds * (0.5 + chance(own, count, 8)) + own);
  // Soft at the rim of the beam, where the light is weaker.
  const rim = 1 - (away / Math.max(1e-6, reach * slope)) ** 4;
  out.strength =
    out.y > 0 ? Math.min(1, 6 * age, 6 * (1 - age)) * glint * rim * beamShare(reach) : 0;
  out.age = age;
  return out;
}

/** How high an ember of a burst is thrown, and how far it has fallen by its end, in metres. */
const THROWN = 1.2;
const FALLS = 1.4;

/**
 * Writes into `out` an ember of a burst, in metres from the flame that it burst from, when `share` of
 * the burst's time has passed: it flies out, no farther than `reach` on the floor, rises, falls and
 * goes dark.
 */
export function burstAt(
  reach: number,
  seed: number,
  index: number,
  share: number,
  out: SpeckShown,
): SpeckShown {
  const own = seed * 1000 + index;
  const t = Math.min(1, Math.max(0, share));
  // Fast at first, and slower as it cools.
  const way = t * (2 - t);
  const angle = TURN * chance(own, 0, 9);
  const far = reach * (0.4 + 0.6 * chance(own, 0, 10)) * way;
  out.x = far * Math.cos(angle);
  out.z = far * Math.sin(angle);
  out.y = THROWN * chance(own, 0, 11) * way - FALLS * t * t;
  out.size = 0.025 + 0.025 * chance(own, 0, 12);
  out.strength = 1 - t * t;
  out.age = t;
  return out;
}
