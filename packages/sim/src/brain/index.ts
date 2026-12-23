// What decides the commands of a character that no player controls. Slices 4 and 7 fill this
// folder: until then no brain gives a command.
import { ofCharacter, type SimCharacter } from '../characters';
import type { Command } from '../commands';
import { createRng, type Rng, SEED_RANGE } from '../rng';
import type { RunningSim, Sim } from '../sim';

/** What one character's brain keeps. */
export interface Brain {
  /** Its own generator: what one brain draws never changes what another does. */
  readonly rng: Rng;
}

/** A brain for each character, whoever controls it, seeded in the order of the characters. */
export function createBrains(characters: readonly SimCharacter[], seed: number): Brain[] {
  const seeds = createRng(seed);
  return characters.map(() => ({ rng: createRng(seeds.next() * SEED_RANGE) }));
}

/** Adds to `orders` the commands of the brains for this tick. */
export const stepBrains: (sim: RunningSim, orders: Command[]) => void = () => {};

/** What a brain keeps about its character, for the debug hook. */
export function describeBrain(sim: Sim, character: number): { random: number } {
  return { random: ofCharacter((sim as RunningSim).brains, character).rng.state() };
}
