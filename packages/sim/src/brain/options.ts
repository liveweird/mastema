// What a brain that fights could do now, and what speaks for each: a number from 0 to 1 and the
// reason for it. The personality's weight multiplies the number. docs/design/ai.md has the table.
import { cosDegrees } from '../angles';
import {
  bearingOf,
  dangerOf,
  foesMove,
  guardCovers,
  type Mind,
  MOST_FOILED,
  type Option,
  OPTIONS,
  threatOf,
} from './mind';
import { clearance } from './steer';
import type { Move, View } from './view';

/** How long it takes for a brain that has not attacked to want nothing more, in ticks. */
const EAGER_AFTER = 150;
/** How long an enemy must hide behind its guard until striking at it seems right, in ticks. */
const GUARD_WEARS_AFTER = 180;
/** What is left of the appeal of an attack that would leave it without the energy for a dodge. */
const SPENT = 0.7;
/** After three failures it no longer risks a skill whose recovery is this long, in ticks. */
const WEARY_OF = 40;
/** Over how many metres beyond its range an attack loses all appeal. */
const STEP_IN = 1.5;
/** The share of its energy at which it has rested enough. */
const RESTED = 0.75;
/** Beyond the distance it keeps, over how many metres backing away loses its use. */
const FAR_ENOUGH = 1.5;
/** An enemy that is turned further away than this has its back to it, in degrees. */
const BACK_TURNED = 110;

const clamp = (value: number): number => Math.min(1, Math.max(0, value));

/** Its quickest skill that does not interrupt, its hardest one other than that, and one that interrupts. */
export function moveFor({ own }: View, option: Option): Move | null {
  let quickest: Move | null = null;
  let interrupting: Move | null = null;
  for (const move of own.moves) {
    if (move.interrupts) interrupting ??= move;
    else if (!quickest || move.windup < quickest.windup) quickest = move;
  }
  if (option === 'interrupt') return interrupting;
  if (option === 'attack' || option === 'feint') return quickest ?? interrupting;
  if (option !== 'heavyAttack') return null;
  let hardest: Move | null = null;
  for (const move of own.moves) {
    if (move === quickest || move.interrupts) continue;
    if (!hardest || move.damage > hardest.damage) hardest = move;
  }
  return hardest;
}

/** From how far away it starts a skill, so that the blow lands though the enemy gives a little. */
export function rangeOf({ foe }: View, move: Move): number {
  return move.reach + (foe?.radius ?? 0) + 0.8 * move.leap + 0.6 * move.creep * move.windup - 0.15;
}

/** How soon after it is free the enemy can be committed to its next attack, in ticks. */
function nextBlowOf({ foe }: View): number {
  let soonest = Infinity;
  for (const { commit } of foe?.moves ?? []) soonest = Math.min(soonest, commit);
  return soonest === Infinity ? 0 : soonest;
}

/** The tick on which a skill would first hit, if it went for it now. */
function landsAt(view: View, move: Move): number {
  const stepIn = Math.max(0, view.distance - rangeOf(view, move)) / view.own.run;
  return view.tick + stepIn + move.windup;
}

// What a consideration found: written by the functions below, read by `scoreOptions`.
let value = 0;
let why = '';

function say(newValue: number, newWhy: string): void {
  value = clamp(newValue);
  why = newWhy;
}

/** The moment, against an enemy whose attack is running. Returns false when it says nothing. */
function momentAgainst(view: View, mind: Mind, move: Move, theirs: Move): boolean {
  const { tick } = view;
  const lands = landsAt(view, move);
  const strikes = mind.since + theirs.windup;
  const ends = strikes + theirs.active;
  if (lands < mind.since + theirs.commit) say(0.9, 'its blow comes before theirs is committed');
  else if (move.interrupts && lands < strikes) say(0.95, 'it can stop their blow');
  else if (tick < ends && threatOf(view, mind)) say(0, 'a blow is coming');
  else if (tick < ends && rangeOf(view, move) < dangerOf(view, theirs, view.seenAt)) {
    say(0.05, 'it would step into a blow');
  } else if (lands < ends + theirs.recovery + nextBlowOf(view)) say(1, 'the enemy recovers');
  else return false;
  return true;
}

/** How long the enemy has kept its guard up, from 0 to 1: little at first, then fast. */
function guardWorn({ seenAt }: View, { since }: Mind): number {
  const share = clamp((seenAt - since) / GUARD_WEARS_AFTER);
  return share * share;
}

/** How good a moment it is for a skill, whatever the distance. */
function moment(view: View, mind: Mind, move: Move): void {
  const { tick, known } = view;
  const eager = clamp((tick - mind.attackedAt) / EAGER_AFTER);
  const bearing = bearingOf(view);
  const theirs = foesMove(view, mind);
  if (theirs && momentAgainst(view, mind, move, theirs)) return;
  const drawn = mind.guardedAt > mind.feintedAt && mind.feintedAt > 0;
  if (drawn && landsAt(view, move) < mind.guardedAt + view.lore.rearm) {
    // It can still be blocked, but no longer parried.
    say(0.75, 'its feint has drawn out the guard');
  } else if (mind.doing === 'stagger' && landsAt(view, move) < mind.staggerEnds) {
    say(1, 'the enemy staggers');
  } else if (known.action === 'guard') {
    if (guardCovers(view)) say(0.05 + 0.6 * guardWorn(view, mind), 'the enemy holds its guard');
    else say(0.95, 'its guard faces another way');
  } else if (bearing < cosDegrees(BACK_TURNED)) {
    say(0.95, 'the enemy looks away');
  } else if (known.action === 'dodge' && known.phase === 'active') {
    say(0.1, 'the enemy is dodging');
  } else {
    // A long recovery is a risk against one who is free, and more so to one who has just failed.
    const failed = 0.25 + (0.75 * mind.foiled) / MOST_FOILED;
    const wary = failed * clamp(move.recovery / WEARY_OF);
    say((0.2 + 0.4 * eager) * (1 - wary), 'nothing better to wait for');
  }
}

/** Whether it can start a skill at all. If not, it says why. */
function can({ own, known, tick }: View, move: Move | null, energy: number): move is Move {
  if (!move) say(0, 'it has no such skill');
  else if (!known.seen) say(0, 'it does not see the enemy');
  else if (own.energy < energy) say(0, 'it lacks the energy');
  else if (tick < (own.readyAt[move.place] ?? 0)) say(0, 'the skill is not ready');
  else return true;
  return false;
}

function attack(view: View, mind: Mind, move: Move | null): void {
  if (!can(view, move, move?.energy ?? 0)) return;
  moment(view, mind, move);
  let share = clamp(1 - (view.distance - rangeOf(view, move)) / STEP_IN);
  // It likes to keep enough for a dodge.
  if (view.own.energy - move.energy < view.own.dodgeEnergy) share *= SPENT;
  if (mind.resting && value < 0.9) share *= 0.2;
  say(value * share, share < 0.3 ? 'too far or too tired' : why);
}

function feint(view: View, mind: Mind, move: Move | null): void {
  const { own, lore, distance, known, tick } = view;
  if (!can(view, move, Math.max(move?.energy ?? 0, lore.feintEnergy))) return;
  if (threatOf(view, mind)) say(0, 'a blow is coming');
  else if (mind.resting) say(0, 'it is resting');
  else if (own.energy - lore.feintEnergy < move.energy)
    say(0, 'nothing would be left to follow it');
  else if (known.action !== 'none' && known.action !== 'guard') say(0, 'the enemy is busy');
  else {
    const near = clamp(1 - (distance - rangeOf(view, move)) / STEP_IN);
    const eager = clamp((tick - mind.attackedAt) / EAGER_AFTER);
    const foiled = mind.foiled > 0 || known.action === 'guard';
    say(
      near * (0.15 + 0.25 * eager + 0.15 * mind.foiled),
      foiled ? 'its attacks do not get through' : 'to see what the enemy does',
    );
  }
}

function approach(view: View, mind: Mind): void {
  const { distance, known, personality } = view;
  const beyond = distance - personality.keepDistance;
  if (!known.seen) say(0.9, 'it has lost sight of the enemy');
  else if (beyond <= 0.3) say(0, 'it is near enough');
  else if (mind.resting) say(0.1, 'it is resting');
  else say(0.35 + 0.35 * beyond, 'the enemy is too far away');
}

function circle({ distance, known, personality }: View): void {
  const off = Math.abs(distance - personality.keepDistance);
  if (known.seen) say(0.45 - 0.2 * off, 'it keeps its distance');
  else say(0.05, 'it does not see the enemy');
}

/** Whether it can walk out of reach of a blow before it lands. */
function canWalkOut(view: View, mind: Mind, theirs: Move): boolean {
  const strikes = mind.since + theirs.windup;
  return dangerOf(view, theirs, strikes) - view.distance < view.own.walk * (strikes - view.tick);
}

function retreat(view: View, mind: Mind, threat: Move | null): void {
  const { own, known, distance, personality, towards } = view;
  const { keepDistance, courage } = personality;
  const useful = clamp(1 - (distance - keepDistance) / FAR_ENOUGH);
  const fear = own.health < courage ? 1 - own.health / courage : 0;
  if (threat && canWalkOut(view, mind, threat)) say(0.8, 'it can walk out of their reach');
  else if (mind.resting) say(0.65 * useful, 'it wins back its energy');
  else {
    // Nobody is too near at a place that it only remembers.
    const near = known.seen && keepDistance > 0 ? (keepDistance - distance) / keepDistance : 0;
    const afraid = 0.6 * fear * useful;
    if (afraid > near) say(afraid, 'it fears for its life');
    else if (!known.seen) say(0, 'it does not see the enemy');
    else say(near, near > 0 ? 'the enemy is too near' : 'it is far enough away');
  }
  // With a wall behind it there is nowhere to go.
  if (value > 0 && clearance(view, -towards.x, -towards.z, 0.6) < 1) say(value * 0.4, 'cornered');
}

/** It answers a blow this many ticks before it lands: late, for a feint may still give it away. */
export const LATE = 2;

/** Whether its guard would hold against a blow. To raise it out of a windup is a feint, and costs. */
export function canPay({ own, lore }: View, theirs: Move): boolean {
  const left = own.action === 'attack' ? own.energy - lore.feintEnergy : own.energy;
  return left > theirs.guardCost * own.guardFactor;
}

/** Whether a guard raised at the last moment would parry a blow. */
export function canParry({ own }: View, mind: Mind, theirs: Move): boolean {
  return own.action === 'free' && own.armedAt <= mind.since + theirs.windup - LATE;
}

/** Whether a dodge or a guard could still begin. */
const canAnswer = ({ own }: View): boolean =>
  own.action === 'free' || (own.action === 'attack' && !own.committed);

function block(view: View, mind: Mind, threat: Move | null): void {
  const { own, lore } = view;
  if (!threat) say(0, 'no blow is coming');
  else if (!canAnswer(view)) say(0, 'it is busy');
  else if (own.action === 'attack' && own.energy < lore.feintEnergy) say(0, 'it lacks the energy');
  else if (canPay(view, threat)) say(0.75, 'it can block the blow');
  // A parry costs nothing. It is all that is left to one who can no longer pay for a block.
  else if (canParry(view, mind, threat)) say(0.5, 'only a parry would help');
  else say(0, 'the blow would break its guard');
}

function dodge(view: View, threat: Move | null): void {
  const { own } = view;
  if (!threat) say(0, 'no blow is coming');
  else if (!canAnswer(view)) say(0, 'it is busy');
  else if (own.energy < own.dodgeEnergy) say(0, 'it lacks the energy');
  else if (canPay(view, threat)) say(0.65, 'it can dodge the blow');
  else say(0.85, 'the blow would break its guard');
}

function consider(view: View, mind: Mind, option: Option, threat: Move | null): void {
  switch (option) {
    case 'approach':
      approach(view, mind);
      break;
    case 'circle':
      circle(view);
      break;
    case 'retreat':
      retreat(view, mind, threat);
      break;
    case 'attack':
    case 'heavyAttack':
    case 'interrupt':
      attack(view, mind, moveFor(view, option));
      break;
    case 'feint':
      feint(view, mind, moveFor(view, option));
      break;
    case 'block':
      block(view, mind, threat);
      break;
    case 'dodge':
      dodge(view, threat);
      break;
  }
}

/** Notes whether it has to win back its energy: from when it is low until it is high again. */
export function noteRest(view: View, mind: Mind): void {
  const { own } = view;
  const low = (moveFor(view, 'attack')?.energy ?? 0) + own.dodgeEnergy;
  if (own.energy < Math.min(low, RESTED * own.mostEnergy)) mind.resting = true;
  else if (own.stamina >= RESTED) mind.resting = false;
}

/** What answers a blow that is coming. Walking out of its reach does so too. */
const ANSWERS: readonly Option[] = [
  'retreat',
  'attack',
  'heavyAttack',
  'interrupt',
  'block',
  'dodge',
];

/** Scores every option. A threat that it lets pass by a lapse is answered by nothing. */
export function scoreOptions(view: View, mind: Mind): void {
  const threat = mind.lapsed ? null : threatOf(view, mind);
  const stays = threat !== null && !canWalkOut(view, mind, threat);
  for (const option of OPTIONS) {
    consider(view, mind, option, threat);
    if (threat && !ANSWERS.includes(option)) say(value * 0.3, 'a blow is coming');
    else if (stays && option === 'retreat') say(value * 0.3, 'it cannot get away in time');
    const scored = mind.scores[option];
    scored.score = value * view.personality.weights[option];
    scored.why = why;
  }
}
