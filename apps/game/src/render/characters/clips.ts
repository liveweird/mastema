// Which clip of a model shows what a character is doing, and at what time of the clip. The clip never
// plays by itself: its time follows the ticks of the simulation, so that a blow falls in the picture
// on the tick on which it can hit. No engine here, so that tests run it in Node.
import type { Look, Part, Strike } from '@mastema/contracts';
import { TICKS_PER_SECOND } from '@mastema/sim';

import type { Gait } from './gait';
import { clamp, GUARD_SET, mix, type Posed, settle } from './stance';

/** What a model shows at one moment. */
export interface Shown {
  clip: string;
  /** The time in that clip, in seconds. */
  time: number;
  /** Whether the legs walk while the rest does something else. */
  legsWalk: boolean;
}

export const createShown = (): Shown => ({ clip: '', time: 0, legsWalk: false });

/** The weapon leaves the drawn-back pose this many ticks before it can hit. */
const RELEASE = 3;

/**
 * The clip time of an attack. It is drawn back early and held, so that the windup can be read, and
 * reaches the contact on the first tick that can hit. It knows nothing of commitment. A channel goes
 * from the contact through once for each time that it works.
 */
export function strikeTime(
  { drawn, contact, through, end }: Pick<Strike, 'drawn' | 'contact' | 'through' | 'end'>,
  {
    windup,
    active,
    recovery,
    every,
    elapsed,
    part,
  }: Pick<Posed, 'windup' | 'active' | 'recovery' | 'every' | 'elapsed' | 'part'>,
): number {
  // Between ticks it is drawn between what it was and what it is.
  const at = Math.max(0, elapsed - 1 + part);
  const release = Math.max(1, windup - RELEASE);
  if (at <= release) return drawn * settle(at / release);
  if (at <= windup) return mix(drawn, contact, (at - release) / (windup - release));
  const last = windup + active - 1;
  const working = Math.min(at, last) - windup;
  const share = every > 0 ? (working % every) / every : working / Math.max(1, active - 1);
  const reached = mix(contact, through, share);
  if (at <= last) return reached;
  return mix(reached, end, clamp((at - last) / recovery));
}

/** A part of a clip, `share` of the way through. */
function showPart({ clip, from, to }: Part, share: number, out: Shown): void {
  out.clip = clip;
  out.time = mix(from, to, clamp(share));
}

/** A part of a clip at its own speed, `ticks` after it began. The end is held. */
function playPart(part: Part, ticks: number, out: Shown): void {
  showPart(part, ticks / TICKS_PER_SECOND / (part.to - part.from), out);
}

function showGuard({ clips }: Look, doing: Posed, out: Shown): void {
  // Only the player is shown his window: an enemy's parry is not announced.
  const raised = doing.own && doing.parrying ? clips.parry : clips.guard;
  if (doing.jarred === null) showPart(raised, (doing.elapsed + doing.part) / GUARD_SET, out);
  else playPart(clips.jarred, doing.jarred + doing.part, out);
}

/** The part of a clip that shows a work of the hand. */
function handPart({ clips }: Look, { atDoor, drinking }: Posed): Part {
  // One who never drinks has no clip for it.
  if (drinking) return clips.drink ?? clips.pickUp;
  return atDoor ? clips.interact : clips.pickUp;
}

function dodgeOf({ clips: { dodge } }: Look, { alongX, alongZ }: Posed): Part {
  if (Math.abs(alongZ) >= Math.abs(alongX)) return alongZ > 0 ? dodge.ahead : dodge.back;
  return alongX > 0 ? dodge.left : dodge.right;
}

function strikeOf({ id, strikes }: Look, skill: string | null): Strike {
  for (let i = 0; i < strikes.length; i++) {
    const strike = strikes[i];
    if (strike?.skill === skill) return strike;
  }
  throw new Error(`The look of '${id}' has no clip for the skill '${String(skill)}'`);
}

/** What a model shows of a character, for what it is doing and how it walks, written into `out`. */
export function shownOf(look: Look, doing: Posed, gait: Gait, out: Shown): Shown {
  const { clips } = look;
  out.legsWalk = false;
  const at = Math.max(0, doing.elapsed - 1 + doing.part);
  switch (doing.kind) {
    case 'free':
      if (gait.stride) {
        out.clip = gait.stride.clip;
        out.time = gait.time;
      } else {
        out.clip = clips.idle.clip;
        out.time =
          (Math.max(0, doing.tick - 1 + doing.part) / TICKS_PER_SECOND) % clips.idle.seconds;
      }
      break;
    case 'attack': {
      const strike = strikeOf(look, doing.skill);
      // The last tick that can hit, after which a recovery may have a clip of its own.
      const last = doing.windup + doing.active - 1;
      if (strike.recovery && at > last) {
        showPart(strike.recovery, (at - last) / doing.recovery, out);
      } else {
        out.clip = strike.clip;
        out.time = strikeTime(strike, doing);
      }
      // While it can hit, a leap may carry it. That is no walk.
      const striking = doing.elapsed >= doing.windup && doing.elapsed < doing.windup + doing.active;
      // The skirmisher can keep moving through his short jab.
      out.legsWalk = gait.stride !== null && (!striking || strike.skill === 'goblin-stab');
      break;
    }
    case 'guard':
      showGuard(look, doing, out);
      out.legsWalk = gait.stride !== null;
      break;
    case 'dodge':
      showPart(dodgeOf(look, doing), (doing.elapsed + doing.part) / doing.active, out);
      break;
    case 'interact':
      showPart(handPart(look, doing), at / (doing.elapsed + doing.left), out);
      break;
    case 'feint':
      showPart(clips.feint, (at + 1) / (doing.elapsed + doing.left), out);
      break;
    case 'stagger': {
      const lasts = doing.elapsed + doing.left;
      const short = lasts / TICKS_PER_SECOND <= clips.flinch.to;
      showPart(short ? clips.flinch : clips.reel, at / lasts, out);
      break;
    }
    case 'dead':
      playPart(clips.death, Math.max(0, doing.fallen - 1 + doing.part), out);
      break;
  }
  return out;
}
