// The one way health is taken, through which a blow and harm over time both go, and the one way it is
// given back.
import type { Fighter } from './actions';

/** What shares that add up to the whole can leave over, by rounding: that is nothing. */
const NOTHING = 1e-9;

/**
 * Takes health, never below 0, and gives how much was taken. `by` is the id of who deals it, or `null`
 * for nobody, kept for the one that takes the last: whoever has none left is counted as dead at the end of the hits
 * and the effects, not here.
 */
export function damage(fighter: Fighter, amount: number, by: number | null): number {
  const taken = Math.min(fighter.health, amount);
  if (taken <= 0) return 0;
  const left = fighter.health - taken;
  fighter.health = left < NOTHING ? 0 : left;
  if (fighter.health === 0) fighter.felledBy = by;
  return taken;
}

/** Gives health back, never above `most`, and gives how much was given. */
export function heal(fighter: Fighter, amount: number, most: number): number {
  const before = fighter.health;
  if (before >= most) return 0;
  fighter.health = Math.min(most, before + amount);
  return fighter.health - before;
}
