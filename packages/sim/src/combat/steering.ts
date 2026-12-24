// What fighting lets a character do with its feet and its facing. Movement asks this for every
// living character and does the moving. Slice 5 adds the guard here, and the dodge and the leap as
// a move of their own, which movement must also make through its slide.
import { ofCharacter, type RunningCharacter } from '../characters';
import { hasNoticed } from '../senses';
import type { RunningSim } from '../sim';
import { skillAt } from './actions';

export interface Steering {
  /** Whether it turns, and if so towards which point on the floor. */
  turns: boolean;
  x: number;
  z: number;
  /** The most it may go, as a share of its walking speed; `null` leaves it its own pace. */
  walkShare: number | null;
}

export function steer(sim: RunningSim, character: RunningCharacter, out: Steering): void {
  const fighter = ofCharacter(sim.combat, character.id);
  const { intent } = character;
  out.turns = intent.aiming;
  out.x = intent.aim.x;
  out.z = intent.aim.z;
  out.walkShare = null;
  if (fighter.action === 'free') return;
  if (fighter.action === 'stagger') {
    out.turns = false;
    out.walkShare = 0;
    return;
  }
  out.walkShare = skillAt(character, fighter.skill).walkShare;
  if (fighter.committed) {
    out.turns = false;
  } else if (fighter.target >= 0) {
    // Once lost, its place is not given away: the attack goes on the way it was going.
    if (!hasNoticed(sim, character.id, fighter.target)) {
      out.turns = false;
      return;
    }
    const { position } = ofCharacter(sim.characters, fighter.target);
    out.turns = true;
    out.x = position.x;
    out.z = position.z;
  }
}
