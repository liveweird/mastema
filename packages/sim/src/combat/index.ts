// Attacks, guard, dodge, stagger, flames put out from afar, energy and who is left. `step` calls
// these in the order in which they are listed. docs/design/combat.md has the rules.
import { ofCharacter, type SimCharacter } from '../characters';
import type { RunningSim, Sim } from '../sim';
import { createFighter, type Fighter } from './actions';

export {
  type Action,
  actionOf,
  isFromAFall,
  type Attack,
  attackOf,
  type AttackPhase,
  type Fighter,
  type Refusal,
  refusalOf,
  stepActions,
} from './actions';
export { type Area, areaOf, type Striker } from './areas';
export { type Dodge, dodgeOf } from './dodge';
export { stepEnergy } from './energy';
export { type Guard, guardOf } from './guard';
export { drinkOf, handOf, pickingUp, wieldOf, type Work, workOf } from './hand';
export { countDead, resolveHits, stepOutcome } from './hits';
export { canQuench, canQuenchThing, stepQuenching } from './quench';
export { cooldownOf, type Vitals, vitalsOf } from './vitals';

export function createCombat(characters: readonly SimCharacter[]): Fighter[] {
  return characters.map(createFighter);
}

/** What combat keeps about a character, for the debug hook. A copy. */
export function describeCombat(sim: Sim, character: number): Readonly<Fighter> {
  const fighter = ofCharacter((sim as RunningSim).combat, character);
  return {
    ...fighter,
    area: fighter.area && { ...fighter.area },
    guard: { ...fighter.guard },
    dodge: { ...fighter.dodge },
    fall: { ...fighter.fall },
    held: { ...fighter.held },
    hand: { ...fighter.hand },
    supplies: { ...fighter.supplies },
    struck: [...fighter.struck],
    readyAt: [...fighter.readyAt],
  };
}
