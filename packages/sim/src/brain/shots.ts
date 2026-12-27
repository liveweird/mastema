// What a brain makes of bows: how long an arrow flies, whether a shot is at it, whether a friend is in
// the way of its own, how far off an archer keeps, and the arrow that it goes to fetch.
import { inHand } from '../combat/reach';
import type { Mind } from './mind';
import { type Blow, isLevel, type Move, type Other, type View } from './view';

/** An archer whose enemy is nearer than this backs away rather than shoots, in metres. */
const ROOM_TO_SHOOT = 5;
/** How far beyond the reach of its blade one without arrows keeps, in metres. */
const KNIFE_OFF = 1.1;
/** Beyond its own body, how far from the line of a shot one is out of its way, in metres. */
const MARGIN = 0.25;
/** How near an enemy may be to the arrow that it goes for, in metres. */
const LEFT_ALONE = 3;
/** How much further off than it likes one stands who holds back, in metres. */
const HOLDS_BACK = 1.5;
/** For how long it tries to get at one arrow, in ticks. */
const TRIES_FOR = 600;

/** Whether what it hits with flies. */
export const flies = ({ speed }: Move): boolean => speed > 0;

/** Whether another fights with a bow. That his quiver is empty nobody else can know. */
export function shoots({ moves }: Other): boolean {
  // A loop, for a tick allocates nothing.
  for (const move of moves) if (flies(move)) return true;
  return false;
}

/** How many ticks the arrow of a shot flies over a distance; 0 for a blow. */
export const flightOf = ({ speed }: Move, distance: number): number =>
  speed > 0 ? Math.max(0, Math.ceil(distance / speed) - 1) : 0;

/** The tick on which a blow that is coming lands. */
export const landsOn = ({ since, move, distance }: Blow): number =>
  move ? since + move.windup + flightOf(move, distance) : since;

/** Whether it has an arrow for this shot. */
const isLoaded = ({ own }: View, { place }: Move): boolean => (own.arrows[place] ?? 0) > 0;

/**
 * Whether it can loose this shot before its enemy is upon it, if he comes at it now. It knows nothing
 * of how fast he runs, and reckons that he runs as it does.
 */
function isInTime({ own, foe, distance }: View, { windup }: Move): boolean {
  if (!foe) return true;
  let blade = 0;
  for (const move of foe.moves) if (!flies(move)) blade = Math.max(blade, move.reach + move.leap);
  return windup * own.run <= distance - own.radius - blade;
}

/**
 * Its shot: of those that it has an arrow for, that are ready and that it can pay for, the hardest one
 * that it can loose before its enemy is upon it, or else the quickest. When none is ready it is the
 * first, and `null` when there is none.
 */
export function shotOf(view: View): Move | null {
  const { own, tick } = view;
  let first: Move | null = null;
  let hardest: Move | null = null;
  let quickest: Move | null = null;
  for (const move of own.moves) {
    if (!flies(move) || !isLoaded(view, move)) continue;
    first ??= move;
    if (own.energy < move.energy || tick < (own.readyAt[move.place] ?? 0)) continue;
    if (!quickest || move.windup < quickest.windup) quickest = move;
    if (hardest && move.damage <= hardest.damage) continue;
    if (isInTime(view, move)) hardest = move;
  }
  return hardest ?? quickest ?? first;
}

/** Whether it has a bow and nothing to loose from it, with any of its shots. */
export function isEmpty(view: View): boolean {
  let bow = false;
  for (const move of view.own.moves) {
    if (!flies(move)) continue;
    if (isLoaded(view, move)) return false;
    bow = true;
  }
  return bow;
}

// Scratch, made once so that a tick allocates nothing.
const eyes = { x: 0, y: 0, z: 0 };
const middle = { x: 0, y: 0, z: 0 };

/** Whether nothing stands in the way of an arrow from its bow to the middle of its enemy. */
function hasLine({ own, known, foe, world }: View): boolean {
  eyes.x = own.position.x;
  eyes.y = own.position.y + own.eyes;
  eyes.z = own.position.z;
  middle.x = known.place.x;
  middle.y = known.place.y + (foe?.height ?? 0) / 2;
  middle.z = known.place.z;
  return world.ray(eyes, middle) > 1;
}

/**
 * Whether its enemy stands higher or lower than a blow of its own reaches, and it has no line for a
 * shot: nothing that it has gets at him from here (decision 33 of docs/milestones/m4.md).
 */
export const isOutOfReach = (view: View): boolean =>
  !isLevel(view, view.known.place) && !(shotOf(view) !== null && hasLine(view));

/** Whether its enemy is so near that it has no room to shoot. One out of a blow's height is not. */
export const isCrowded = (view: View): boolean =>
  shotOf(view) !== null &&
  view.known.seen &&
  view.distance < ROOM_TO_SHOOT &&
  isLevel(view, view.known.place);

/**
 * How far from its enemy it likes to be, in metres. One whose arrows are gone keeps to its blade, and
 * one who holds back and has no bow keeps out of the way.
 */
export function keepsOff(view: View): number {
  const { own, personality } = view;
  if (!isEmpty(view)) {
    const back = view.role === 'hold' && !shotOf(view) ? HOLDS_BACK : 0;
    return personality.keepDistance + back;
  }
  let reach = 0;
  for (const move of own.moves) if (!flies(move)) reach = Math.max(reach, move.reach);
  return reach === 0
    ? personality.keepDistance
    : Math.min(personality.keepDistance, reach + KNIFE_OFF);
}

/**
 * How much further from its enemy it stands than it likes, in metres; below 0 when it is too near. An
 * archer with arrows is content wherever it has room to shoot. If it drew back to the distance it
 * keeps, it would lose sight of one who stands in the dark.
 */
export function strays(view: View): number {
  const off = view.distance - keepsOff(view);
  if (off >= 0 || !shotOf(view)) return off;
  // From one who cannot strike it there is no need to draw back.
  if (!isLevel(view, view.known.place)) return 0;
  return Math.min(0, view.distance - ROOM_TO_SHOOT);
}

/**
 * Whether a shot that is aimed `x`, `z`, a unit vector, from a place passes a body at another by more
 * than `room` metres.
 */
function passes(
  from: { readonly x: number; readonly z: number },
  { x, z }: { readonly x: number; readonly z: number },
  body: { readonly x: number; readonly z: number },
  room: number,
): boolean {
  const dx = body.x - from.x;
  const dz = body.z - from.z;
  return dx * x + dz * z < 0 || Math.abs(dx * z - dz * x) > room;
}

/**
 * Whether a friend that it knows of stands in or near the line between it and its enemy. One on a
 * floor above or below the line is not in it.
 */
export function friendInLine(view: View): boolean {
  const { own, others, towards, distance, lore } = view;
  const feet = own.position.y;
  const rise = view.known.place.y - feet;
  for (const { hostile, known, radius } of others) {
    if (hostile || !(known.seen || known.heard)) continue;
    const { x, z } = known.place;
    if (passes(own.position, towards, known.place, radius + lore.clearOfAllies)) continue;
    const along = (x - own.position.x) * towards.x + (z - own.position.z) * towards.z;
    if (along >= distance) continue;
    // Where the feet of one would be who stands in the line.
    const there = distance > 0 ? feet + rise * Math.max(0, along / distance) : feet;
    if (Math.abs(known.place.y - there) <= lore.blowHeight) return true;
  }
  return false;
}

/** Whether a shot that it knows to be committed goes past it: its archer no longer turns. */
export function goesPast(
  { own }: View,
  { known, seenAt }: Other,
  move: Move,
  since: number,
): boolean {
  if (!flies(move) || seenAt < since + move.commit) return false;
  return passes(known.place, known.facing, own.position, own.radius + MARGIN);
}

/**
 * Whether it can step out of the way of a shot after its archer can no longer turn. It circles the
 * enemy that it fights, so that has to be the archer.
 */
export function canStepAside({ own, blow, foe, tick }: View): boolean {
  const { move, since } = blow;
  if (!move || !flies(move) || blow.foe !== foe || own.action !== 'free') return false;
  const time = landsOn(blow) - Math.max(tick, since + move.commit);
  return own.walk * time > 2 * (own.radius + MARGIN);
}

/**
 * Keeps where it last saw an arrow lie, until it has one or comes there and there is none. Whatever
 * keeps it from an arrow, it tries for so long and then leaves it alone for as long.
 */
export function noteArrow(view: View, { quarry }: Mind): void {
  const { tick, own, arrow, lore } = view;
  const past = tick - quarry.since >= 2 * TRIES_FOR;
  if (arrow.seen) {
    const other = arrow.x !== quarry.x || arrow.z !== quarry.z;
    if (!quarry.known || other || past) quarry.since = tick;
    quarry.known = true;
    quarry.x = arrow.x;
    quarry.y = arrow.y;
    quarry.z = arrow.z;
  } else if (!isEmpty(view) || past || inHand(own.position, own.facing, quarry, lore.hand)) {
    quarry.known = false;
  }
}

/** Whether it goes by an arrow that it knows of: one that it has not tried for in vain. */
export const wantsArrow = ({ tick }: View, { quarry }: Mind): boolean =>
  quarry.known && tick - quarry.since < TRIES_FOR;

/** Whether its enemy stands so near to that arrow that it would have to pass him. */
export function isGuarded({ known }: View, { quarry }: Mind): boolean {
  const x = known.place.x - quarry.x;
  const z = known.place.z - quarry.z;
  return known.seen && x * x + z * z < LEFT_ALONE * LEFT_ALONE;
}

/** Whether its own hand gets at that arrow now. */
export const hasInHand = ({ own, arrow, lore }: View, { quarry }: Mind): boolean =>
  arrow.seen && inHand(own.position, own.facing, quarry, lore.hand);
