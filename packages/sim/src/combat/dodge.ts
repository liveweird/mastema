// The dodge: a quick move with a time in which no hit lands. docs/design/combat.md says the same in
// words. Whether one can start, and what it costs, actions.ts decides.
import { ofCharacter, type SimCharacter } from '../characters';
import type { RunningSim, Sim } from '../sim';
import { secondsToTicks } from '../time';
import type { Fighter } from './actions';

/** What a dodge keeps beyond the ticks of the action. Plain data, for the hash walks it. */
export interface DodgeState {
  /** The unit vector along which it goes, fixed when it starts. */
  x: number;
  z: number;
  /** The first tick on which a hit lands again. */
  vulnerableAt: number;
}

export function createDodge(): DodgeState {
  return { x: 0, z: 0, vulnerableAt: 0 };
}

/**
 * Makes a free fighter dodge from this tick on: the way it wants to move, or backwards when it
 * stands. Its movement is the active part and the rest is recovery.
 */
export function beginDodge(character: SimCharacter, fighter: Fighter, tick: number): void {
  const { duration, invulnerable, recovery } = character.stats.dodge;
  const { move } = character.intent;
  const standing = move.x === 0 && move.z === 0;
  fighter.action = 'dodge';
  fighter.since = tick;
  fighter.activeAt = tick;
  fighter.recoversAt = tick + secondsToTicks(duration);
  fighter.until = fighter.recoversAt + secondsToTicks(recovery);
  fighter.dodge.x = standing ? -character.facing.x : move.x;
  fighter.dodge.z = standing ? -character.facing.z : move.z;
  fighter.dodge.vulnerableAt = tick + secondsToTicks(invulnerable);
}

/** Whether no hit lands on this fighter on this tick. */
export function invulnerable(fighter: Fighter, tick: number): boolean {
  return fighter.action === 'dodge' && tick < fighter.dodge.vulnerableAt;
}

/** Writes into `out` the move that a dodge makes on this tick; false when it makes none. */
export function dodgeMove(
  { stats }: SimCharacter,
  fighter: Fighter,
  tick: number,
  out: { x: number; z: number },
): boolean {
  if (fighter.action !== 'dodge' || tick >= fighter.recoversAt) return false;
  const along = stats.dodge.distance / (fighter.recoversAt - fighter.since);
  out.x = fighter.dodge.x * along;
  out.z = fighter.dodge.z * along;
  return true;
}

/** A dodge that is running, for the picture and the overlay. */
export interface Dodge {
  readonly direction: { readonly x: number; readonly z: number };
  /** Ticks since it started. */
  readonly elapsed: number;
  /** The share of its movement that has been made, up to 1. */
  readonly progress: number;
  /** Whether no hit lands on it. */
  readonly invulnerable: boolean;
  /** How long it moves, how long from its start no hit lands, and how long it then recovers. */
  readonly ticks: {
    readonly move: number;
    readonly invulnerable: number;
    readonly recovery: number;
  };
}

type Writable<T> = { -readonly [K in keyof T]: T[K] };

const emptyDodge = (): Dodge => ({
  direction: { x: 0, z: 0 },
  elapsed: 0,
  progress: 0,
  invulnerable: false,
  ticks: { move: 0, invulnerable: 0, recovery: 0 },
});

/**
 * The dodge of a character after the last tick, or `null` when it is not dodging. It writes into
 * `out`, if given, so that one who asks on every frame allocates nothing.
 */
export function dodgeOf(sim: Sim, character: number, out?: Dodge): Dodge | null {
  const running = sim as RunningSim;
  const fighter = ofCharacter(running.combat, character);
  if (fighter.action !== 'dodge') return null;
  const found = (out ?? emptyDodge()) as Writable<Dodge>;
  const direction = found.direction as Writable<Dodge['direction']>;
  const ticks = found.ticks as Writable<Dodge['ticks']>;
  const { x, z, vulnerableAt } = fighter.dodge;
  direction.x = x;
  direction.z = z;
  ticks.move = fighter.recoversAt - fighter.since;
  ticks.invulnerable = vulnerableAt - fighter.since;
  ticks.recovery = fighter.until - fighter.recoversAt;
  found.elapsed = running.tick - fighter.since;
  found.progress = Math.min(1, (found.elapsed + 1) / ticks.move);
  found.invulnerable = invulnerable(fighter, running.tick);
  return found;
}
