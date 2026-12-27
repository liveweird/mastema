// What tests and harnesses take from the package beside its rules: `@mastema/sim/testing`.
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
