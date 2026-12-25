// What the picture reads of a fighter on every frame. It writes into what it is handed, so that
// reading allocates nothing. `describeCombat` copies everything, for the debug hook.
import { ofCharacter } from '../characters';
import type { RunningSim, Sim } from '../sim';

export interface Vitals {
  health: number;
  energy: number;
  /** Ticks since its attack, channel, feint or stagger began; 0 when it is free. */
  elapsed: number;
  /** For how many ticks more that lasts; 0 when it is free. */
  left: number;
}

/** The vitals of a character after the last tick, written into `out`. */
export function vitalsOf(
  sim: Sim,
  character: number,
  out: Vitals = { health: 0, energy: 0, elapsed: 0, left: 0 },
): Vitals {
  const fighter = ofCharacter((sim as RunningSim).combat, character);
  const busy = fighter.action !== 'free';
  out.health = fighter.health;
  out.energy = fighter.energy;
  out.elapsed = busy ? sim.tick - fighter.since : 0;
  out.left = busy ? fighter.until - sim.tick : 0;
  return out;
}

/** For how many ticks a skill would still be refused for its cooldown; 0 once it is ready. */
export function cooldownOf(sim: Sim, character: number, skill: string): number {
  const running = sim as RunningSim;
  const { skills } = ofCharacter(running.characters, character);
  const { readyAt } = ofCharacter(running.combat, character);
  for (let place = 0; place < skills.length; place += 1) {
    // A skill asked for now would be taken on the next tick.
    if (skills[place]?.id === skill) return Math.max(0, (readyAt[place] ?? 0) - (sim.tick + 1));
  }
  return 0;
}
