// A channelled skill: after its windup it goes on working, at its interval, until its time is over or
// something breaks it off. docs/design/combat.md says the same in words.
import type { Skill } from '@mastema/contracts';

import { cosDegrees } from '../angles';
import { type Intent, placeOf, type RunningCharacter } from '../characters';
import { isTreatable, takeOff } from '../effects';
import type { RunningSim, SimRules } from '../sim';
import { secondsToTicks } from '../time';
import type { Fighter } from './actions';
import { spend } from './energy';

/**
 * What a character wanted already when it began a skill, and has wanted ever since. Only what is new
 * breaks a channel off. Plain data, for the hash walks it.
 */
export interface Held {
  /** The way it wanted to go, a unit vector, or 0, 0. */
  x: number;
  z: number;
  guard: boolean;
}

export const createHeld = (): Held => ({ x: 0, z: 0, guard: false });

/**
 * A wish to move that turns by more than this from the one that is held is a new one. So letting go
 * of one of two keys is none.
 */
const ANOTHER_WAY = cosDegrees(45) - 1e-9;

/** Keeps what it wants as it begins a skill. */
export function hold(held: Held, { move, guard }: Intent): void {
  held.x = move.x;
  held.z = move.z;
  held.guard = guard;
}

/** Whether it wants to walk or to guard anew. What it has let go of counts as new the next time. */
export function wantsAnew(held: Held, { move, guard }: Intent): boolean {
  if (move.x === 0 && move.z === 0) {
    held.x = 0;
    held.z = 0;
  }
  held.guard &&= guard;
  const walks = (move.x !== 0 || move.z !== 0) && move.x * held.x + move.z * held.z < ANOTHER_WAY;
  return walks || (guard && !held.guard);
}

/** Whether a channel works on this tick: at every interval after the windup, its very end included. */
export function works({ action, activeAt }: Fighter, { channel }: Skill, tick: number): boolean {
  if (action !== 'channel' || !channel || tick <= activeAt) return false;
  return (tick - activeAt) % secondsToTicks(channel.every) === 0;
}

/** Leaves the channel for the recovery of the skill, from this tick on. */
function breakOff(
  sim: RunningSim,
  character: RunningCharacter,
  fighter: Fighter,
  skill: Skill,
): void {
  fighter.action = 'attack';
  fighter.recoversAt = sim.tick;
  fighter.until = sim.tick + secondsToTicks(skill.recovery);
  sim.events.push({
    kind: 'interrupted',
    character: character.id,
    by: null,
    skill: skill.id,
    at: placeOf(character),
  });
}

/**
 * One tick of a channelled skill, for a character that is in one. `dodges`: whether it asks for a
 * dodge that it could make. One that cannot pay for the next time breaks off too.
 */
export function stepChannel(
  sim: RunningSim,
  character: RunningCharacter,
  rules: SimRules,
  fighter: Fighter,
  skill: Skill,
  dodges: boolean,
): void {
  const { tick } = sim;
  if (!skill.channel) return;
  const anew = wantsAnew(fighter.held, character.intent);
  if (fighter.action === 'attack' && tick === fighter.activeAt) fighter.action = 'channel';
  if (fighter.action !== 'channel') return;
  const due = works(fighter, skill, tick);
  if (tick >= fighter.recoversAt && !due) {
    fighter.action = 'attack';
    return;
  }
  if (anew || dodges || (due && fighter.energy < skill.channel.energy)) {
    breakOff(sim, character, fighter, skill);
    return;
  }
  if (!due) return;
  spend(fighter, skill.channel.energy, tick);
  // What it was to treat may have passed by itself meanwhile: then the bandage is kept.
  if (!skill.treats || !isTreatable(sim, rules, character.id)) return;
  fighter.supplies.bandages -= 1;
  takeOff(sim, rules, character, 'bandage');
}
