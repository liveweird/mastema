// What energy is spent, and how it returns.
import { ofCharacter } from '../characters';
import type { RunningSim } from '../sim';
import { secondsToTicks, TICKS_PER_SECOND } from '../time';
import type { Fighter } from './actions';

/** Takes energy, never below 0. What costs nothing does not count as spending. */
export function spend(fighter: Fighter, amount: number, tick: number): void {
  if (amount <= 0) return;
  fighter.energy = Math.max(0, fighter.energy - amount);
  fighter.spentAt = tick;
}

/** Energy returns to the living once they have spent nothing for a while. */
export function stepEnergy(sim: RunningSim): void {
  const { rules, tick } = sim;
  if (!rules) return;
  const { perSecond, delay } = rules.combat.energy;
  const wait = secondsToTicks(delay);
  for (const character of sim.characters) {
    if (character.dead) continue;
    const fighter = ofCharacter(sim.combat, character.id);
    if (tick - fighter.spentAt > wait) {
      fighter.energy = Math.min(
        character.stats.energy,
        fighter.energy + perSecond / TICKS_PER_SECOND,
      );
    }
  }
}
