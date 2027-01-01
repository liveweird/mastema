// What a brain that fights could do now, and what speaks for each: a number from 0 to 1 and the
// reason for it. The personality's weight multiplies the number. docs/design/ai.md has the table.
import { cosDegrees } from '../angles';
import { middlesSee } from '../combat/areas';
import type { Point } from '../world-query';
import {
  bearingOf,
  busyWithHimselfUntil,
  dangerOf,
  foesMove,
  guardCovers,
  type Mind,
  MOST_FOILED,
  type Option,
  OPTIONS,
  threatOf,
  wouldReach,
} from './mind';
import { burnsAt } from './felt';
import { caughtBy, isBarred, middleOfFoes, missesAllies, nearestFoe, surrounding } from './others';
import { hasAllies, isAtBay, isCornered, isShaken } from './morale';
import { noWayTo } from './path';
import { sideToFlank, waitsTurn } from './roles';
import {
  canStepAside,
  flies,
  flightOf,
  friendInLine,
  isCrowded,
  isEmpty,
  isGuarded,
  keepsOff,
  landsOn,
  shotOf,
  strays,
  wantsArrow,
} from './shots';
import { dodgeWay, isFreeAhead, leapsIntoFire, leapsOff, type Way } from './steer';
import { throwEnd } from './throw';
import { type Care, isLevel, type Move, type View } from './view';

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
/** So many enemies are a crowd: a blow all round is for them. */
const CROWD = 2;
/** How far off the nearest enemy must be for it to see to its wounds, beyond the distance it keeps. */
const AT_PEACE = 1.5;
/** An enemy that is turned further away than this has its back to it, in degrees. */
const BACK_TURNED = 110;
/** How much more an approach is worth for each metre that the enemy is too far off. */
const EAGER = 0.35;
/** What is left of the appeal of a blow for one who holds back, and for one still on its way round. */
const HELD_BACK = 0.25;
const ON_ITS_WAY = 0.4;
/** It calls and puts out lights only while no enemy is this near, in metres. */
const LEFT_IN_PEACE = 3;

const clamp = (value: number): number => Math.min(1, Math.max(0, value));

/** How far behind it one that backs away looks for what is in its way, in its radii. */
const LOOKS_BACK = 3;
/** How near behind it something corners one who has no shot to make room for, in metres. */
const WALL_BEHIND = 0.6;

// Scratch, made once so that a tick allocates nothing.
const middle = { x: 0, z: 0 };
const dodged: Way = { x: 0, z: 0 };
const landing = { x: 0, y: 0, z: 0 };
const from: Way = { x: 0, z: 0 };

/**
 * Writes into `out` the unit vector away from which one backs: towards its enemy, or towards the
 * middle of all that are near, so that they come in front of it. With one on each side the way out is
 * across. Returns whether it is such a middle, to which it can turn.
 */
export function backingFrom(view: View, { side }: Mind, out: Way): boolean {
  const { towards } = view;
  out.x = towards.x;
  out.z = towards.z;
  if (!middleOfFoes(view, keepsOff(view) + FAR_ENOUGH, middle)) return false;
  const across = middle.x === 0 && middle.z === 0;
  out.x = across ? towards.z * side : middle.x;
  out.z = across ? -towards.x * side : middle.z;
  return !across;
}

/** How far along that way its walk looks for what is in it, in metres. */
export const backingLook = ({ own }: View): number => own.radius * LOOKS_BACK;

/**
 * Whether there is room to go back. One who has a shot asks what its walk asks, as far as it looks:
 * else, where it cannot get back and does not count as cornered, it neither goes nor shoots. Whoever
 * has none is cornered only with something right behind it.
 */
function hasRoomBack(view: View, mind: Mind): boolean {
  backingFrom(view, mind, from);
  const far = shotOf(view) ? backingLook(view) : WALL_BEHIND;
  return isFreeAhead(view, -from.x, -from.z, far);
}

const IN_THE_WAY = 'something stands in the way of its blow';
const STANDS = 'it stands its ground behind its friend';
const BARRED = 'a fire keeps it from him';
const AT_DOOR = 'it waits for the door to burn through';

/** Whether it has a blade to go for one with: a blow that does not fly and is not only to stop his. */
function hasBlade({ own }: View): boolean {
  for (const move of own.moves) {
    if (!flies(move) && !move.channelled && !move.interrupts) return true;
  }
  return false;
}

/**
 * Whether one with a shot and a blade is shut in: a friend is in the line of its shot, and no way is
 * open behind it or to either side. Then it takes its blade, and stands. A fire shuts a way as a wall
 * does, but one who is in it has to get out.
 */
export function isShutIn(view: View, mind: Mind): boolean {
  if (!view.known.seen || !isLevel(view, view.known.place)) return false;
  if (!shotOf(view) || !hasBlade(view) || !friendInLine(view)) return false;
  if (burnsAt(view, view.own.position)) return false;
  if (hasRoomBack(view, mind)) return false;
  // `hasRoomBack` has written the way that it backs from, so these are the two across it.
  const far = backingLook(view);
  return !isFreeAhead(view, -from.z, from.x, far) && !isFreeAhead(view, from.z, -from.x, far);
}

/**
 * Whether something stands between its body, with its feet at `from`, and its enemy where it knows
 * him: the line that the hit asks, so no blow of its own would land.
 */
const isScreenedAt = ({ own, known, foe, world }: View, from: Readonly<Point>): boolean =>
  !middlesSee(world, from, own.height, known.place, foe?.height ?? 0);

/** The same of one blow: from where it stands, or from where the leap of the blow would end. */
export function isScreened(view: View, move: Move): boolean {
  const { towards } = view;
  const { leap, active, creep, opens } = move;
  if (leap === 0) return isScreenedAt(view, view.own.position);
  throwEnd(view, towards.x, towards.z, leap, active, creep, opens, landing);
  return isScreenedAt(view, landing);
}

/**
 * Whether the next tick of its creep, along x, z, would lose the line that a blow without a leap has
 * from where it stands. A leap is asked from its end, past its creep.
 */
export function losesLine(view: View, { leap, creep }: Move, x: number, z: number): boolean {
  if (leap !== 0 || (x === 0 && z === 0) || isScreenedAt(view, view.own.position)) return false;
  throwEnd(view, x, z, 0, 0, creep, 1, landing);
  return isScreenedAt(view, landing);
}

/**
 * Whether it has to get round something to strike at all: it has no shot, and something stands
 * between it and its enemy where it stands. One who holds back leaves that to the others.
 */
export const mustGoRound = (view: View): boolean =>
  view.role !== 'hold' && shotOf(view) === null && isScreenedAt(view, view.own.position);

/** Whether it knows of no way to where its enemy stands. */
const isStranded = (view: View, mind: Mind): boolean =>
  noWayTo(view, mind.route, view.known.place, view.lore.blowHeight, view.lore.blowHeight);

/** Whether it goes round to him: it must, and knows of no reason to think that no way leads there. */
export const goesRound = (view: View, mind: Mind): boolean =>
  mustGoRound(view) && !isStranded(view, mind);

/** How near its edge an enemy counts as in a blow all round, in metres: he comes in to strike. */
const COMES_IN = 0.5;

/** Its channelled blow all round itself, if it is ready and two enemies or more stand where it hits. */
function whirlFor(view: View): Move | null {
  const { own, tick } = view;
  for (const move of own.moves) {
    if (!move.channelled || own.energy < move.energy) continue;
    if (tick < (own.readyAt[move.place] ?? 0)) continue;
    if (surrounding(view, move.reach + COMES_IN) >= CROWD) return move;
  }
  return null;
}

/** Whether what strengthens it is on it now: no blow throws it back. */
const isSteady = ({ own }: View): boolean =>
  own.cares.some(({ gives }) => gives.some((effect) => own.bears.includes(effect)));

/**
 * Its quickest skill that does not interrupt, the hardest other one that it can use at once or else
 * the hardest of all, and one that interrupts. Among several enemies its hardest is the one that
 * strikes all round. An archer attacks with its bow, as long as it has arrows and its enemy is not
 * upon it. One that cannot go back draws it on whoever its blade does not reach, unless it is shut in
 * behind a friend.
 */
export function moveFor(view: View, mind: Mind, option: Option): Move | null {
  const { own } = view;
  let quickest: Move | null = null;
  let interrupting: Move | null = null;
  for (const move of own.moves) {
    if (move.channelled || flies(move)) continue;
    if (move.interrupts) interrupting ??= move;
    else if (!quickest || move.windup < quickest.windup) quickest = move;
  }
  if (option === 'interrupt') return interrupting;
  if (option === 'attack') {
    const shot = shotOf(view);
    if (shot && (!quickest || !isLevel(view, view.known.place))) return shot;
    if (shot && quickest && view.distance > rangeOf(view, quickest)) {
      const draws = view.distance > rangeOf(view, quickest) + STEP_IN || !hasRoomBack(view, mind);
      if (draws && !isShutIn(view, mind)) return shot;
    }
  }
  if (option === 'attack' || option === 'feint') return quickest ?? interrupting;
  if (option !== 'heavyAttack') return null;
  const whirl = whirlFor(view);
  if (whirl) return whirl;
  let hardest: Move | null = null;
  let usable: Move | null = null;
  for (const move of own.moves) {
    if (move === quickest || move.interrupts || move.channelled || flies(move)) continue;
    if (!hardest || move.damage > hardest.damage) hardest = move;
    if (own.energy < move.energy || view.tick < (own.readyAt[move.place] ?? 0)) continue;
    if (!usable || move.damage > usable.damage) usable = move;
  }
  return usable ?? hardest;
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
  return view.tick + stepIn + move.windup + flightOf(move, view.distance);
}

// What a consideration found: written by the functions below, read by `scoreOptions`.
let value = 0;
let why = '';
/** Whether it is an opening: a moment for which one who rests attacks all the same. */
let opening = false;

/** What coming nearer is worth to one that has something else to do before. */
const FIRST_OTHERS = 0.2;

/** The least value that makes any moment an opening. */
const GOOD_ENOUGH = 0.9;

function say(newValue: number, newWhy: string, opens = newValue >= GOOD_ENOUGH): void {
  value = clamp(newValue);
  why = newWhy;
  opening = opens;
}

/** The moment, against an enemy whose attack is running. Returns false when it says nothing. */
function momentAgainst(view: View, mind: Mind, move: Move, theirs: Move): boolean {
  const { tick } = view;
  const lands = landsAt(view, move);
  const strikes = mind.since + theirs.windup;
  const ends = strikes + theirs.active;
  const lies = ends + flightOf(theirs, view.distance);
  if (lands < mind.since + theirs.commit) say(0.9, 'its blow comes before theirs is committed');
  else if (move.interrupts && lands < strikes) say(0.95, 'it can stop their blow');
  else if (tick < lies && threatOf(view, mind)) say(0, 'a blow is coming');
  else if (wouldReach(view, mind, rangeOf(view, move))) {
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

/** The worth of its weakest skill against an enemy that staggers. That of its hardest is 1. */
const WEAK_BLOW = 0.7;

/** How well a skill uses an opening that is long enough for it: the harder the blow, the better. */
function worthOf({ own }: View, move: Move): number {
  let hardest = 0;
  for (const { damage } of own.moves) hardest = Math.max(hardest, damage);
  return hardest === 0 ? 1 : WEAK_BLOW + (1 - WEAK_BLOW) * (move.damage / hardest);
}

/**
 * A blow that would catch several is worth as much as that many chances at what it is worth for one.
 */
function forAll(view: View, move: Move): void {
  let missed = 1 - value;
  for (let more = caughtBy(view, move); more > 1; more -= 1) missed *= 1 - value;
  say(1 - missed, why, opening);
}

/** How good a moment it is for a skill, whatever the distance. */
function moment(view: View, mind: Mind, move: Move): void {
  const { tick, known } = view;
  if (move.channelled && isSteady(view)) {
    say(0.9, 'nothing can throw it back');
    return;
  }
  // A blow of an enemy that its own would not meet: that is no time to strike.
  if (!mind.lapsed && threatOf(view, mind) && view.blow.foe !== view.foe) {
    say(0, 'a blow is coming');
    return;
  }
  const eager = clamp((tick - mind.attackedAt) / EAGER_AFTER);
  const bearing = bearingOf(view);
  const theirs = foesMove(view, mind);
  if (theirs && momentAgainst(view, mind, move, theirs)) return;
  const drawn = mind.guardedAt > mind.feintedAt && mind.feintedAt > 0;
  if (drawn && landsAt(view, move) < mind.guardedAt + view.lore.rearm) {
    // It can still be blocked, but no longer parried.
    say(0.75, 'its feint has drawn out the guard');
  } else if (mind.doing === 'stagger' && landsAt(view, move) < mind.staggerEnds) {
    say(worthOf(view, move), 'the enemy staggers', true);
  } else if (known.action === 'guard') {
    if (guardCovers(view)) say(0.05 + 0.6 * guardWorn(view, mind), 'the enemy holds its guard');
    else say(0.95, 'its guard faces another way');
  } else if (landsAt(view, move) < busyWithHimselfUntil(view, mind)) {
    say(0.95, 'the enemy is busy with himself');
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

/** Whether its enemy is where a skill of this kind cannot get at him. If so, it says so. */
function isBeyondIt(view: View, move: Move): boolean {
  if (isLevel(view, view.known.place) || (flies(move) && !view.outOfReach)) return false;
  say(0, 'he is out of reach');
  return true;
}

/** Whether one that is shut in has to let its enemy come to its blade. If so, it says so. */
function waitsForHim(view: View, mind: Mind, move: Move): boolean {
  if (flies(move) || view.distance <= rangeOf(view, move) || !isShutIn(view, mind)) return false;
  say(0, STANDS);
  return true;
}

/** Whether a fire keeps it from the step that a blow needs. If so, it says so. */
function isBarredByFire(view: View, move: Move): boolean {
  if (!view.held || flies(move) || view.distance <= rangeOf(view, move)) return false;
  say(0, BARRED);
  return true;
}

function attack(view: View, mind: Mind, move: Move | null): void {
  if (!can(view, move, move?.energy ?? 0) || isBeyondIt(view, move)) return;
  if (waitsForHim(view, mind, move) || isBarredByFire(view, move)) return;
  if (leapsOff(view, move, move.opens)) {
    say(0, 'its leap would carry it over an edge');
    return;
  }
  if (leapsIntoFire(view, move, move.opens)) {
    say(0, 'its leap would carry it into a fire');
    return;
  }
  if (flies(move) && friendInLine(view)) {
    say(0, 'a friend is in the way');
    return;
  }
  if (waitsTurn(view, mind)) {
    say(0, 'it waits its turn');
    return;
  }
  moment(view, mind, move);
  if (!flies(move) && caughtBy(view, move) > 1) forAll(view, move);
  let share = clamp(1 - (view.distance - rangeOf(view, move)) / STEP_IN);
  // It likes to keep enough for a dodge.
  if (view.own.energy - move.energy < view.own.dodgeEnergy) share *= SPENT;
  if (mind.resting && !opening) share *= 0.2;
  if (!opening && !flies(move)) {
    if (view.role === 'hold') share *= HELD_BACK;
    else if (sideToFlank(view, mind) !== 0) share *= ON_ITS_WAY;
  }
  // The line is asked for only where the blow would be worth anything.
  if (value * share > 0 && !flies(move) && isScreened(view, move)) say(0, IN_THE_WAY);
  else say(value * share, share < 0.3 ? 'too far or too tired' : why);
}

function feint(view: View, mind: Mind, move: Move | null): void {
  const { own, lore, distance, known, tick } = view;
  if (!can(view, move, Math.max(move?.energy ?? 0, lore.feintEnergy))) return;
  if (isBeyondIt(view, move) || waitsForHim(view, mind, move)) return;
  if (isBarredByFire(view, move)) return;
  if (threatOf(view, mind)) say(0, 'a blow is coming');
  else if (mind.resting) say(0, 'it is resting');
  else if (waitsTurn(view, mind)) say(0, 'it waits its turn');
  else if (own.energy - lore.feintEnergy < move.energy)
    say(0, 'nothing would be left to follow it');
  else if (known.action !== 'none' && known.action !== 'guard') say(0, 'the enemy is busy');
  else {
    const near = clamp(1 - (distance - rangeOf(view, move)) / STEP_IN);
    const eager = clamp((tick - mind.attackedAt) / EAGER_AFTER);
    const foiled = mind.foiled > 0 || known.action === 'guard';
    const worth = near * (0.15 + 0.25 * eager + 0.15 * mind.foiled);
    if (worth > 0 && isScreened(view, move)) say(0, IN_THE_WAY);
    else say(worth, foiled ? 'its attacks do not get through' : 'to see what the enemy does');
  }
}

function approach(view: View, mind: Mind): void {
  const { distance, known } = view;
  const keeps = keepsOff(view);
  const beyond = distance - keeps;
  // Coming nearer would outweigh both, and lead it away from what it has begun.
  if (view.atDoor.waits) say(0, AT_DOOR);
  else if (view.held) say(0, BARRED);
  else if (holdsCall(view, mind) === '') say(FIRST_OTHERS, 'it calls its friends first');
  else if (seesToLight(view, mind)) say(FIRST_OTHERS, 'it sees to the light first');
  else if (view.outOfReach) {
    if (isStranded(view, mind)) say(0, 'there is no way to him');
    else say(0.9, 'he is out of reach there');
  } else if (!known.seen) say(0.9, 'it has lost sight of the enemy');
  else comeNearer(view, mind, keeps, beyond);
}

/** What coming nearer to an enemy that it sees is worth: to get round a thing it comes all the way. */
function comeNearer(view: View, mind: Mind, keeps: number, beyond: number): void {
  const screened = mustGoRound(view);
  if (screened && isStranded(view, mind)) say(0, 'there is no way to him');
  else if (beyond <= 0.3 && !screened) say(0, 'it is near enough');
  else if (wouldReach(view, mind, keeps)) say(0.05, 'it would step into a blow');
  else if (mind.resting) say(0.1, 'it is resting');
  else if (screened) say(0.9, IN_THE_WAY);
  else say(0.35 + EAGER * beyond, 'the enemy is too far away');
}

function circle(view: View, mind: Mind, threat: Move | null): void {
  const { known } = view;
  const off = Math.abs(strays(view));
  if (threat && canStepAside(view)) say(0.7, 'it can step out of the line');
  else if (view.outOfReach && !isStranded(view, mind)) say(0, 'he is out of reach there');
  else if (known.seen && sideToFlank(view, mind) !== 0) say(0.75, 'it goes round behind the enemy');
  else if (known.seen) say(0.45 - 0.2 * off, 'it keeps its distance');
  else say(0.05, 'it does not see the enemy');
}

/** Whether it can walk out of reach of a blow before it lands. */
function canWalkOut(view: View, theirs: Move): boolean {
  // An attack of its own, or a stagger, holds it where it is.
  if (view.own.action !== 'free') return false;
  const { distance, foe } = view.blow;
  const strikes = landsOn(view.blow);
  const danger = dangerOf(view, foe?.seenAt ?? view.seenAt, theirs, strikes);
  return danger - distance < view.own.walk * (strikes - view.tick);
}

/**
 * The courage of the goblin and of the bot, which back away below that very share of their health.
 */
const TUNED_COURAGE = 0.4;

/**
 * The share of its health below which it backs away: the braver, the smaller, and none at a courage
 * of 1. At `TUNED_COURAGE` it is that number, to the last bit.
 */
const waryBelow = (courage: number): number =>
  TUNED_COURAGE * ((1 - courage) / (1 - TUNED_COURAGE));

function retreat(view: View, mind: Mind, threat: Move | null): void {
  const { own, known, distance, personality } = view;
  const wary = waryBelow(personality.courage);
  const keepDistance = keepsOff(view);
  const useful = clamp(1 - (distance - keepDistance) / FAR_ENOUGH);
  const fear = own.health < wary ? 1 - own.health / wary : 0;
  if (threat && canWalkOut(view, threat)) say(0.8, 'it can walk out of their reach');
  else if (isCrowded(view)) say(0.8, 'it needs room to shoot');
  else if (mind.resting) say(0.65 * useful, 'it wins back its energy');
  else {
    // Nobody is too near at a place that it only remembers.
    const near = known.seen && keepDistance > 0 ? -strays(view) / keepDistance : 0;
    const afraid = 0.6 * fear * useful;
    if (afraid > near) say(afraid, 'it fears for its life');
    else if (!known.seen) say(0, 'it does not see the enemy');
    else say(near, near > 0 ? 'the enemy is too near' : 'it is far enough away');
  }
  // With a wall behind it there is nowhere to go.
  const walled = value > 0 && !hasRoomBack(view, mind);
  if (walled || (value > 0 && isAtBay(view))) say(value * 0.4, 'cornered');
  // One to whom it has to go it does not draw back from.
  if (view.outOfReach && !isStranded(view, mind)) say(0, 'he is out of reach there');
}

/** It answers a blow this many ticks before it lands: late, for a feint may still give it away. */
export const LATE = 2;

/** What it costs to hold its guard, raised now if it is not up, until the blow that is coming lands. */
function costOfHolding({ own, lore, tick, blow }: View): number {
  const drainsFrom = own.guardUp ? own.armedAt - lore.rearm : tick + lore.hold;
  return Math.max(0, landsOn(blow) - drainsFrom) * lore.drain;
}

/** Whether its guard would hold against a blow. To raise it out of a windup is a feint, and costs. */
export function canPay(view: View, theirs: Move): boolean {
  const { own, lore } = view;
  const left = own.action === 'attack' ? own.energy - lore.feintEnergy : own.energy;
  return left - costOfHolding(view) > theirs.guardCost * own.guardFactor;
}

/** Whether a guard raised at the last moment would parry a blow. */
export function canParry({ own, blow }: View): boolean {
  return own.action === 'free' && own.armedAt <= landsOn(blow) - LATE;
}

/**
 * The last tick on which it can raise its guard and still block a blow, or -1 when there is none. The
 * guard of a new press parries at first, and that has to be over when the blow lands. One raised out
 * of a windup, or too soon after the last, does not parry at all.
 */
export function blocksUntil({ own, lore, blow }: View): number {
  const strikes = landsOn(blow);
  if (own.action === 'attack') return Math.min(own.commitsAt - 1, strikes - lore.feintRecovery);
  if (own.guardUp) return own.parriesUntil <= strikes ? strikes : -1;
  return Math.max(strikes - lore.window, Math.min(strikes, own.armedAt - 1));
}

/** Whether a dodge or a guard could still begin. */
const canAnswer = ({ own }: View): boolean =>
  own.action === 'free' || (own.action === 'attack' && !own.committed);

/** Whether it could dodge, had it nothing else to do. */
export const mayDodge = ({ own }: View): boolean => own.canDodge && own.energy >= own.dodgeEnergy;

function block(view: View, mind: Mind, threat: Move | null): void {
  const { own, lore, tick, blow, personality } = view;
  const inTime = threat !== null && tick <= blocksUntil(view);
  if (!threat) say(0, 'no blow is coming');
  else if (!canAnswer(view)) say(0, 'it is busy');
  else if (own.action === 'attack' && own.energy < lore.feintEnergy) say(0, 'it lacks the energy');
  // Two that it cannot both block it rather dodges. If it cannot, one blocked is better than none.
  else if (blow.pinched && mayDodge(view) && personality.weights.dodge > 0) {
    say(0, 'blows come from two sides');
  } else if (inTime && canPay(view, threat)) {
    if (blow.pinched) say(0.5, 'it can block one of the two');
    else say(0.75, 'it can block the blow');
  }
  // A parry costs nothing and is always in time, but it is hard: one that does not mean to does not.
  // One that does thinks as well of it as of a block, unless its guard would break should it fail.
  else if (mind.parries && canParry(view))
    say(canPay(view, threat) && !blow.pinched ? 0.75 : 0.5, 'only a parry would help');
  else if (!canPay(view, threat)) say(0, 'the blow would break its guard');
  else if (own.action === 'attack') say(0, 'its guard would come too late');
  else say(0, 'its guard would still parry');
}

function dodge(view: View, mind: Mind, threat: Move | null): void {
  const { own } = view;
  if (!threat) say(0, 'no blow is coming');
  else if (!canAnswer(view)) say(0, 'it is busy');
  else if (!own.canDodge) say(0, 'it holds its ground');
  else if (own.energy < own.dodgeEnergy) say(0, 'it lacks the energy');
  else if (!dodgeWay(view, mind.side, view.blow.towards, dodged)) {
    say(0, 'there is nowhere to dodge to');
  } else if (view.blow.pinched) say(0.85, 'blows come from two sides');
  else if (canPay(view, threat)) say(0.65, 'it can dodge the blow');
  else say(0.85, 'the blow would break its guard');
}

/** Its skill that dresses wounds, or the one that strengthens it. */
export function careFor({ own }: View, option: 'treat' | 'buff'): Care | null {
  for (const care of own.cares) if (care.treats === (option === 'treat')) return care;
  return null;
}

/** Whether no enemy that it sees or hears is so near that it could not see to its wounds. */
export const atPeace = (view: View): boolean => nearestFoe(view) >= keepsOff(view) + AT_PEACE;

/** Whether it has a wound that it can dress. */
export const canTreat = (view: View): boolean =>
  view.own.wounds > 0 && view.own.bandages > 0 && careFor(view, 'treat') !== null;

function treat(view: View, threat: Move | null): void {
  if (view.own.wounds === 0) say(0, 'it has no wound');
  else if (!canTreat(view)) say(0, 'it has no bandage');
  else if (threat) say(0, 'a blow is coming');
  else if (!atPeace(view)) say(0, 'the enemy is too near');
  else say(0.5 + 0.1 * view.own.wounds, 'nobody is near and it is wounded');
}

function buff(view: View, threat: Move | null): void {
  const { own, blow, tick } = view;
  const care = careFor(view, 'buff');
  const whirl = whirlFor(view);
  if (!care) say(0, 'it has no such skill');
  else if (own.action !== 'free') say(0, 'it is busy');
  else if (isSteady(view)) say(0, 'it still lasts');
  else if (own.energy < care.energy) say(0, 'it lacks the energy');
  else if (tick < (own.readyAt[care.place] ?? 0)) say(0, 'the skill is not ready');
  else if (whirl && own.energy >= care.energy + whirl.energy) {
    say(0.8, 'it will stand in the midst of them');
  } else if (threat) {
    // A blow that it can neither block nor dodge it takes standing.
    const inTime = tick + care.windup < landsOn(blow);
    if (inTime && !canPay(view, threat) && !mayDodge(view)) say(0.7, 'it will take the blow');
    else say(0, 'a blow is coming');
  } else say(0, 'no blow is coming');
}

function fetch(view: View, mind: Mind): void {
  const { above, below } = view.lore.hand;
  if (!isEmpty(view)) say(0, 'it has arrows, or no bow');
  else if (!wantsArrow(view, mind) || noWayTo(view, mind.route, mind.quarry, above, below)) {
    say(0, 'it knows of no arrow that it could get');
  } else if (isGuarded(view, mind)) say(0.2, 'the enemy is too near to the arrow');
  else say(0.8, 'it has no arrow left and knows where one lies');
}

/** What keeps it from calling its allies now, or '' when nothing does. */
function holdsCall(view: View, mind: Mind): string {
  const { own, tick, personality } = view;
  const skill = own.call;
  if (!skill || personality.weights.call === 0) return 'it has no such skill';
  if (!missesAllies(view, mind)) return 'there is nobody to call';
  if (own.action !== 'free') return 'it is busy';
  if (own.energy < skill.energy) return 'it lacks the energy';
  if (tick < (own.readyAt[skill.place] ?? 0)) return 'the skill is not ready';
  return nearestFoe(view) < LEFT_IN_PEACE ? 'the enemy is too near' : '';
}

function call(view: View, mind: Mind, threat: Move | null): void {
  const holds = holdsCall(view, mind);
  if (holds !== '') say(0, holds);
  else if (threat) say(0, 'a blow is coming');
  else say(0.9, 'its friends ought to know');
}

/**
 * Whether it could go and put out the light that it knows of, with no enemy near it, the light or the
 * way there, and a way to it. One that puts out no lights is shown none.
 */
export function maySnuff(view: View, mind: Mind): boolean {
  return (
    view.light.seen &&
    nearestFoe(view) >= LEFT_IN_PEACE &&
    !isBarred(view, view.light, LEFT_IN_PEACE) &&
    !isLightOff(view, mind)
  );
}

/** Whether it knows of no way to the light that it would put out. */
const isLightOff = (view: View, mind: Mind): boolean =>
  noWayTo(view, mind.route, view.light, view.lore.hand.above, view.lore.hand.below);

/** Whether it has a light to put out and no foe to see to: another does, or it has lost him. */
const seesToLight = (view: View, mind: Mind): boolean =>
  maySnuff(view, mind) && (view.role === 'hold' || !view.known.seen);

function snuff(view: View, mind: Mind): void {
  if (!view.light.seen) say(0, 'it knows of no light to put out');
  else if (view.role !== 'hold' && view.known.seen) say(0, 'it has the enemy to see to');
  else if (isLightOff(view, mind)) say(0, 'there is no way to it');
  else if (!seesToLight(view, mind)) say(0, 'the enemy is too near');
  else say(0.9, 'the light helps the enemy');
}

function flee(view: View, mind: Mind): void {
  if (!hasAllies(view)) say(0, 'it came alone');
  else if (!isShaken(view, mind)) say(0, 'it is not afraid enough');
  else if (isCornered(view)) say(0, 'it is cornered');
  else say(1 + view.fear - view.personality.courage, 'its fear has passed its courage');
}

function consider(view: View, mind: Mind, option: Option, threat: Move | null): void {
  switch (option) {
    case 'approach':
      approach(view, mind);
      break;
    case 'circle':
      circle(view, mind, threat);
      break;
    case 'retreat':
      retreat(view, mind, threat);
      break;
    case 'attack':
    case 'heavyAttack':
    case 'interrupt':
      attack(view, mind, moveFor(view, mind, option));
      break;
    case 'feint':
      feint(view, mind, moveFor(view, mind, option));
      break;
    case 'block':
      block(view, mind, threat);
      break;
    case 'dodge':
      dodge(view, mind, threat);
      break;
    case 'treat':
      treat(view, threat);
      break;
    case 'buff':
      buff(view, threat);
      break;
    case 'fetch':
      fetch(view, mind);
      break;
    case 'call':
      call(view, mind, threat);
      break;
    case 'snuff':
      snuff(view, mind);
      break;
    case 'flee':
      flee(view, mind);
      break;
  }
}

/** Notes whether it has to win back its energy: from when it is low until it is high again. */
export function noteRest(view: View, mind: Mind): void {
  const { own } = view;
  const low = (moveFor(view, mind, 'attack')?.energy ?? 0) + own.dodgeEnergy;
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
  'buff',
];

/** What would take one that is shut in from where it stands. */
const LEAVES: readonly Option[] = ['approach', 'circle', 'retreat', 'snuff'];

/** Scores every option. A threat that it lets pass by a lapse is answered by nothing. */
export function scoreOptions(view: View, mind: Mind): void {
  const threat = mind.lapsed ? null : threatOf(view, mind);
  const stays = threat !== null && !canWalkOut(view, threat);
  const shutIn = isShutIn(view, mind);
  for (const option of OPTIONS) {
    consider(view, mind, option, threat);
    const answers = ANSWERS.includes(option) || (option === 'circle' && canStepAside(view));
    if (threat && !answers) say(value * 0.3, 'a blow is coming');
    else if (stays && option === 'retreat') say(value * 0.3, 'it cannot get away in time');
    if (shutIn && LEAVES.includes(option)) say(0, STANDS);
    const scored = mind.scores[option];
    scored.score = value * view.personality.weights[option];
    scored.why = why;
  }
}
