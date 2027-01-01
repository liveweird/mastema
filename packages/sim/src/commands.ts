// What a character is told to do. The player, a brain and the bot all act through these.
import { unitOf } from './angles';
import { ofCharacter } from './characters';
import type { RunningSim } from './sim';

export type Pace = 'sneak' | 'walk' | 'run';

/**
 * What a character wants. `move`, `aim` and `guard` hold until another of their kind replaces them.
 * `use`, `dodge`, `interact`, `throw` and `swap` ask once, and wait a little while the character is
 * busy.
 * `drop` waits for nothing. `character` is its id.
 */
export type Command =
  | {
      readonly kind: 'move';
      readonly character: number;
      /** The direction on the floor, of any length. 0, 0 stands. */
      readonly x: number;
      readonly z: number;
      readonly pace: Pace;
    }
  | {
      readonly kind: 'aim';
      readonly character: number;
      /** A point on the floor. */
      readonly x: number;
      readonly z: number;
    }
  | { readonly kind: 'guard'; readonly character: number; readonly up: boolean }
  | { readonly kind: 'use'; readonly character: number; readonly skill: string }
  | { readonly kind: 'dodge'; readonly character: number }
  /** To do with its hand what there is to do within its reach. */
  | { readonly kind: 'interact'; readonly character: number }
  /** To let the torch in its hand fall, or to throw it at the point it aims at. */
  | { readonly kind: 'drop' | 'throw'; readonly character: number }
  /** To put the torch in its hand away for what that hand holds otherwise, or to take it again. */
  | { readonly kind: 'swap'; readonly character: number };

/** Writes a command into its character's intent. It throws for a character who is not there. */
export function applyCommand(sim: RunningSim, command: Command): void {
  const { intent } = ofCharacter(sim.characters, command.character);
  switch (command.kind) {
    case 'move':
      intent.pace = command.pace;
      // JSON turns what is no number into null, which would replay as a direction.
      if (
        !Number.isFinite(command.x) ||
        !Number.isFinite(command.z) ||
        !unitOf(command.x, command.z, intent.move)
      ) {
        intent.move.x = 0;
        intent.move.z = 0;
      }
      break;
    case 'aim':
      // A point that is nowhere would turn the facing into no number.
      if (!Number.isFinite(command.x) || !Number.isFinite(command.z)) break;
      intent.aiming = true;
      intent.aim.x = command.x;
      intent.aim.z = command.z;
      break;
    case 'guard':
      intent.guard = command.up;
      break;
    case 'use':
    case 'dodge':
    case 'interact':
    case 'throw':
    case 'swap':
      intent.request = command.kind;
      intent.skill = command.kind === 'use' ? command.skill : '';
      intent.requestedAt = sim.tick;
      break;
    case 'drop':
      intent.drops = true;
      break;
  }
}
