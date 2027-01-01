// The characters of a run: what each is made from, and what the simulation keeps about it.
import type { Character, Personality, Skill, Spawn } from '@mastema/contracts';

import { cosDegrees, sinDegrees } from './angles';
import type { Pace } from './commands';
import type { Point } from './world-query';

/**
 * A character as a run takes it: a run without any fire leaves `fearsFire` out, and then it has no
 * fear of one.
 */
export type Stats = Omit<Character, 'fearsFire'> & Partial<Pick<Character, 'fearsFire'>>;

/** A character to put into a new simulation. */
export interface CharacterSpawn {
  readonly character: Stats;
  /** The skills that the character names. */
  readonly skills: readonly Skill[];
  /** What a brain fights by, for this character. */
  readonly personality: Personality;
  readonly control: Spawn['control'];
  /** Where its feet are. */
  readonly position: Point;
  /** In degrees seen from above, as content states it: 0 along +x, 90 along +z. */
  readonly facing: number;
  /**
   * The ids of the items that it starts with. A run of the game gives them to the player alone, and
   * only where its level says so (`carries` of content/levels/).
   */
  readonly carries?: readonly string[];
}

/** What a character wants, as its commands last said. */
export interface Intent {
  /** A unit vector, or 0, 0 to stand. */
  readonly move: { x: number; z: number };
  pace: Pace;
  /** Whether it has been told where to aim. Until then it keeps its facing. */
  aiming: boolean;
  /** The point on the floor that it turns to. */
  readonly aim: { x: number; z: number };
  /** Whether it wants its guard up. */
  guard: boolean;
  /** What is asked for and not yet begun: one at a time, the newest. */
  request: 'none' | 'use' | 'dodge' | 'interact' | 'throw' | 'swap';
  /** The skill asked for, when `request` is `use`. */
  skill: string;
  /** The tick on which it was asked for. */
  requestedAt: number;
  /** Whether it lets go of what it carries, on this tick. */
  drops: boolean;
}

/** A character in a running simulation. Only `step` changes it, in place. */
export interface SimCharacter {
  /** Its place in the list of spawns, and in `sim.characters`. */
  readonly id: number;
  /** What content states of it: its own copy, made at spawn and never changed. */
  readonly base: Readonly<Stats>;
  /** Its numbers now: `base` and what its effects make of it. Every rule reads these. */
  readonly stats: Readonly<Stats>;
  /** Multiplies the windup of its skills, by its effects. */
  readonly windupFactor: number;
  /** Whether no effect on it forbids a dodge. */
  readonly canDodge: boolean;
  readonly skills: readonly Skill[];
  readonly personality: Personality;
  readonly control: Spawn['control'];
  /** Where its feet are. */
  readonly position: Point;
  /** A unit vector on the floor. */
  readonly facing: { readonly x: number; readonly z: number };
  readonly intent: Readonly<Intent>;
  /** How far the loudest thing it did this tick carries, in metres. */
  readonly noise: number;
  /** The dead stay where they fell. They do not move and are not in anyone's way. */
  readonly dead: boolean;
}

/** A character as the simulation itself sees it: what `step` may change. */
export interface RunningCharacter extends SimCharacter {
  readonly stats: Stats;
  windupFactor: number;
  canDodge: boolean;
  /** Those of the weapon in its hand: `arms.ts` alone changes them, each at its place. */
  readonly skills: Skill[];
  readonly position: { x: number; y: number; z: number };
  readonly facing: { x: number; z: number };
  readonly intent: Intent;
  noise: number;
  dead: boolean;
}

/** A copy of plain data, so that nothing outside can change what a run holds. */
export function copyOf<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export function createCharacter(spawn: CharacterSpawn, id: number): RunningCharacter {
  const { x, y, z } = spawn.position;
  return {
    id,
    base: copyOf(spawn.character),
    stats: copyOf(spawn.character),
    windupFactor: 1,
    canDodge: true,
    skills: copyOf([...spawn.skills]),
    personality: copyOf(spawn.personality),
    control: spawn.control,
    position: { x, y, z },
    facing: { x: cosDegrees(spawn.facing), z: sinDegrees(spawn.facing) },
    intent: {
      move: { x: 0, z: 0 },
      pace: 'walk',
      aiming: false,
      aim: { x: 0, z: 0 },
      guard: false,
      request: 'none',
      skill: '',
      requestedAt: 0,
      drops: false,
    },
    noise: 0,
    dead: false,
  };
}

/** What a list that goes by character holds for one of them. It throws for one who is not there. */
export function ofCharacter<T>(list: readonly T[], id: number): T {
  const found = list[id];
  if (found === undefined) throw new Error(`There is no character ${String(id)}`);
  return found;
}

/** Where a character is now, as an event keeps it. */
export function placeOf({ position: { x, y, z } }: SimCharacter): Point {
  return { x, y, z };
}

const isAlive = ({ dead }: SimCharacter): boolean => !dead;

/** Whether two sides still have someone alive. */
export function contested(
  characters: readonly SimCharacter[],
  lives: (character: SimCharacter) => boolean = isAlive,
): boolean {
  let side: Character['side'] | null = null;
  for (const character of characters) {
    if (!lives(character)) continue;
    if (side !== null && side !== character.stats.side) return true;
    side = character.stats.side;
  }
  return false;
}
