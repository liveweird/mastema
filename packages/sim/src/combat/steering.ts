// What fighting lets a character do with its feet and its facing, and where it throws it: a dodge or
// the leap of a skill. One who falls does neither. Movement asks this and does the moving: a fall
// straight down, and all the rest through its slide.
import { ofCharacter, type RunningCharacter } from '../characters';
import { hasNoticed } from '../senses';
import type { RunningSim, SimRules } from '../sim';
import { type Fighter, phaseOf, skillAt } from './actions';
import { dodgeMove } from './dodge';

export interface Steering {
  /** Whether it turns, and if so towards which point on the floor. */
  turns: boolean;
  x: number;
  z: number;
  /** The most it may walk, as a share of its walking speed; `null` leaves it its own pace. */
  walkShare: number | null;
  /** How it moves on this tick: on its feet, thrown by a dodge or a leap, or falling. */
  by: 'walk' | 'dodge' | 'leap' | 'fall';
  /** The move of a dodge or a leap on this tick, in metres. */
  readonly thrown: { x: number; z: number };
}

/** Writes into `out` what the skill of an attack or a feint lets its character do. */
function attacking(
  sim: RunningSim,
  character: RunningCharacter,
  fighter: Fighter,
  out: Steering,
): void {
  const skill = skillAt(character, fighter.skill);
  out.walkShare = skill.walkShare;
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
  if (fighter.action === 'attack' && skill.leap > 0 && phaseOf(fighter, sim.tick) === 'active') {
    // Committed, so the facing is where it will stay.
    const along = skill.leap / (fighter.recoversAt - fighter.activeAt);
    out.by = 'leap';
    out.thrown.x = character.facing.x * along;
    out.thrown.z = character.facing.z * along;
  }
}

export function steer(
  sim: RunningSim,
  rules: SimRules,
  character: RunningCharacter,
  out: Steering,
): void {
  const fighter = ofCharacter(sim.combat, character.id);
  const { intent } = character;
  out.turns = intent.aiming;
  out.x = intent.aim.x;
  out.z = intent.aim.z;
  out.walkShare = null;
  out.by = 'walk';
  switch (fighter.action) {
    case 'free':
      if (fighter.guard.up) out.walkShare = rules.combat.guard.walkShare;
      return;
    case 'stagger':
    case 'channel':
    case 'interact':
      // The feet of one who channels or picks something up stand still, whatever is held.
      out.turns = false;
      out.walkShare = 0;
      return;
    case 'fall':
      // In the air it neither turns nor walks.
      out.turns = false;
      out.walkShare = 0;
      out.by = 'fall';
      return;
    case 'dodge':
      // Committed to it: it neither turns nor walks until it is over.
      out.turns = false;
      out.walkShare = 0;
      if (dodgeMove(character, fighter, sim.tick, out.thrown)) out.by = 'dodge';
      return;
    case 'attack':
    case 'feint':
      attacking(sim, character, fighter, out);
  }
}
