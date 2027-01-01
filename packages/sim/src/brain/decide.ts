// The brain: from what it is handed to what it orders. By the stage of its awareness it stands, goes
// and looks, searches or walks back; alerted, it scores its options and carries the choice out.
// docs/design/ai.md says the same in words.
import { cosDegrees, sinDegrees, unitOf } from '../angles';
import { inHand } from '../combat/reach';
import type { Rng } from '../rng';
import { secondsToTicks } from '../time';
import type { SweepHit, Waypoint } from '../world-query';
import { heldByDoor, openDoor } from './doors';
import { burnsAt, isFlameOnItsFloor, isOpenTo, recallsAny, untilWay } from './felt';
import {
  answeredMove,
  blowAt,
  foil,
  type Mind,
  type Option,
  OPTIONS,
  takeIn,
  threatOf,
  wouldReach,
} from './mind';
import {
  atPeace,
  backingFrom,
  backingLook,
  blocksUntil,
  canParry,
  canTreat,
  careFor,
  isScreened,
  isShutIn,
  LATE,
  losesLine,
  mayDodge,
  maySnuff,
  moveFor,
  goesRound,
  noteRest,
  rangeOf,
  scoreOptions,
} from './options';
import { isTaken, surrounding } from './others';
import { hasWayTo, isTurn, noWayTo, onItsFloor, waypointTo } from './path';
import { awayFrom, fearOf, hasAllies, runsOn, takeFlight } from './morale';
import { roam } from './roam';
import { shutSide, sideToFlank, takePart, waitsTurn } from './roles';
import {
  flies,
  friendInLine,
  hasInHand,
  isOutOfReach,
  keepsOff,
  landsOn,
  shotOf,
  strays,
  wantsArrow,
} from './shots';
import {
  clearance,
  dodgeWay,
  firesHold,
  isEdged,
  isFireAhead,
  isUpToFire,
  leapBurns,
  leapCarriesOff,
  leapsIntoFire,
  leadsPast,
  leapsOff,
  NEAR_FIRE,
  steer,
  wayOff,
  wayOut,
  type Way,
} from './steer';
import { type Care, isLevel, type Move, type View, wayTo } from './view';

/** What a brain wants on this tick. `index.ts` turns it into commands. */
export interface Orders {
  /** The way to walk, a unit vector, or 0, 0 to stand. */
  readonly move: Way;
  pace: 'walk' | 'run';
  /** Whether it aims anew, and at which point. */
  aims: boolean;
  readonly aim: Way;
  guard: boolean;
  /** The id of a skill to use, or none. */
  use: string;
  dodge: boolean;
  /** Whether its hand takes what is in reach. */
  interact: boolean;
  /** Whether it lets its torch fall. */
  drop: boolean;
}

export function createOrders(): Orders {
  return {
    move: { x: 0, z: 0 },
    pace: 'walk',
    aims: false,
    aim: { x: 0, z: 0 },
    guard: false,
    use: '',
    dodge: false,
    interact: false,
    drop: false,
  };
}

/** Where it stops short of a place it goes to, in metres. */
const THERE = 0.1;
// Scratch, made once so that a tick allocates nothing.
const fire: SweepHit = { fraction: 0, normalX: 0, normalZ: 0 };
/** How long it looks one way while it searches, in ticks, and how far it then turns, in degrees. */
const LOOK_FOR = 45;
const LOOK_ROUND = 100;
/** How much of a distance off the one it keeps it makes good while it circles. */
const PULL = 0.8;
// Scratch, made once so that a tick allocates nothing.
const from: Way = { x: 0, z: 0 };
const toStriker: Way = { x: 0, z: 0 };
const toFlames: Way = { x: 0, z: 0 };
const escape: Way = { x: 0, z: 0 };
const dodged: Way = { x: 0, z: 0 };
/** How near it comes to whoever called it, from body to body, in metres. */
const BESIDE = 0.4;
/** A guard at its post looks the way that it began while it is within this of it. */
const AS_BEGUN = cosDegrees(1);
/** Below this pull one that has no need to circle stands still. */
const SETTLED = 0.2;
/** How often it turns round as it circles, as a share of its decisions. */
const TURN_ROUND = 0.12;
/** It creeps on in a windup until it is this near, as a share of the reach. */
const CLOSE_IN = 0.6;
/** How far ahead one that circles looks for what is in its way, in metres. */
const ROUND = 0.8;
/** For how long it keeps a side that it has turned to where it cannot get at its enemy, in seconds. */
const KEEPS_ROUND = 1;

function aimAt(out: Orders, x: number, z: number): void {
  out.aims = true;
  out.aim.x = x;
  out.aim.z = z;
}

/**
 * Walks for the waypoint `by` of its way, or with none straight along the unit vector `x`, `z`, `far`
 * metres, and round what is in its way. A door on that leg it opens.
 */
function walkBy(
  view: View,
  mind: Mind,
  by: Readonly<Waypoint> | null,
  x: number,
  z: number,
  far: number,
  out: Orders,
): void {
  let wayX = x;
  let wayZ = z;
  let length = far;
  if (by) {
    const { position } = view.own;
    const dx = by.x - position.x;
    const dz = by.z - position.z;
    length = Math.sqrt(dx * dx + dz * dz);
    if (length === 0) return;
    wayX = dx / length;
    wayZ = dz / length;
  }
  if (openDoor(view, mind, wayX, wayZ, length, by !== null, out)) return;
  // A way knows of no fire that it has only seen: one that leads into it is walked up to it.
  if (by && !leadsPast(view, mind, by) && isUpToFire(view, by)) return;
  steer(view, mind, wayX, wayZ, length, out.move);
}

/** How much of the straight way to a place it can go before a fire burns it. */
const beforeFire = (view: View, place: Readonly<Waypoint>): number =>
  untilWay(view, view.own.position, place, fire);

/**
 * Walks to a place that it does not see, or that `seen` says it does. Returns whether it is there, or
 * as near as a fire lets it: or it would go round that fire until it gave up. It is not at a place on
 * another floor while a way leads there, nor at the flame of a fire that it has seen, which it comes
 * to look at though no way leads up to it.
 */
function goTo(
  view: View,
  mind: Mind,
  place: Readonly<Waypoint>,
  seen: boolean,
  out: Orders,
  forHand = false,
): boolean {
  const { position } = view.own;
  const dx = place.x - position.x;
  const dz = place.z - position.z;
  const far = Math.sqrt(dx * dx + dz * dz);
  const level = onItsFloor(view, place);
  if (level && far <= THERE) return true;
  if (burnsAt(view, place) && far * beforeFire(view, place) <= NEAR_FIRE) return true;
  // How far above or below the end of a way the place may be, for what it has to do there.
  const { hand, blowHeight } = view.lore;
  const above = forHand ? hand.above : blowHeight;
  const below = forHand ? hand.below : blowHeight;
  if (!level && !isFlameOnItsFloor(view, place) && noWayTo(view, mind.route, place, above, below)) {
    return true;
  }
  const by = waypointTo(view, mind.route, place, seen);
  if (!by && far <= THERE) return true;
  walkBy(view, mind, by, dx / far, dz / far, far, out);
  return false;
}

/** Goes to look for enemies, and looks where it goes. */
function lookFor(view: View, mind: Mind, rng: Rng, out: Orders): void {
  const { position } = view.own;
  roam(view, mind, rng, out.move);
  aimAt(out, position.x + out.move.x, position.z + out.move.z);
}

/** Turns from side to side where it stands. */
function lookAbout({ tick, own }: View, { side, stageSince }: Mind, out: Orders): void {
  const angle = Math.floor((tick - stageSince) / LOOK_FOR) * LOOK_ROUND * side;
  aimAt(out, own.position.x + cosDegrees(angle), own.position.z + sinDegrees(angle));
}

/** Adds up to the timing error either way, each as likely. */
function offBy({ personality }: View, rng: Rng): number {
  const error = secondsToTicks(personality.timingError);
  return error === 0 ? 0 : Math.floor(rng.next() * (2 * error + 1)) - error;
}

/** Plans the answer to the blow that is coming, to the tick. */
function plan(view: View, mind: Mind, rng: Rng, option: 'block' | 'dodge'): void {
  const { answer } = mind;
  const { tick, own, personality } = view;
  const theirs = threatOf(view, mind);
  const { foe } = view.blow;
  if (!theirs || !foe) return;
  mind.against = foe.id;
  const strikes = landsOn(view.blow);
  answer.until = strikes + theirs.active;
  const late = strikes - LATE + offBy(view, rng);
  // Its own attack can only be dropped until it is committed.
  const latest = own.action === 'attack' ? own.commitsAt - 1 : Infinity;
  if (option === 'dodge') {
    answer.kind = 'dodge';
    answer.at = Math.max(tick, Math.min(late, latest));
    return;
  }
  // Only a fresh guard parries, and only a brain that is free can wait for the last moment.
  const waits = mind.parries && canParry(view);
  answer.kind = waits ? 'parry' : 'block';
  // Whether it was a parry it sees one reaction later. Till then it holds its guard.
  if (waits) answer.until += tick - foe.seenAt + 1;
  if (waits) {
    answer.at = Math.max(tick, late, own.armedAt);
    return;
  }
  // A block goes up as soon as it can. It cannot be too early, so its error only makes it late, but
  // not so late that it would parry.
  const soon = own.guardUp
    ? tick
    : tick + secondsToTicks(personality.timingError) + offBy(view, rng);
  answer.at = Math.max(tick, Math.min(soon, blocksUntil(view)));
}

/** Picks one of the options whose score is within the randomness of the best. */
function pick({ scores }: Mind, randomness: number, rng: Rng): Option {
  let best = 0;
  for (const option of OPTIONS) best = Math.max(best, scores[option].score);
  const least = best * (1 - randomness);
  const open = (option: Option): boolean => best > 0 && scores[option].score >= least;
  let count = 0;
  for (const option of OPTIONS) if (open(option)) count += 1;
  let left = count > 1 ? Math.floor(rng.next() * count) : 0;
  for (const option of OPTIONS) {
    if (!open(option)) continue;
    if (left === 0) return option;
    left -= 1;
  }
  return 'circle';
}

function choose(view: View, mind: Mind, rng: Rng): void {
  scoreOptions(view, mind);
  const option = pick(mind, view.personality.randomness, rng);
  mind.option = option;
  // It keeps to this one until it chooses again, though another may become the better. A blow under
  // way stays the same: it chooses only before it is committed, and until then the blow is ready.
  mind.blow = moveFor(view, mind, option)?.place ?? -1;
  mind.asked = false;
  // What becomes of a feint that is cut short is no feint, and nor is the next attack.
  if (option !== 'feint') mind.feintAt = 0;
  mind.chosenAt = view.tick;
  mind.why = mind.scores[option].why;
  mind.answer.kind = 'none';
  if (option === 'block' || option === 'dodge') plan(view, mind, rng, option);
  if (option === 'flee') takeFlight(view, mind);
  if (option !== 'circle') return;
  const round = sideToFlank(view, mind);
  if (round !== 0) mind.side = round;
  // One that a fire holds turns round only as it finds that it has no way (`goRound`). It draws all
  // the same.
  else if (rng.next() < TURN_ROUND && !view.held) mind.side = -mind.side;
}

/**
 * Draws, once for each blow, whether it lets that one pass and whether it means to parry it. Returns
 * whether the blow that lands first is one it has not weighed yet.
 */
export function weigh(view: View, mind: Mind, rng: Rng, threatened: boolean): boolean {
  const { foe, since } = view.blow;
  const mark = threatened && foe ? mind.marks[foe.id] : undefined;
  if (!foe || !mark) {
    mind.lapsed = false;
    return false;
  }
  const fresh = mark.weighed !== since;
  if (fresh) {
    mark.weighed = since;
    mark.lapsed = rng.next() < view.personality.lapses;
    mark.parries = rng.next() < view.personality.parryShare;
  }
  // What it drew for this one holds again when it turns back to it from another's.
  if (fresh || mind.weighedFoe !== foe.id) {
    mind.weighed = since;
    mind.weighedFoe = foe.id;
    mind.lapsed = mark.lapsed;
    mind.parries = mark.parries;
  }
  return fresh;
}

/** Whether a second blow has now shown that the guard it has planned cannot cover. */
function closesIn({ blow }: View, mind: Mind): boolean {
  const pinched = !mind.lapsed && blow.pinched;
  const shows = pinched && !mind.pinched;
  mind.pinched = pinched;
  const { kind } = mind.answer;
  return shows && (kind === 'block' || kind === 'parry');
}

/** Whether something has happened that calls for a new choice now. */
function hasToChoose(view: View, mind: Mind, rng: Rng): boolean {
  const { own, tick } = view;
  const busy = own.action !== 'free';
  const freed = mind.busy && !busy;
  mind.busy = busy;
  const threat = threatOf(view, mind);
  const fresh = weigh(view, mind, rng, threat !== null);
  const closes = closesIn(view, mind);
  const staggers = mind.doing === 'stagger';
  const opens = staggers && !mind.pounced;
  mind.pounced = staggers;
  if (own.action === 'channel') return false;
  // Only a windup that is not committed can still be dropped.
  if (busy) return (fresh || closes) && own.action === 'attack' && !own.committed;
  if (fresh || closes || opens || mind.option === 'none') return true;
  // How far away the enemy is it only knows late: an attack that is dropped ends the answer, no less.
  if (mind.answer.kind !== 'none') return tick >= mind.answer.until || !answeredMove(view, mind);
  if (freed) return true;
  return isTurn(view);
}

/**
 * Comes to within `stopAt` metres of its enemy, and while he is out of reach, all the way. While a
 * fire holds it from him it stands.
 */
function walkIn(view: View, mind: Mind, stopAt: number, out: Orders): void {
  if (view.distance <= stopAt && !view.outOfReach) return;
  const { known, towards, distance } = view;
  // One that is held keeps its way, so that it asks for it anew as one that walks does.
  const by = waypointTo(view, mind.route, known.place, known.seen);
  if (!view.held) walkBy(view, mind, by, towards.x, towards.z, distance, out);
}

/**
 * Away from its enemy, or from the middle of all that are near, so that they come in front of it.
 */
function backAway(view: View, mind: Mind, out: Orders): void {
  const { own } = view;
  // A guard that answers a blow is turned to that blow instead.
  if (backingFrom(view, mind, from) && mind.answer.kind === 'none') {
    aimAt(out, own.position.x + from.x, own.position.z + from.z);
  }
  // A way to go, with no place at its end.
  steer(view, mind, -from.x, -from.z, backingLook(view), out.move, false);
}

/**
 * Whether a fire that it remembers holds it from its enemy, on the way that it keeps to him, which it
 * keeps up to date, or else on the straight way where no wall stands in that: `firesHold`, and a way
 * that leads into a fire and that it has walked up. A door on that way that burns it walks up to and
 * waits at (`doors.ts`): there it is held, and `atDoor` says so.
 */
function isHeld(view: View, mind: Mind): boolean {
  view.atDoor.waits = false;
  if (!recallsAny(view)) return false;
  const { known, towards, distance } = view;
  const { route, veer } = mind;
  const by = hasWayTo(route, known.place) ? waypointTo(view, route, known.place, known.seen) : null;
  const { position } = view.own;
  const dx = by ? by.x - position.x : 0;
  const dz = by ? by.z - position.z : 0;
  const far = by ? Math.sqrt(dx * dx + dz * dz) : distance;
  const x = by ? dx / far : towards.x;
  const z = by ? dz / far : towards.z;
  const atDoor = far > 0 ? heldByDoor(view, veer, x, z, far, by !== null) : null;
  if (atDoor !== null) return atDoor;
  if (!by) return isOpenTo(view, known.place) && firesHold(view, veer, x, z, far);
  if (!leadsPast(view, mind, by) && isUpToFire(view, by)) return true;
  return far > 0 && firesHold(view, veer, x, z, far);
}

/**
 * Whether it stands where its way is shut: a fire holds it from its enemy, or it holds back until its
 * turn comes. One with a bow does not hold back: it looks for a free line.
 */
const waits = (view: View): boolean => view.held || (view.role === 'hold' && !shotOf(view));

/**
 * Whether it may turn to circle the other way. Where it cannot get at its enemy both ways are often
 * shut, and so they are for one that waits in a passage: it would turn again on every tick. These
 * turn on one tick of each `KEEPS_ROUND`.
 */
const mayTurnRound = (view: View): boolean =>
  (!view.outOfReach && !waits(view)) || isTimeToTurn(view);

/** Whether this is its one tick of each `KEEPS_ROUND`. */
const isTimeToTurn = (view: View): boolean =>
  (view.tick + view.own.id) % secondsToTicks(KEEPS_ROUND) === 0;

function goRound(view: View, mind: Mind, out: Orders): void {
  const { towards } = view;
  const keeps = keepsOff(view);
  const wants = Math.min(1, Math.max(-1, strays(view) * PULL));
  // One that has walked out of a blow does not circle back into it.
  const pull = wouldReach(view, mind, keeps) ? Math.min(0, wants) : wants;
  // A flanker that has come to the far side stays there, and so does one that cannot get round.
  if (view.role === 'flank' && sideToFlank(view, mind) === 0) {
    if (Math.abs(pull) < SETTLED) return;
    const way = Math.sign(pull);
    steer(view, mind, towards.x * way, towards.z * way, 0.8, out.move, false);
    return;
  }
  const x = -towards.z * mind.side + towards.x * pull;
  const z = towards.x * mind.side + towards.z * pull;
  const length = Math.sqrt(x * x + z * z);
  // Round the other way, if a wall is in this one. One that a fire holds takes no step, free or not:
  // it would step out of the line of that fire and back again. Nor does one go round a fire that is in
  // this way: to follow its rim it would step to and fro.
  const burning = isFireAhead(view, x / length, z / length, ROUND);
  const stays = view.held || burning;
  if (!stays && steer(view, mind, x / length, z / length, ROUND, out.move, false)) return;
  if (view.role === 'flank') shutSide(view, mind);
  // One that waits stands before what is in its way: the steps that turn it from a wall would take it
  // to and fro along a passage.
  if (waits(view)) {
    out.move.x = 0;
    out.move.z = 0;
  }
  // Before an edge it turns round only for a way that is free: a gallery has often neither, and it
  // would tremble on the spot.
  if (isEdged(view, x / length, z / length, ROUND)) {
    const backX = towards.z * mind.side + towards.x * pull;
    const backZ = -towards.x * mind.side + towards.z * pull;
    if (clearance(view, backX / length, backZ / length, ROUND) < 1) return;
  }
  // Before a fire it turns round as seldom as one that waits: both ways may be shut.
  if (burning ? isTimeToTurn(view) : mayTurnRound(view)) mind.side = -mind.side;
}

/** Whether a dodge that it asks for now begins now. */
const canStart = ({ own }: View): boolean => (own.action === 'attack' ? !own.committed : own.ready);

/** The blow of some kind that it is using, or `null`. */
function using({ own }: View, kind: (move: Move) => boolean): Move | null {
  for (const move of own.moves) if (kind(move) && move.place === own.using) return move;
  return null;
}

const isChannelled = ({ channelled }: Move): boolean => channelled;
const isLeap = ({ leap }: Move): boolean => leap > 0;

/**
 * Whether the leap of the blow that it is making would now carry it over an edge or into a fire:
 * towards the enemy, to whom it turns, and just before it is committed also the way that it faces.
 */
function leapsAway(view: View, move: Move): boolean {
  const { own, tick } = view;
  // For how many ticks it may yet creep on before it leaps.
  const creeps = Math.max(0, move.opens - (tick - (own.commitsAt - move.commit)));
  if (leapsOff(view, move, creeps) || leapsIntoFire(view, move, creeps)) return true;
  if (own.commitsAt - tick > 2) return false;
  const { x, z } = own.facing;
  return leapCarriesOff(view, x, z, move, creeps) || leapBurns(view, x, z, move, creeps);
}

/** What it does while the windup of its blow runs. */
function followThrough(view: View, mind: Mind, move: Move, out: Orders): void {
  const { own, tick } = view;
  if (mind.feintAt > 0 && tick >= mind.feintAt) {
    // A press during a windup that is not committed drops the attack.
    out.guard = !own.committed;
    mind.feintAt = 0;
  }
  const leap = using(view, isLeap);
  if (leap && leapsAway(view, leap)) {
    // It does not creep on. Until it is committed it drops the attack, and turns no further, for it
    // may lack the energy to drop it.
    if (!own.committed) {
      out.guard = true;
      aimAt(out, own.position.x + own.facing.x, own.position.z + own.facing.z);
    }
    return;
  }
  walkIn(view, mind, move.reach * CLOSE_IN, out);
  // It does not creep to where something would stop the blow.
  if (losesLine(view, move, out.move.x, out.move.z)) {
    out.move.x = 0;
    out.move.z = 0;
  }
}

/** Goes to the arrow that it knows of and picks it up as soon as its hand gets at it. */
function fetchArrow(view: View, mind: Mind, out: Orders): void {
  const { own, tick, lore, arrow } = view;
  const { quarry } = mind;
  if (!wantsArrow(view, mind) || own.action !== 'free') return;
  aimAt(out, quarry.x, quarry.z);
  if (!hasInHand(view, mind)) {
    out.pace = 'run';
    goTo(view, mind, quarry, arrow.seen, out, true);
  } else if (own.ready && tick > mind.bentAt + lore.pickUp) {
    // On the very tick that its hand closes it does not know yet that it has the arrow.
    out.interact = true;
    mind.bentAt = tick;
  }
}

/** Goes to the light that it knows of and puts it out. */
function snuffLight(view: View, mind: Mind, out: Orders): void {
  const { own, tick, lore, light } = view;
  const takes = secondsToTicks(light.seconds);
  if (own.action !== 'free' || !light.seen) return;
  aimAt(out, light.x, light.z);
  if (!inHand(own.position, own.facing, light, lore.hand)) goTo(view, mind, light, true, out, true);
  else if (own.ready && tick > mind.bentAt + takes + (tick - view.seenAt)) {
    // That it has gone out it sees one reaction later.
    out.interact = true;
    mind.bentAt = tick;
  }
}

// Scratch, made once so that a tick allocates nothing.
const eyes = { x: 0, y: 0, z: 0 };

/** Whether its hand can get at a light now: near enough, and with nothing solid between. */
function getsAt({ own, lore, world }: View, light: View['dark']): boolean {
  if (!inHand(own.position, own.facing, light, lore.hand)) return false;
  eyes.x = own.position.x;
  eyes.y = own.position.y + own.eyes;
  eyes.z = own.position.z;
  return world.lineOfSight(eyes, light);
}

/**
 * Goes to the dark light that it knows of and lights it at its torch. Returns whether there is one.
 * That it burns again it learns on the next tick, so it does not ask its hand a second time, which
 * would put it out.
 */
function relights(view: View, mind: Mind, out: Orders): boolean {
  const { own, tick, dark } = view;
  if (!dark.seen) return false;
  if (own.action !== 'free') return true;
  aimAt(out, dark.x, dark.z);
  if (!getsAt(view, dark)) goTo(view, mind, dark, true, out, true);
  else if (own.ready && tick > mind.bentAt + secondsToTicks(dark.seconds)) {
    out.interact = true;
    mind.bentAt = tick;
  }
  return true;
}

/** Walks back to its post, and looks where it goes. Returns whether it is there. */
function walksHome(view: View, mind: Mind, out: Orders): boolean {
  const { own, post } = view;
  if (goTo(view, mind, post, false, out)) return true;
  // At a door it looks at the handle, and not yet the way that it goes.
  if (!out.aims) aimAt(out, own.position.x + out.move.x, own.position.z + out.move.z);
  return false;
}

/**
 * Whether it was in flames within its memory of them, which is as long as the longest thing of the run
 * burns, and no shorter than a flight.
 */
const remembersFlame = ({ own, lore, tick }: View): boolean =>
  own.flames.felt >= 0 && tick - own.flames.felt <= Math.max(lore.burnsFor, lore.fleesFor);

/**
 * Writes into `out` the way of one that fears fire and knows of no foe to run from, as a unit vector:
 * from the flame that it remembers; with none, back from where it faces, where it burns or its burning
 * began the flight, as that of one set alight by an arrow. A flight that fear began has no way then.
 * Returns whether it has one.
 */
function fromFlame(view: View, mind: Mind, out: Way): boolean {
  const { own, lore, personality } = view;
  if (lore.fearsFire.keeps === 0) return false;
  const { position, flames, facing } = own;
  if (remembersFlame(view) && unitOf(position.x - flames.from.x, position.z - flames.from.z, out)) {
    return true;
  }
  // `fledWith` is the fear that a flight was taken with: fear begins one only past its courage.
  if (!own.alight && mind.fledWith > personality.courage) return false;
  out.x = -facing.x;
  out.z = -facing.z;
  return true;
}

/** Runs from the foes that it knows of, with its back to them; with none, from the flame. */
function runAway(view: View, mind: Mind, out: Orders): void {
  const { own } = view;
  if (own.action !== 'free') return;
  let backwards = false;
  if (!awayFrom(view, escape)) {
    if (!fromFlame(view, mind, escape)) return;
    backwards = !remembersFlame(view);
  }
  out.pace = 'run';
  // Never back on its way, or it would tremble in a pocket instead of finding that it is stuck.
  steer(view, mind, escape.x, escape.z, own.radius * 4, out.move, false, false);
  // Along a wall it looks the way that it goes, for nobody runs sideways. With no flame to turn its
  // back on, it goes on looking as it did, or its way would turn about.
  const { x, z } = backwards ? own.facing : out.move;
  aimAt(out, own.position.x + x, own.position.z + z);
}

/** Whether it uses a skill that a step would break off, be it still in its windup. */
function channels(view: View): boolean {
  const { cares, using: place } = view.own;
  if (using(view, isChannelled)) return true;
  for (const care of cares) if (care.treats && care.place === place) return true;
  return false;
}

/** Whether a channel of its own has lost its use: nobody is left in it, or it is not left in peace. */
function breaksOff(view: View, mind: Mind): boolean {
  if (view.own.action !== 'channel') return false;
  const whirl = using(view, isChannelled);
  if (!whirl) return !atPeace(view) || threatOf(view, mind) !== null;
  return isTurn(view) && surrounding(view, whirl.reach) === 0;
}

/** Uses a skill on itself, once for each choice, and stands still for it. */
function care({ own }: View, mind: Mind, skill: Care | null, out: Orders): void {
  if (!skill || !own.ready || mind.asked) return;
  mind.asked = true;
  out.use = skill.id;
}

function strike(view: View, mind: Mind, rng: Rng, option: Option, out: Orders): void {
  const { own, tick, distance } = view;
  const move = blowAt(view, mind.blow);
  if (!move) return;
  if (own.action === 'attack' && using(view, flies)) {
    // It stands and draws. It lets the bow down for a friend who walks into the line.
    out.guard = !own.committed && friendInLine(view);
    return;
  }
  if (own.action === 'attack') {
    followThrough(view, mind, move, out);
    return;
  }
  if (own.action !== 'free') {
    backAway(view, mind, out);
    return;
  }
  // Since it chose, he may have gone where no blow of it reaches: it does not strike at the air.
  const reaches = flies(move) ? !view.outOfReach : isLevel(view, view.known.place);
  if (!reaches || distance > rangeOf(view, move)) {
    out.pace = 'run';
    walkIn(view, mind, 0, out);
    return;
  }
  // What it cannot pay for it never starts: its energy may have gone since it chose.
  if (!own.ready || own.energy < move.energy) return;
  // Since it chose, an ally may have been quicker, or an edge or a fire have come to lie within its
  // leap.
  if (waitsTurn(view, mind) || leapsOff(view, move, move.opens)) return;
  if (leapsIntoFire(view, move, move.opens)) return;
  // It is free, so what it asked for was refused: the enemy is not where it thinks.
  if (mind.asked) return;
  // Since it chose, something may have come to stand in the way of the blow.
  if (!flies(move) && isScreened(view, move)) return;
  mind.asked = true;
  out.use = move.id;
  mind.used = move.place;
  if (option === 'feint') {
    mind.feintAt = tick + move.commit - 1 - Math.floor(rng.next() * 3);
    if (mind.feintAt <= tick) mind.feintAt = tick + 1;
    mind.feintedAt = tick;
    foil(mind, -1, tick);
  } else {
    mind.feintAt = 0;
    mind.attackedAt = tick;
    mind.swung = false;
  }
}

/** What it knows of the enemy whose blow it answers, or of the one it fights. */
function facedBy(view: View, mind: Mind): View['known'] {
  if (mind.answer.kind !== 'none' && mind.against !== view.foe?.id) {
    for (const other of view.others) if (other.id === mind.against) return other.known;
  }
  return view.known;
}

/**
 * Whether one that approaches stops at the distance it keeps: it sees its enemy, and where it has
 * come near enough nothing is in the way of its blow.
 */
const stopsShort = (view: View, mind: Mind): boolean =>
  view.known.seen && !(view.distance <= keepsOff(view) && goesRound(view, mind));

/** Carries out what it has chosen, on this tick. */
function carryOut(view: View, mind: Mind, rng: Rng, out: Orders): void {
  const { tick, distance } = view;
  const { answer, option } = mind;
  const keeps = keepsOff(view);
  // A guard covers only its arc, so it turns to the blow that it answers.
  const faced = facedBy(view, mind);
  aimAt(out, faced.place.x, faced.place.z);
  // Before a door that burns it has nowhere to go, and looks at the door.
  if (view.atDoor.waits && (option === 'approach' || option === 'circle')) {
    aimAt(out, view.atDoor.x, view.atDoor.z);
    return;
  }
  switch (option) {
    case 'none':
      break;
    case 'approach':
      // A long way is run. The simulation lets it run only the way it looks.
      if (distance > keeps + 1 || view.outOfReach) out.pace = 'run';
      walkIn(view, mind, stopsShort(view, mind) ? keeps : THERE, out);
      break;
    case 'circle':
      goRound(view, mind, out);
      break;
    case 'retreat':
      backAway(view, mind, out);
      break;
    case 'attack':
    case 'heavyAttack':
    case 'interrupt':
    case 'feint':
      strike(view, mind, rng, option, out);
      break;
    case 'block':
      out.guard = answer.kind !== 'none' && tick >= answer.at;
      // To parry it stays within reach: the blow has to land.
      if (answer.kind === 'block') backAway(view, mind, out);
      break;
    case 'dodge':
      // Asked for behind a guard that has to stay up, it would wait and then go another way.
      if (answer.kind === 'dodge' && tick >= answer.at && canStart(view)) {
        wayTo(view.own, faced.place, toStriker);
        // With an edge every way that it could go, it keeps its feet.
        if (dodgeWay(view, mind.side, toStriker, dodged)) {
          out.dodge = true;
          out.move.x = dodged.x;
          out.move.z = dodged.z;
          answer.kind = 'none';
        }
      }
      break;
    case 'treat':
    case 'buff':
      care(view, mind, careFor(view, option), out);
      break;
    case 'fetch':
      fetchArrow(view, mind, out);
      break;
    case 'call':
      if (view.own.ready && !mind.asked) mind.calledAt = tick;
      care(view, mind, view.own.call, out);
      break;
    case 'snuff':
      snuffLight(view, mind, out);
      break;
    case 'flee':
      runAway(view, mind, out);
      break;
  }
}

function fight(view: View, mind: Mind, rng: Rng, out: Orders): void {
  // The hand is worth more than the light now, and that burns on where it falls.
  out.drop = view.own.torch && view.own.needsHand;
  noteRest(view, mind);
  takePart(view, mind, rng);
  if (hasToChoose(view, mind, rng)) choose(view, mind, rng);
  const stays = channels(view) && !breaksOff(view, mind);
  if (!stays && view.own.action === 'channel') {
    // Any step does it. What it does next it chooses once it is free.
    mind.option = 'retreat';
    mind.why = 'it breaks off';
  }
  carryOut(view, mind, rng, out);
  // Whatever it chose meanwhile, only a dodge or the guard may end what it has begun. One that is
  // shut in takes no step either, but into a blow of its own.
  const stands = stays || (view.own.action !== 'attack' && isShutIn(view, mind));
  if (stands && !out.dodge) {
    out.move.x = 0;
    out.move.z = 0;
  }
}

function reset(out: Orders): void {
  out.move.x = 0;
  out.move.z = 0;
  out.pace = 'walk';
  out.aims = false;
  out.guard = false;
  out.use = '';
  out.dodge = false;
  out.interact = false;
  out.drop = false;
}

/** Sees to its wounds while it is in touch with nobody. Returns whether it does. */
function tends(view: View, { stage }: Mind, out: Orders): boolean {
  const { own } = view;
  if (stage === 'alerted' || stage === 'suspicious' || !canTreat(view)) return false;
  if (own.ready) out.use = careFor(view, 'treat')?.id ?? '';
  return true;
}

/** Puts out a light that it did not expect while it looks for whoever it is. Returns whether it does. */
function snuffs(view: View, mind: Mind, out: Orders): boolean {
  if (!maySnuff(view, mind)) return false;
  snuffLight(view, mind, out);
  return true;
}

/**
 * Runs out of the flames in which it stands, away from their flame as straight as it can (`wayOut`),
 * once it has felt them for its reaction. Only while it is free: what it has begun it ends, or its
 * blow would go where it runs. Returns whether it does: with no way out, it does as before.
 */
function leavesFlames(view: View, out: Orders): boolean {
  const { own, personality, tick } = view;
  const { flames, position } = own;
  if (own.action !== 'free') return false;
  // What it feels now is of the tick before.
  if (flames.tick !== tick - 1 || tick - flames.since < secondsToTicks(personality.reaction)) {
    return false;
  }
  wayTo(own, flames.from, toFlames);
  if (!wayOut(view, -toFlames.x, -toFlames.z, escape)) return false;
  out.pace = 'run';
  out.move.x = escape.x;
  out.move.z = escape.z;
  // It looks the way that it goes, for nobody runs sideways.
  aimAt(out, position.x + escape.x, position.z + escape.z);
  return true;
}

/** Writes into its view the fear that it has now. */
function feelsFear(view: View): void {
  view.fear = hasAllies(view) ? fearOf(view) : 0;
}

/** One that fears fire takes flight from its burning, but not before a flight of its own has ended. */
function runsBurning(view: View, mind: Mind): void {
  if (view.lore.fearsFire.keeps === 0 || view.tick < mind.fleesUntil) return;
  feelsFear(view);
  takeFlight(view, mind);
}

/**
 * Rolls out its burning, away from where it last felt flames, once it has had its reaction to being out
 * of them: in them it would catch again. One that never stood in any, whom an arrow set alight, rolls
 * backwards, after the same reaction. Returns whether it does. One that fears fire takes flight as it
 * rolls, and where it cannot roll it does so once it is free.
 */
function rollsOut(view: View, mind: Mind, out: Orders): boolean {
  const { own, personality, tick } = view;
  if (!own.alight) return false;
  // What it feels now is of the tick before.
  if (tick - 1 - own.alightAt < secondsToTicks(personality.reaction)) return false;
  const may = mayDodge(view);
  if (may && !canStart(view)) return false;
  if (own.flames.felt >= 0) wayTo(own, own.flames, toFlames);
  else {
    toFlames.x = own.facing.x;
    toFlames.z = own.facing.z;
  }
  if (!may || !dodgeWay(view, mind.side, toFlames, dodged)) {
    if (own.action === 'free') runsBurning(view, mind);
    return false;
  }
  runsBurning(view, mind);
  out.dodge = true;
  out.move.x = dodged.x;
  out.move.z = dodged.z;
  return true;
}

/**
 * Runs out of the distance that it keeps from the fires that it has seen, where it stands too deep in
 * it (`wayOff`). Only while it is free. Returns whether it does: hemmed in, it does as before.
 */
function shies(view: View, out: Orders): boolean {
  const { position, action } = view.own;
  if (action !== 'free' || !wayOff(view, escape)) return false;
  out.pace = 'run';
  out.move.x = escape.x;
  out.move.z = escape.z;
  // It looks the way that it goes, for nobody runs sideways.
  aimAt(out, position.x + escape.x, position.z + escape.z);
  return true;
}

/** Goes on with a flight, whomever it loses from its sight on the way. Returns whether it is on one. */
function runs(view: View, mind: Mind, out: Orders): boolean {
  feelsFear(view);
  if (!runsOn(view, mind)) return false;
  runAway(view, mind, out);
  return true;
}

/** Turns back to the way that it began, once it looks more than a degree off it. */
function faceHome({ own, home }: View, out: Orders): void {
  const { position, facing } = own;
  if (facing.x * home.x + facing.z * home.z < AS_BEGUN) {
    aimAt(out, position.x + home.x, position.z + home.z);
  }
}

/** One tick of the brain of a character. It writes what it wants into `out`. */
export function decide(view: View, mind: Mind, rng: Rng, out: Orders): void {
  reset(out);
  const { known, tick, lore, personality } = view;
  if (!view.foe) return;
  takeIn(view, mind);
  view.outOfReach = isOutOfReach(view);
  view.held = isHeld(view, mind);
  view.role = mind.role;
  // The two never fire on one tick: this one while it is in the flames, that one once it is out.
  if (leavesFlames(view, out)) return;
  if (rollsOut(view, mind, out)) return;
  if (runs(view, mind, out)) return;
  if (shies(view, out)) return;
  if (tends(view, mind, out)) return;
  switch (mind.stage) {
    case 'unaware':
      if (relights(view, mind, out)) break;
      if (personality.roams) lookFor(view, mind, rng, out);
      // One who bears may have walked from its post to light a light.
      else if (!view.dark.bearer || walksHome(view, mind, out)) faceHome(view, out);
      break;
    case 'suspicious':
      aimAt(out, known.place.x, known.place.z);
      if (tick - mind.stageSince < lore.investigateAfter || snuffs(view, mind, out)) break;
      if (known.sense !== 'sign') goTo(view, mind, known.place, known.seen, out);
      // The foe is not where the call came from, so it looks for him from there.
      else if (
        isTaken(view, known.place, BESIDE) ||
        goTo(view, mind, known.place, known.seen, out)
      ) {
        lookAbout(view, mind, out);
      }
      break;
    case 'searching':
      if (snuffs(view, mind, out)) break;
      aimAt(out, known.place.x, known.place.z);
      if (goTo(view, mind, known.place, known.seen, out)) lookAbout(view, mind, out);
      break;
    case 'gaveUp':
      if (relights(view, mind, out)) break;
      if (personality.roams) lookFor(view, mind, rng, out);
      else walksHome(view, mind, out);
      break;
    case 'alerted':
      fight(view, mind, rng, out);
      break;
  }
}
