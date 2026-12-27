// What tests and harnesses take from the package beside its rules: `@mastema/sim/testing`.
import type { Spawn } from '@mastema/contracts';

import { ofCharacter } from '../characters';
import { damage } from '../combat/damage';
import type { RunningSim, Sim } from '../sim';

export { FakeWorld } from './fake-world';

/**
 * Takes health from a character as a blow of nobody does, through `damage()`, so that a harness can
 * begin one with less than all of it. One left with none is counted as dead by the next tick.
 */
export function hurt(sim: Sim, character: number, amount: number): void {
  damage(ofCharacter((sim as RunningSim).combat, character), amount, null);
}

/**
 * Hands a character to the brain of his personality in the middle of a run, or takes him back, so that
 * a harness can let a brain fight and do the rest itself. No rule of the game does this. His brain
 * keeps what it knew when it last had him, and what he wants stays until a command changes it.
 */
export function handOver(sim: Sim, character: number, control: Spawn['control']): void {
  const he: { control: Spawn['control'] } = ofCharacter((sim as RunningSim).characters, character);
  he.control = control;
}
