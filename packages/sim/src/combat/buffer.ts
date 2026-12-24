// A skill or a dodge that cannot start yet waits, one at a time and the newest only, in the intent of
// its character. It is inside the simulation, so that a replay and a brain get the same help as the
// player. Only being busy makes it wait: a refusal ends it.
import type { Intent } from '../characters';
import type { SimRules } from '../sim';
import { secondsToTicks } from '../time';

/** What was asked for has been begun or refused, or has waited too long. */
export function forget(intent: Intent): void {
  intent.request = 'none';
  intent.skill = '';
}

/** Drops what has waited longer than the buffer. */
export function expire(intent: Intent, tick: number, { combat }: SimRules): void {
  if (tick - intent.requestedAt > secondsToTicks(combat.buffer)) forget(intent);
}
