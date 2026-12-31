// What energy is spent, and how it returns.
import { ofCharacter } from '../characters';
import type { RunningSim } from '../sim';
import { secondsToTicks, TICKS_PER_SECOND } from '../time';
import type { Fighter } from './actions';
import { locked } from './guard';

/** Takes energy, never below 0. What costs nothing does not count as spending. */
export function spend(fighter: Fighter, amount: number, tick: number): void {
  if (amount <= 0) return;
  fighter.energy = Math.max(0, fighter.energy - amount);
  fighter.spentAt = tick;
}

/**
 * Energy is counted in whole steps, a hundred to what 1 a second gives in a tick. So a second of 20
 * gives 20, and not a hair less, which would refuse a skill that costs 20.
 */
const STEPS = 100 * TICKS_PER_SECOND;

/** The nearest whole number of steps, so that two amounts that are equal compare as equal. */
export function inSteps(energy: number): number {
  return Math.round(energy * STEPS) / STEPS;
}

/**
 * Energy returns to the living once they have spent nothing for a while. To one with its guard up none
 * returns: once that has been up for its least time, it costs some on every tick. That is no spending,
 * so what is left begins to return as soon as the guard is down. A guard outlasts the energy, and the
 * next blow breaks it.
 */
export function stepEnergy(sim: RunningSim): void {
  const { rules, tick } = sim;
  if (!rules) return;
  const { perSecond, delay } = rules.combat.energy;
  const { drain } = rules.combat.guard;
  const wait = secondsToTicks(delay);
  for (const character of sim.characters) {
    if (character.dead) continue;
    const fighter = ofCharacter(sim.combat, character.id);
    if (fighter.guard.up) {
      if (locked(fighter.guard, tick, rules)) continue;
      // Never more than it was: a most that is no whole number of steps would be rounded up.
      const left = inSteps(fighter.energy - drain / TICKS_PER_SECOND);
      fighter.energy = Math.max(0, Math.min(fighter.energy, left));
    } else if (tick - fighter.spentAt > wait) {
      fighter.energy = Math.min(
        character.stats.energy,
        inSteps(fighter.energy + perSecond / TICKS_PER_SECOND),
      );
    }
  }
}
