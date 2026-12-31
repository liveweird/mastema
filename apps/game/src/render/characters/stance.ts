// How a character drawn with shapes holds itself: where its weapon and shield are and how its body
// leans, for what it is doing and how far it has got. No engine here, so that tests run it in Node.
// Nothing here knows of commitment: it does not show on a body (docs/design/combat.md).
import type { Character } from '@mastema/contracts';
import type { Action } from '@mastema/sim';

import { breathOf } from './tired';

/** What a character is doing, as far as its stance goes. Times are in ticks. */
export interface Posed {
  /** A channel is an attack whose active part works time after time. */
  kind: Exclude<Action['kind'], 'channel' | 'fall'>;
  /** The skill of an attack. */
  skill: string | null;
  /** Since its attack, feint, stagger, guard or dodge began, and how long that still lasts. */
  elapsed: number;
  left: number;
  /** The length of each part of an attack. A dodge moves for `active` and then recovers. */
  windup: number;
  active: number;
  recovery: number;
  /** For a channelled skill, how long from one time that it works to the next; or 0. */
  every: number;
  /** Since it died. */
  fallen: number;
  /** How far the frame is into the next tick, from 0 to 1; 1 is the last tick itself. */
  part: number;
  /** Whether it is the player's own figure: some things show on no other. */
  own: boolean;
  /** Whether it goes low: free or with its guard up, at the pace of a sneak. */
  sneaking: boolean;
  /** Whether a hit on its guard would be parried. */
  parrying: boolean;
  /** Whether no hit lands on it, as it dodges. */
  invulnerable: boolean;
  /** Whether poison works in it: said of the player's own alone. */
  poisoned: boolean;
  /** Whether it burns. */
  alight: boolean;
  /** The way a dodge goes, as the body sees it: +x is its left, +z is ahead. */
  alongX: number;
  alongZ: number;
  /** The tick that the fight is at. */
  tick: number;
  /** Since a blow last met the guard it holds, or `null` if none has. */
  jarred: number | null;
  /** Whether a torch is in its hand, which puts its shield on its back. */
  torch: boolean;
  /** Whether what its hand is at is a door, a way out or its own weapon, which it works upright. */
  atDoor: boolean;
  /** Whether it drinks a potion, which it does upright too. */
  drinking: boolean;
  /** The id of the weapon that it holds, or `null` for its own. */
  wields: string | null;
  /** How much of being tired shows, from 0 to 1: an enemy's alone (tired.ts). */
  spent: number;
}

/**
 * A character that stands at the origin and faces +z, so its right is −x. Positions are in metres,
 * angles in degrees: a pitch below 0 lifts the front end, then a yaw turns it towards +x.
 */
export interface Stance {
  /** Where the hand holds the weapon, and the way the blade points from there. */
  handX: number;
  handY: number;
  handZ: number;
  pitch: number;
  yaw: number;
  /** The middle of the shield and the way it faces. */
  shieldX: number;
  shieldY: number;
  shieldZ: number;
  shieldPitch: number;
  shieldYaw: number;
  /** The whole body, tipped about its feet: forward above 0. */
  lean: number;
  /** The same, sideways: towards its left above 0. */
  roll: number;
  /** The whole body, lowered. Below 0 it is lifted. */
  sink: number;
  /** How brightly the weapon gleams, from 0 to 1. */
  gleam: number;
  /** How brightly the shield glints: the parry window, from 0 to 1. */
  glint: number;
  /** How pale the whole figure is: no hit lands on it, from 0 to 1. */
  ghost: number;
  /** How sickly the player's own figure is with poison, from 0 to 1. */
  pale: number;
}

/**
 * A stance as it differs from standing free. The hands are placed around the body: `turn` moves one
 * round it (below 0 towards the right and back), `reach` away from it in radii, `lift` up in
 * heights. The angles of blade and shield are what they are.
 */
interface Key {
  readonly turn: number;
  readonly reach: number;
  readonly lift: number;
  readonly pitch: number;
  readonly yaw: number;
  readonly shieldTurn: number;
  readonly shieldReach: number;
  readonly shieldLift: number;
  readonly shieldPitch: number;
  readonly shieldYaw: number;
  readonly lean: number;
  /** In heights. */
  readonly sink: number;
}

/** Standing free: the weapon up and out, so that the body hides it from fewer sides. */
const REST: Key = {
  turn: 0,
  reach: 0,
  lift: 0,
  pitch: -30,
  yaw: -25,
  shieldTurn: 0,
  shieldReach: 0,
  shieldLift: 0,
  shieldPitch: 0,
  shieldYaw: 20,
  lean: 0,
  sink: 0,
};

const key = (changes: Partial<Key>): Key => ({ ...REST, ...changes });

/** An attack goes from rest to `wound` in the windup, then to `struck` while it can hit. */
interface Motion {
  readonly wound: Key;
  readonly struck: Key;
}

/** A flat swing from the right round to the left. */
const SWEEP: Motion = {
  wound: key({
    turn: -55,
    reach: 0.7,
    lift: 0.14,
    pitch: -6,
    yaw: -125,
    shieldTurn: -25,
    shieldReach: 0.3,
    lean: -10,
  }),
  struck: key({
    turn: 135,
    reach: 1.1,
    lift: 0.04,
    pitch: 6,
    yaw: 70,
    shieldTurn: 55,
    shieldReach: -0.1,
    shieldYaw: 70,
    lean: 14,
  }),
};

/** The shield drawn back to the side, then driven out in front with the whole body. */
const BASH: Motion = {
  wound: key({
    turn: -30,
    pitch: -60,
    shieldTurn: 45,
    shieldReach: -0.1,
    shieldYaw: 60,
    lean: -16,
  }),
  struck: key({
    turn: -45,
    pitch: -15,
    yaw: -80,
    shieldTurn: -53,
    shieldReach: 2.3,
    shieldLift: 0.06,
    shieldYaw: 0,
    lean: 22,
  }),
};

/** High over the head, then down to the floor ahead. */
const CHOP: Motion = {
  wound: key({
    turn: 55,
    reach: -0.1,
    lift: 0.6,
    pitch: -112,
    yaw: 0,
    shieldTurn: 30,
    shieldLift: -0.08,
    shieldYaw: 50,
    lean: -16,
  }),
  struck: key({
    turn: 58,
    reach: 1.5,
    lift: -0.08,
    pitch: 27,
    yaw: 0,
    shieldTurn: 50,
    shieldLift: -0.1,
    shieldYaw: 60,
    lean: 28,
    sink: 0.08,
  }),
};

/** Drawn back along the side, then straight out. */
const THRUST: Motion = {
  wound: key({
    turn: -45,
    reach: 0.3,
    lift: 0.12,
    pitch: -4,
    yaw: 0,
    shieldTurn: -25,
    shieldReach: 0.4,
    lean: -12,
  }),
  struck: key({
    turn: 52,
    reach: 2.4,
    lift: 0.1,
    pitch: 0,
    yaw: 0,
    shieldTurn: 45,
    shieldYaw: 60,
    lean: 22,
  }),
};

/**
 * Down on the haunches, then flung forward. Drawn back, the blade lies nearly level, so that it
 * catches the light from above: raised high it showed its dark side. Its pitch makes up for the
 * lean, which tips it too.
 */
const LEAP: Motion = {
  wound: key({
    turn: -48,
    reach: 0.5,
    lift: 0.36,
    pitch: 9,
    yaw: 0,
    shieldTurn: -30,
    shieldReach: 0.5,
    shieldLift: -0.05,
    lean: -20,
    sink: 0.2,
  }),
  struck: key({
    turn: 52,
    reach: 2.8,
    lift: 0.04,
    pitch: 8,
    yaw: 0,
    shieldTurn: 60,
    shieldYaw: 80,
    lean: 38,
    sink: 0.04,
  }),
};

/** By the id of the skill. A model takes its clips from content/looks instead. */
export const MOTIONS: Readonly<Record<string, Motion>> = {
  cleave: SWEEP,
  'shield-bash': BASH,
  'overhead-smash': CHOP,
  'goblin-stab': THRUST,
  'goblin-lunge': LEAP,
  stab: THRUST,
  backstab: CHOP,
  'poisoned-blade': SWEEP,
  'quick-shot': THRUST,
  'aimed-shot': THRUST,
  kick: BASH,
  knife: THRUST,
  // The orcs' blows and Whirlwind borrow a motion above, and Backhand is too quick for a swing.
  // What harms nobody has none: it thrusts.
  'orc-hew': SWEEP,
  'orc-shield-punch': BASH,
  'brute-slam': CHOP,
  'brute-sweep': SWEEP,
  'brute-backhand': THRUST,
  whirlwind: SWEEP,
  chop: CHOP,
  sunder: CHOP,
  hamstring: SWEEP,
};

/** Reeling: thrown back, the weapon dropped low and wide. */
const REELING: Key = key({
  turn: -18,
  reach: 0.5,
  lift: -0.14,
  pitch: 48,
  yaw: -95,
  shieldTurn: 35,
  shieldLift: -0.14,
  shieldPitch: 30,
  shieldYaw: 65,
  lean: -28,
  sink: 0.05,
});

/** A blow pulled: the weapon jerked back in close. */
const PULLED: Key = key({ turn: 30, reach: -0.2, lift: 0.14, pitch: -80, yaw: -5, lean: -10 });

/** On his back, with weapon and shield flat beside him. */
const LYING: Key = key({
  turn: -62,
  reach: 0.2,
  pitch: -90,
  yaw: 0,
  shieldTurn: 82,
  shieldYaw: 0,
  lean: -90,
});

/** The shield out in front and tipped back, so that the camera above sees its face. */
const GUARD: Key = key({
  turn: -14,
  pitch: -55,
  yaw: -10,
  shieldTurn: -53,
  shieldReach: 0.2,
  shieldLift: 0.14,
  shieldPitch: -55,
  shieldYaw: 0,
  lean: 7,
  sink: 0.05,
});

/** The guard of a fresh raise: the shield thrust further out, and the weapon ready to answer. */
const PARRY: Key = key({
  turn: -30,
  reach: 0.3,
  lift: 0.12,
  pitch: -22,
  yaw: -48,
  shieldTurn: -53,
  shieldReach: 0.8,
  shieldLift: 0.2,
  shieldPitch: -62,
  shieldYaw: 0,
  lean: 12,
  sink: 0.05,
});

/** Gathered in while he dodges: weapon and shield close to the body. */
const DUCKED: Key = key({
  turn: -25,
  reach: -0.1,
  lift: -0.08,
  pitch: 10,
  yaw: -35,
  shieldTurn: -20,
  shieldLift: -0.04,
});

/** The guard is up after these many ticks: most of the way on the first. */
export const GUARD_SET = 3;
/** A dodge goes down over these many ticks. */
const DUCKING = 4;
/** How far a dodge tips the body, in degrees, and lowers it, in heights. */
const DODGE_TILT = 36;
const DODGE_SINK = 0.22;

/** How long a body takes to fall, in ticks. */
export const FALL_TICKS = 24;
/** A stagger and a feint set in over these many ticks, and a stagger wears off over the last. */
const ONSET = 4;
const WEARING_OFF = 10;
/** The share of a recovery for which the blow is held before he draws back. */
const HELD = 0.35;
/** The weapon gleams on for these many ticks of the recovery, fading. */
const AFTERGLOW = 4;

export const createStance = (): Stance => ({
  handX: 0,
  handY: 0,
  handZ: 0,
  pitch: 0,
  yaw: 0,
  shieldX: 0,
  shieldY: 0,
  shieldZ: 0,
  shieldPitch: 0,
  shieldYaw: 0,
  lean: 0,
  roll: 0,
  sink: 0,
  gleam: 0,
  glint: 0,
  ghost: 0,
  pale: 0,
});

/** The length of a blade, in metres. */
export const bladeLength = ({ height }: Character): number => height * 0.65;

/** The middle of the blade, which runs from the hand the way it points. */
export function bladeMiddle(
  character: Character,
  { handX, handY, handZ, pitch, yaw }: Stance,
  out: { x: number; y: number; z: number },
): { x: number; y: number; z: number } {
  const half = bladeLength(character) / 2;
  const up = (pitch * Math.PI) / 180;
  const round = (yaw * Math.PI) / 180;
  out.x = handX + half * Math.cos(up) * Math.sin(round);
  out.y = handY - half * Math.sin(up);
  out.z = handZ + half * Math.cos(up) * Math.cos(round);
  return out;
}

export const clamp = (value: number): number => Math.min(1, Math.max(0, value));
export const mix = (a: number, b: number, share: number): number => a + (b - a) * share;
/** Quick away and slow to arrive: a weapon raised and then held. */
export const settle = (share: number): number => 1 - (1 - share) * (1 - share);
export const smooth = (share: number): number => share * share * (3 - 2 * share);

/** The stance `share` of the way from one key to another, written into `out`. */
function between(
  { radius, height }: Character,
  from: Key,
  to: Key,
  share: number,
  out: Stance,
): void {
  // Where the two hands are when standing free, taken round the body.
  const handX = -(radius + 0.12);
  const handZ = radius * 0.4;
  const shieldX = radius * 1.15 + 0.08;
  const shieldZ = radius;

  const angle = Math.atan2(handX, handZ) + (mix(from.turn, to.turn, share) * Math.PI) / 180;
  const far = Math.hypot(handX, handZ) + mix(from.reach, to.reach, share) * radius;
  out.handX = far * Math.sin(angle);
  out.handY = height * (0.45 + mix(from.lift, to.lift, share));
  out.handZ = far * Math.cos(angle);
  out.pitch = mix(from.pitch, to.pitch, share);
  out.yaw = mix(from.yaw, to.yaw, share);

  const shieldAngle =
    Math.atan2(shieldX, shieldZ) + (mix(from.shieldTurn, to.shieldTurn, share) * Math.PI) / 180;
  const shieldFar =
    Math.hypot(shieldX, shieldZ) + mix(from.shieldReach, to.shieldReach, share) * radius;
  out.shieldX = shieldFar * Math.sin(shieldAngle);
  out.shieldY = height * (0.52 + mix(from.shieldLift, to.shieldLift, share));
  out.shieldZ = shieldFar * Math.cos(shieldAngle);
  out.shieldPitch = mix(from.shieldPitch, to.shieldPitch, share);
  out.shieldYaw = mix(from.shieldYaw, to.shieldYaw, share);

  out.lean = mix(from.lean, to.lean, share);
  out.sink = mix(from.sink, to.sink, share) * height;
}

function attackStance(character: Character, doing: Posed, out: Stance): void {
  const blow = MOTIONS[doing.skill ?? ''];
  const motion = blow ?? THRUST;
  const { windup, active, recovery } = doing;
  // Between ticks he is drawn between what he was and what he is.
  const at = Math.max(0, doing.elapsed - 1 + doing.part);
  // The blow sets out on the last tick of the windup, so that the first tick that can hit already
  // shows part of it.
  const struck = at - (windup - 1);
  if (struck <= 0) {
    between(character, REST, motion.wound, settle(at / (windup - 1)), out);
    return;
  }
  if (struck <= active) {
    between(character, motion.wound, motion.struck, settle(struck / active), out);
    // Only what can hit gleams.
    out.gleam = blow ? clamp(struck) : 0;
    return;
  }
  const after = struck - active;
  const back = clamp((after / recovery - HELD) / (1 - HELD));
  between(character, motion.struck, REST, smooth(back), out);
  out.gleam = blow ? clamp(1 - after / AFTERGLOW) : 0;
}

function guardStance(character: Character, doing: Posed, out: Stance): void {
  const share = settle(clamp((doing.elapsed + doing.part) / GUARD_SET));
  // Only the player is shown his window: an enemy's parry is not announced.
  const parry = doing.own && doing.parrying;
  between(character, REST, parry ? PARRY : GUARD, share, out);
  out.glint = parry ? 1 : 0;
}

/** Low and tipped the way he goes, and up again over the recovery. */
function dodgeStance(character: Character, doing: Posed, out: Stance): void {
  const at = doing.elapsed + doing.part;
  const down = settle(clamp(at / DUCKING));
  const share = down * (1 - smooth(clamp((at - doing.active) / doing.recovery)));
  between(character, REST, DUCKED, share, out);
  out.lean = doing.alongZ * DODGE_TILT * share;
  out.roll = doing.alongX * DODGE_TILT * share;
  out.sink = character.height * DODGE_SINK * share;
  out.ghost = doing.own && doing.invulnerable ? 1 : 0;
}

/** The shield hung on his back, out of the way of the hand that holds the torch. */
function sling({ radius, height }: Character, out: Stance): void {
  out.shieldX = 0;
  out.shieldY = height * 0.55;
  out.shieldZ = -(radius + 0.06);
  out.shieldPitch = 0;
  out.shieldYaw = 180;
}

/**
 * How the stoop of one who is tired differs from his stance: forward by `lean` degrees and down by
 * `sink` heights, both more as he breathes out, by `heave` and `drop`. His hands go down by heights
 * too, and the point of his blade by `pitch` degrees, but not into the floor: it has still to be
 * seen. A guard stays where it is.
 */
const SLUMP = {
  lean: 22,
  heave: 7,
  sink: 0.07,
  drop: 0.035,
  hand: 0.12,
  shield: 0.1,
  pitch: 12,
} as const;

function slump({ height }: Character, doing: Posed, out: Stance): void {
  const share = doing.spent;
  const breath = breathOf(doing.tick, doing.part);
  out.lean += (SLUMP.lean - SLUMP.heave * breath) * share;
  out.sink += (SLUMP.sink - SLUMP.drop * breath) * height * share;
  if (doing.kind === 'guard') return;
  out.handY -= SLUMP.hand * height * share;
  out.shieldY -= SLUMP.shield * height * share;
  out.pitch += SLUMP.pitch * share;
}

/** The stance of a character for what it is doing, written into `out`. */
export function stanceOf(character: Character, doing: Posed, out: Stance): Stance {
  out.gleam = 0;
  out.glint = 0;
  out.ghost = 0;
  out.pale = doing.own && doing.poisoned && doing.kind !== 'dead' ? 1 : 0;
  out.roll = 0;
  const at = Math.max(0, doing.elapsed - 1 + doing.part);
  switch (doing.kind) {
    case 'free':
      between(character, REST, REST, 0, out);
      break;
    case 'attack':
      attackStance(character, doing, out);
      // An enemy's blade never gleams: it would show in the dark.
      if (!doing.own) out.gleam = 0;
      break;
    case 'guard':
      guardStance(character, doing, out);
      break;
    case 'dodge':
      dodgeStance(character, doing, out);
      break;
    case 'interact': {
      // He ducks for what lies low or stands on the floor. A door or a grate he works upright, and
      // upright he drinks and changes his weapon.
      const share = clamp((at + 1) / ONSET) * clamp((doing.left + 1 - doing.part) / ONSET);
      between(character, REST, doing.atDoor || doing.drinking ? REST : DUCKED, share, out);
      break;
    }
    case 'feint': {
      const share = clamp((at + 1) / ONSET) * clamp((doing.left + 1 - doing.part) / ONSET);
      between(character, REST, PULLED, share, out);
      break;
    }
    case 'stagger': {
      const share = clamp((at + 1) / ONSET) * clamp((doing.left + 1 - doing.part) / WEARING_OFF);
      between(character, REST, REELING, settle(share), out);
      // He sways.
      out.lean += Math.sin(at * 0.45) * 5 * share;
      break;
    }
    case 'dead': {
      const fallen = clamp((doing.fallen - 1 + doing.part) / (FALL_TICKS - 1));
      // Slowly at first, then all at once.
      const share = fallen * fallen;
      between(character, REELING, LYING, share, out);
      // Lifted by his radius as he goes down, so that he lies on the floor and not half in it.
      out.sink = mix(out.sink, -character.radius, share);
      break;
    }
  }
  if (doing.spent > 0) slump(character, doing, out);
  if (doing.torch && character.shield) sling(character, out);
  return out;
}

/** How much more the player's weapon gives off while it can hit. */
const GLEAM = 1.6;

/**
 * What a weapon gives off that gleams this much, for one that gives off `glow` at rest. One that
 * gives off nothing never does: an enemy's would show in the dark.
 */
export function glowOf(glow: number, gleam: number): number {
  return glow > 0 ? glow + gleam * GLEAM : 0;
}
