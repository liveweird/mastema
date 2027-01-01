// Fear and flight: what frightens one that came with others, when it takes flight and which way.
// One that came alone never flees, so a duel knows no fear. docs/design/ai.md says the same in words.
import { secondsToTicks } from '../time';
import { isSeenWithin } from './felt';
import type { Mind } from './mind';
import { nearestFoe } from './others';
import { clearance } from './steer';
import { isLevel, type View } from './view';

/** By how much its fear must have grown since its last flight before it flees again. */
const MORE = 0.1;
/** How long one that ran holds back when nobody else strikes, in ticks. */
const GATHERS = secondsToTicks(6);
/** One that comes less far than this in so many ticks does not get away, in metres. */
const GROUND = 0.5;
const STUCK_AFTER = 30;
/** Foes on both sides cancel out below this, in shares of a metre. */
const CANCELS = 0.02;
/** How much room it needs before it to run, in metres. */
const ROOM_TO_RUN = 1.2;
/** The ways that count as away: how far round from straight away, as cosine and sine. */
const WAYS = [
  { cos: 1, sin: 0 },
  { cos: 0.5, sin: 0.8660254037844386 },
  { cos: 0.5, sin: -0.8660254037844386 },
] as const;

const clamp = (value: number): number => Math.min(1, Math.max(0, value));

/** Whether it came with anyone. */
export function hasAllies({ others }: View): boolean {
  for (const { company } of others) if (company) return true;
  return false;
}

/**
 * How much it fears, from 0 to 1. Health lost and wounds are its own; of its allies it reckons only
 * with those whom it sees or hears near, on its own floor, and with those whom it saw fall a short
 * time ago. One that fears fire fears one that it has seen near it as well.
 */
export function fearOf(view: View): number {
  const { own, others, tick, lore } = view;
  const { fear, near, fearsFire } = lore;
  let allies = 0;
  let fallen = 0;
  for (const { hostile, known } of others) {
    if (hostile) continue;
    if (known.fell > 0 && tick - known.fell < fear.fallenWithin) fallen += 1;
    // Nobody sees or hears one that is dead, so he is no ally near.
    if (!known.seen && !known.heard) continue;
    const x = known.place.x - own.position.x;
    const z = known.place.z - own.position.z;
    if (x * x + z * z <= near * near && isLevel(view, known.place)) allies += 1;
  }
  return clamp(
    fear.lostHealth * (1 - own.health) +
      fear.wound * own.wounds +
      fear.fallen * fallen +
      (allies === 0 ? fear.alone : 0) -
      fear.ally * allies +
      (fearsFire.fear > 0 && isSeenWithin(view, fearsFire.near) ? fearsFire.fear : 0),
  );
}

/**
 * Writes the unit vector away from the foes that it knows the place of, the nearer the more, and
 * returns whether there is any. Between two that cancel out it goes across the way from the nearer,
 * and of two as near from the one that comes first by its place.
 */
export function awayFrom({ others, own }: View, out: { x: number; z: number }): boolean {
  let any = false;
  let besideX = 1;
  let besideZ = 0;
  let nearest = Infinity;
  let atX = 0;
  let atZ = 0;
  out.x = 0;
  out.z = 0;
  for (const { hostile, known } of others) {
    if (!hostile || known.fell > 0 || known.sense === 'none') continue;
    any = true;
    const x = own.position.x - known.place.x;
    const z = own.position.z - known.place.z;
    const far = x * x + z * z;
    if (far === 0) continue;
    out.x += x / far;
    out.z += z / far;
    if (far > nearest) continue;
    if (far === nearest && (known.place.x - atX || known.place.z - atZ) >= 0) continue;
    nearest = far;
    atX = known.place.x;
    atZ = known.place.z;
    besideX = -z;
    besideZ = x;
  }
  if (out.x * out.x + out.z * out.z < CANCELS * CANCELS) {
    out.x = besideX;
    out.z = besideZ;
  }
  const length = Math.sqrt(out.x * out.x + out.z * out.z);
  out.x /= length;
  out.z /= length;
  return any;
}

// Scratch, made once so that a tick allocates nothing.
const away = { x: 0, z: 0 };

/** Whether a foe is upon it and there is no way out. */
export function isCornered(view: View): boolean {
  if (nearestFoe(view) >= view.lore.cornered || !awayFrom(view, away)) return false;
  for (const { cos, sin } of WAYS) {
    const x = away.x * cos - away.z * sin;
    const z = away.x * sin + away.z * cos;
    if (clearance(view, x, z, ROOM_TO_RUN) >= 1) return false;
  }
  return true;
}

/** Whether its fear passes its courage, and has grown since it last ran. */
export const isShaken = (view: View, { fledWith }: Mind): boolean =>
  view.fear > view.personality.courage && view.fear >= fledWith + MORE;

/** Whether it would flee and cannot: then it sells its life dearly. */
export const isAtBay = (view: View): boolean =>
  view.fear > view.personality.courage && isCornered(view);

/** Whether it has seen an ally begin a blow at its foe within so many ticks. */
function sawBlow({ others, tick }: View, { marks }: Mind, within: number): boolean {
  for (const { hostile, id } of others) {
    if (!hostile && tick - (marks[id]?.struckAt ?? -Infinity) < within) return true;
  }
  return false;
}

/**
 * Whether it holds back, for it has run and its fear has not gone. It does while others do the
 * fighting. When nobody has for a while it goes back, or the fight would never end.
 */
export const isWary = (view: View, mind: Mind): boolean =>
  mind.fledWith > 0 &&
  view.fear > view.personality.courage &&
  (view.tick < mind.fleesUntil + GATHERS || sawBlow(view, mind, GATHERS));

function markGround({ own, tick }: View, { fledPast }: Mind): void {
  fledPast.x = own.position.x;
  fledPast.z = own.position.z;
  fledPast.tick = tick;
}

/** It takes flight now. */
export function takeFlight(view: View, mind: Mind): void {
  mind.flees = true;
  mind.fleesUntil = view.tick + view.lore.fleesFor;
  mind.fledWith = view.fear;
  markGround(view, mind);
}

/** Whether it has hardly moved for a while, as in a corner, though its foe is not upon it. */
function isStuck(view: View, mind: Mind): boolean {
  const { own, tick } = view;
  const { fledPast } = mind;
  if (own.action === 'free' && tick - fledPast.tick < STUCK_AFTER) return false;
  const x = own.position.x - fledPast.x;
  const z = own.position.z - fledPast.z;
  const stuck = own.action === 'free' && x * x + z * z < GROUND * GROUND;
  markGround(view, mind);
  return stuck;
}

/**
 * Whether it runs on. A flight ends with its time, when it is cornered or when it gets no further.
 * Then it fights again. What frightened it on the way does not make it run anew.
 */
export function runsOn(view: View, mind: Mind): boolean {
  if (!mind.flees) return false;
  mind.fledWith = Math.max(mind.fledWith, view.fear);
  if (view.tick < mind.fleesUntil && !isCornered(view) && !isStuck(view, mind)) return true;
  mind.flees = false;
  return false;
}
