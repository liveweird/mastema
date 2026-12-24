// The guard: one button. A press raises it at once, a hold blocks, and the first ticks of a raise
// that was earned parry. docs/design/combat.md says the same in words.
import { ofCharacter } from '../characters';
import type { RunningSim, Sim, SimRules } from '../sim';
import { secondsToTicks } from '../time';

/** What one character's guard has got to. Plain data, for the hash walks it. */
export interface GuardState {
  up: boolean;
  /** The tick on which it was raised. */
  since: number;
  /** The first tick after its parry window; 0 when this raise opened none. */
  parriesUntil: number;
  /** From this tick on it has been down long enough for a raise to open a window. */
  armedAt: number;
  /** Whether it was wanted on the last tick: it is a new press that feints or parries. */
  held: boolean;
  /** The last tick on which the newest press can still open a window; -1 when it cannot. */
  freshUntil: number;
}

export function createGuard(): GuardState {
  return { up: false, since: 0, parriesUntil: 0, armedAt: 0, held: false, freshUntil: -1 };
}

/** Takes what is wanted on this tick, and says whether the button has just gone down. */
export function pressed(guard: GuardState, wanted: boolean): boolean {
  const press = wanted && !guard.held;
  guard.held = wanted;
  return press;
}

/**
 * A press that did not go on a feint. For as long as a request waits, a raise that follows from it
 * still counts as raised by it. A guard that comes up from a longer hold only blocks.
 */
export function keepPress(guard: GuardState, tick: number, { combat }: SimRules): void {
  guard.freshUntil = tick + secondsToTicks(combat.buffer);
}

export function spendPress(guard: GuardState): void {
  guard.freshUntil = -1;
}

/** Whether the guard is up and has not yet been up for its least time. */
export function locked(guard: GuardState, tick: number, { combat }: SimRules): boolean {
  return guard.up && tick < guard.since + secondsToTicks(combat.guard.atLeast);
}

/** Takes the guard down. `from` is the first tick on which it is down. */
export function lowerGuard(guard: GuardState, from: number, { combat }: SimRules): void {
  if (!guard.up) return;
  guard.up = false;
  guard.parriesUntil = 0;
  guard.armedAt = from + secondsToTicks(combat.parry.rearm);
}

function raise(guard: GuardState, tick: number, { combat }: SimRules): void {
  const parries = tick <= guard.freshUntil && tick >= guard.armedAt;
  guard.up = true;
  guard.since = tick;
  guard.parriesUntil = parries ? tick + secondsToTicks(combat.parry.window) : 0;
  spendPress(guard);
}

/**
 * Lowers a guard that is no longer wanted, or raises the wanted guard of one who is free. It comes
 * after what was asked for has been begun.
 */
export function stepGuard(guard: GuardState, free: boolean, tick: number, rules: SimRules): void {
  if (guard.up) {
    if (!guard.held && !locked(guard, tick, rules)) lowerGuard(guard, tick, rules);
  } else if (guard.held && free) {
    raise(guard, tick, rules);
  }
}

/** Whether a hit on this tick, from where the guard covers, is parried. */
export function parrying(guard: GuardState, tick: number): boolean {
  return guard.up && tick < guard.parriesUntil;
}

/** A guard that is up, for the picture and the overlay. */
export interface Guard {
  /** Ticks since it was raised. */
  readonly elapsed: number;
  /** Whether its parry window is open. */
  readonly parrying: boolean;
}

/**
 * The guard of a character after the last tick, or `null` when it is down. It writes into `out`, if
 * given, so that one who asks on every frame allocates nothing.
 */
export function guardOf(
  sim: Sim,
  character: number,
  out: { -readonly [K in keyof Guard]: Guard[K] } = { elapsed: 0, parrying: false },
): Guard | null {
  const running = sim as RunningSim;
  const { guard } = ofCharacter(running.combat, character);
  if (!guard.up) return null;
  out.elapsed = running.tick - guard.since;
  out.parrying = parrying(guard, running.tick);
  return out;
}
