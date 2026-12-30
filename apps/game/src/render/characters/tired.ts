// When an enemy looks tired, and how its breath goes (docs/design/look.md, "Tired enemies"). It is
// the picture alone: no rule and no brain knows of it. No engine here, so that tests run it in Node.

/** Below the first share of the most energy it is tired, and stays so until back at the second. */
export const TIRED = { below: 0.4, until: 0.6 } as const;
/** It comes over a body, and leaves it, over so many ticks. */
export const TIRED_EASE = 18;
/** How much of it shows behind a raised guard, which has to be read. */
export const GUARDED = 0.35;
/** One breath, in ticks. */
export const BREATH = 42;

/** How a body is, as far as this goes: it shows while it is free, less behind its guard. */
export type Poise = 'free' | 'guard' | 'busy';

/** What is kept of one from tick to tick, for it goes by what was before. */
export interface Tiring {
  tired: boolean;
  /** Whether it stood behind its guard on the last tick. */
  guarding: boolean;
  /** For how many ticks a blow that met that guard is still to be seen in it. */
  recoil: number;
  /** How much of it shows after the last tick and after the one before it, from 0 to 1. */
  now: number;
  before: number;
}

export const createTiring = (): Tiring => ({
  tired: false,
  guarding: false,
  recoil: 0,
  now: 0,
  before: 0,
});

/** Rested, for a new fight. */
export function rest(tiring: Tiring): void {
  tiring.tired = false;
  tiring.guarding = false;
  tiring.recoil = 0;
  tiring.now = 0;
  tiring.before = 0;
}

/**
 * Takes what is true of one after a tick: its energy, the most that it can have, how it is, and for
 * how many ticks from this one a blow that met its guard on it is to be seen, or 0 for none.
 */
export function tire(
  tiring: Tiring,
  energy: number,
  most: number,
  poise: Poise,
  met: number,
): void {
  if (energy < TIRED.below * most) tiring.tired = true;
  else if (energy >= TIRED.until * most) tiring.tired = false;
  const guards = poise === 'guard';
  if (!guards) tiring.recoil = 0;
  else if (met > 0) tiring.recoil = met;
  else if (tiring.recoil > 0) tiring.recoil -= 1;
  // What a player has to read is drawn as ever from its first tick, so it goes at a stroke. A guard
  // is as ever as it is raised, and for as long as a blow still shows in it.
  const gone = poise === 'busy' || (guards && (tiring.recoil > 0 || !tiring.guarding));
  tiring.guarding = guards;
  if (gone) {
    tiring.now = 0;
    tiring.before = 0;
    return;
  }
  const full = guards ? GUARDED : 1;
  const towards = tiring.tired ? full : 0;
  const step = 1 / TIRED_EASE;
  tiring.before = tiring.now;
  // Within a rounding error of the end it is there.
  const off = towards - tiring.now;
  tiring.now = Math.abs(off) <= step + 1e-9 ? towards : tiring.now + Math.sign(off) * step;
}

/**
 * How full its lungs are `part` of the way through the last tick, from -1 for empty to 1. It goes by
 * the tick alone, so that the same tick is the same picture.
 */
export const breathOf = (tick: number, part: number): number =>
  Math.sin(((tick - 1 + part) / BREATH) * 2 * Math.PI);
