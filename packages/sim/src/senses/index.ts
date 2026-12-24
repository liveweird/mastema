// What each character notices of the others. Until slice 6 everyone notices everyone.
import { ofCharacter, type SimCharacter } from '../characters';
import type { RunningSim, Sim } from '../sim';

/** How aware an observer is of another. */
export type Stage = 'unaware' | 'suspicious' | 'alerted' | 'searching' | 'gaveUp';

/** What one observer keeps. */
export interface Senses {
  /** By the id of the other: whether it is noticed. */
  readonly noticed: boolean[];
}

export function createSenses(characters: readonly SimCharacter[]): Senses[] {
  return characters.map(() => ({ noticed: characters.map(() => false) }));
}

/** The senses, after the hits of the tick. */
export function stepSenses(sim: RunningSim): void {
  let observer = 0;
  for (const { noticed } of sim.senses) {
    for (let other = 0; other < noticed.length; other += 1) noticed[other] = other !== observer;
    observer += 1;
  }
}

/** Whether `observer` has noticed `other`. Both are ids. */
export function hasNoticed(sim: Sim, observer: number, other: number): boolean {
  return ofCharacter((sim as RunningSim).senses, observer).noticed[other] === true;
}

/** What the senses keep about a character, for the debug hook. */
export function describeSenses(sim: Sim, character: number): { noticed: number[] } {
  const { noticed } = ofCharacter((sim as RunningSim).senses, character);
  return { noticed: [...noticed.keys()].filter((other) => noticed[other]) };
}
