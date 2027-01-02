// Where the eight feet of a spider are. A planted foot stays where it is on the floor, whatever the
// body does; a foot is moved only through the air. The legs step in two groups of four, in turn, by
// the way that the body has gone. It follows from its place, its heading and the count of ticks
// alone, and from where the feet were a tick before. No engine, so that tests run it in Node.
import { LEGS, type Leg } from './shape';

const PER_SECOND = 60;

/** Where a spider is, and where it looks: 0 towards +z, and a quarter turn more towards +x. */
export interface Place {
  x: number;
  z: number;
  heading: number;
}

export interface Foot {
  x: number;
  y: number;
  z: number;
  /** Where it was a tick before, for the picture between two ticks. */
  px: number;
  py: number;
  pz: number;
  /** The ticks that it has been in the air, or -1 while it is planted. */
  air: number;
  /** The ticks that this step takes. */
  takes: number;
  /** How high this step goes. */
  lift: number;
  fromX: number;
  fromZ: number;
  /** Where it is set down, beside its rest: for a shift of one that stands. */
  offX: number;
  offZ: number;
}

export interface Gait {
  readonly feet: readonly Foot[];
  readonly at: Place;
  readonly was: Place;
  /** How many full rounds of both groups it has walked. */
  phase: number;
  /** How far it goes and turns in a tick, smoothed. */
  vx: number;
  vz: number;
  turn: number;
  /** In metres a second, the turning counted in. */
  speed: number;
  /** The ticks since it last moved. */
  still: number;
}

/** Below this speed, in metres a second, it stands. */
const STANDING = 0.08;
/** A move of this many metres in a tick is no step: the feet are set anew. */
const LEAP = 0.6;
/** How far out the feet are on the whole: a turn counts as the way that they go round. */
const TURN_ARM = 0.7;
/** A planted foot further than this from its rest is moved, whatever the beat. */
const STRAY = 0.34;
/** One that stands moves a foot that is further than this from its rest. */
const UNTIDY = 0.07;
/** The ticks of a step of one that stands. */
const SETTLE = 12;
/** Standing this many ticks, it begins to shift a foot now and then, one in every so many. */
const RESTLESS = { after: 60, every: 88, takes: 20, lift: 0.07, reach: 0.09 } as const;

const clamp = (value: number, least: number, most: number): number =>
  Math.min(most, Math.max(least, value));

/** The metres gone in one round of both groups, at this speed in metres a second. */
export const roundOf = (speed: number): number => clamp(0.4 + 0.11 * speed, 0.45, 0.95);
/** The share of a round that a foot is on the floor. */
export const plantedShare = (speed: number): number =>
  clamp(0.62 - 0.046 * (speed - 1.5), 0.45, 0.62);
/** The ticks that a foot is in the air at this speed. */
export const stepTicks = (speed: number): number =>
  Math.round(
    clamp(((1 - plantedShare(speed)) * roundOf(speed) * PER_SECOND) / Math.max(0.1, speed), 5, 14),
  );

/** Writes where the foot of a leg rests when the spider is at `x`, `z` and looks that way. */
export function restOf(
  leg: Leg,
  x: number,
  z: number,
  heading: number,
  out: { x: number; z: number },
): void {
  const cos = Math.cos(heading);
  const sin = Math.sin(heading);
  out.x = x + leg.rest.x * cos + leg.rest.z * sin;
  out.z = z - leg.rest.x * sin + leg.rest.z * cos;
}

const spot = { x: 0, z: 0 };

function plant(gait: Gait): void {
  const { x, z, heading } = gait.at;
  for (let i = 0; i < LEGS.length; i++) {
    const foot = gait.feet[i];
    const leg = LEGS[i];
    if (!foot || !leg) continue;
    restOf(leg, x, z, heading, spot);
    foot.x = foot.px = foot.fromX = spot.x;
    foot.z = foot.pz = foot.fromZ = spot.z;
    foot.y = foot.py = 0;
    foot.air = -1;
    foot.offX = foot.offZ = 0;
  }
  Object.assign(gait.was, gait.at);
  gait.phase = 0;
  gait.vx = gait.vz = gait.turn = gait.speed = 0;
  // As one that has stood, so that the first move begins with a step.
  gait.still = 1;
}

export function createGait(at: Place): Gait {
  const gait: Gait = {
    feet: LEGS.map(() => ({
      x: 0,
      y: 0,
      z: 0,
      px: 0,
      py: 0,
      pz: 0,
      air: -1,
      takes: SETTLE,
      lift: 0,
      fromX: 0,
      fromZ: 0,
      offX: 0,
      offZ: 0,
    })),
    at: { ...at },
    was: { ...at },
    phase: 0,
    vx: 0,
    vz: 0,
    turn: 0,
    speed: 0,
    still: 0,
  };
  plant(gait);
  return gait;
}

/** The turn from one heading to another, the short way round. */
export function turnBetween(from: number, to: number): number {
  const by = (to - from) % (2 * Math.PI);
  if (by > Math.PI) return by - 2 * Math.PI;
  return by < -Math.PI ? by + 2 * Math.PI : by;
}

function lift(foot: Foot, takes: number, height: number, offX = 0, offZ = 0): void {
  if (foot.air >= 0) return;
  foot.air = 0;
  foot.takes = takes;
  foot.lift = height;
  foot.fromX = foot.x;
  foot.fromZ = foot.z;
  foot.offX = offX;
  foot.offZ = offZ;
}

/** A value from 0 to 1 that only the number decides. */
export function chanceOf(n: number): number {
  let t = (n + 0x6d2b79f5) >>> 0;
  t = Math.imul(t ^ (t >>> 15), 1 | t);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** Moves the feet that are in the air on by one tick, each towards where it will be wanted. */
function fly(gait: Gait): void {
  const { at, speed } = gait;
  const planted =
    speed > STANDING ? (plantedShare(speed) * roundOf(speed) * PER_SECOND) / speed : 0;
  for (let i = 0; i < LEGS.length; i++) {
    const foot = gait.feet[i];
    const leg = LEGS[i];
    if (!foot || !leg || foot.air < 0) continue;
    foot.air += 1;
    const share = Math.min(1, foot.air / foot.takes);
    // Where the body will be half way through the time that this foot then stays down.
    const ahead = foot.takes - foot.air + Math.min(24, planted / 2);
    const turn = clamp(gait.turn * ahead, -0.5, 0.5);
    let vx = gait.vx * ahead;
    let vz = gait.vz * ahead;
    const far = Math.hypot(vx, vz);
    if (far > 0.3) {
      vx *= 0.3 / far;
      vz *= 0.3 / far;
    }
    restOf(leg, at.x + vx, at.z + vz, at.heading + turn, spot);
    const eased = share * share * (3 - 2 * share);
    foot.x = foot.fromX + (spot.x + foot.offX - foot.fromX) * eased;
    foot.z = foot.fromZ + (spot.z + foot.offZ - foot.fromZ) * eased;
    foot.y = foot.lift * Math.sin(Math.PI * share);
    if (share < 1) continue;
    foot.y = 0;
    foot.air = -1;
  }
}

/** How far a foot is from its rest, as the spider is now. */
function strayOf(gait: Gait, i: number): number {
  const foot = gait.feet[i];
  const leg = LEGS[i];
  if (!foot || !leg) return 0;
  restOf(leg, gait.at.x, gait.at.z, gait.at.heading, spot);
  return Math.hypot(foot.x - spot.x - foot.offX, foot.z - spot.z - foot.offZ);
}

/** One that stands brings its feet under it, a group at a time, and shifts one now and then. */
function settle(gait: Gait, tick: number, busy: boolean): void {
  for (let i = 0; i < gait.feet.length; i++) if ((gait.feet[i]?.air ?? -1) >= 0) return;
  let worst = -1;
  let most = UNTIDY;
  for (let i = 0; i < LEGS.length; i++) {
    const stray = strayOf(gait, i);
    if (stray <= most) continue;
    most = stray;
    worst = i;
  }
  const group = LEGS[worst]?.group;
  if (group !== undefined) {
    for (let i = 0; i < LEGS.length; i++) {
      const foot = gait.feet[i];
      if (foot && LEGS[i]?.group === group && strayOf(gait, i) > UNTIDY / 2) {
        lift(foot, SETTLE, 0.06);
      }
    }
    return;
  }
  if (busy || gait.still < RESTLESS.after || tick % RESTLESS.every !== 0) return;
  const turn = tick / RESTLESS.every;
  const foot = gait.feet[Math.floor(chanceOf(turn) * LEGS.length)];
  const offX = (chanceOf(turn + 101) - 0.5) * RESTLESS.reach;
  const offZ = (chanceOf(turn + 211) - 0.5) * RESTLESS.reach;
  if (foot) lift(foot, RESTLESS.takes, RESTLESS.lift, offX, offZ);
}

/**
 * Moves the feet on by the tick that took the spider to `place`. One that is `busy`, as with a
 * strike, shifts no foot for the sake of it.
 */
export function stepGait(gait: Gait, place: Readonly<Place>, tick: number, busy = false): void {
  Object.assign(gait.was, gait.at);
  Object.assign(gait.at, place);
  for (let i = 0; i < gait.feet.length; i++) {
    const foot = gait.feet[i];
    if (!foot) continue;
    foot.px = foot.x;
    foot.py = foot.y;
    foot.pz = foot.z;
  }
  const dx = gait.at.x - gait.was.x;
  const dz = gait.at.z - gait.was.z;
  const by = turnBetween(gait.was.heading, gait.at.heading);
  if (Math.hypot(dx, dz) > LEAP) {
    plant(gait);
    return;
  }
  const gone = Math.hypot(dx, dz) + Math.abs(by) * TURN_ARM;
  const moving = gone * PER_SECOND > STANDING;
  const began = moving && gait.still > 0;
  const smooth = began ? 1 : 0.5;
  gait.vx += (dx - gait.vx) * smooth;
  gait.vz += (dz - gait.vz) * smooth;
  gait.turn += (by - gait.turn) * smooth;
  gait.speed = moving ? gone * PER_SECOND : 0;

  if (!moving) {
    gait.vx = gait.vz = gait.turn = 0;
    gait.still += 1;
    fly(gait);
    settle(gait, tick, busy);
    return;
  }
  gait.still = 0;
  const takes = stepTicks(gait.speed);
  const height = clamp(0.055 + 0.014 * gait.speed, 0.06, 0.13);
  const before = Math.floor(gait.phase * 2);
  if (began) gait.phase = Math.ceil(gait.phase * 2) / 2;
  else gait.phase += gone / roundOf(gait.speed);
  const beat = Math.floor(gait.phase * 2);
  if (began || beat !== before) {
    const group = beat % 2;
    for (let i = 0; i < LEGS.length; i++) {
      const foot = gait.feet[i];
      if (foot && LEGS[i]?.group === group) lift(foot, takes, height);
    }
  }
  for (let i = 0; i < LEGS.length; i++) {
    const foot = gait.feet[i];
    if (foot && foot.air < 0 && strayOf(gait, i) > STRAY) lift(foot, takes, height);
  }
  fly(gait);
}
