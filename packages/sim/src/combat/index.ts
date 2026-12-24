// Attacks, guards, dodges, energy and who is left. Slice 4 fills this folder: until then nothing
// happens here. `step` calls these in the order in which they are listed.
import { ofCharacter, type SimCharacter } from '../characters';
import type { RunningSim, Sim } from '../sim';

/** What one character's fighting has got to. It has no fields until slice 4. */
export type Fighter = Record<string, never>;

/** A part of `step`. */
type Phase = (sim: RunningSim) => void;

export function createCombat(characters: readonly SimCharacter[]): Fighter[] {
  return characters.map(() => ({}));
}

/** Actions and timers, after the commands and before movement. */
export const stepActions: Phase = () => {};
/** Collects every hit of the tick, then resolves them together, after movement. */
export const resolveHits: Phase = () => {};
/** Energy, after the senses. */
export const stepEnergy: Phase = () => {};
/** Who is left, at the end of the tick. */
export const stepOutcome: Phase = () => {};

/** What combat keeps about a character, for the debug hook. */
export function describeCombat(sim: Sim, character: number): Readonly<Fighter> {
  return { ...ofCharacter((sim as RunningSim).combat, character) };
}
