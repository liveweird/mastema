// Scenes for the tests of the senses: who stands where, and how to look inside.
import type { Character, Personality, RoomArea, RoomDoorway } from '@mastema/contracts';

import {
  type CharacterSpawn,
  createSim,
  describeSenses,
  type IWorldQuery,
  type LightPlacement,
  type Sim,
} from '../../src';
import { stepSenses } from '../../src/senses';
import type { RunningSim } from '../../src/sim';
import { GOBLIN, open, RULES, source, spawn, WARRIOR } from '../fixtures';

/** A personality whose brain learns of things `seconds` late. */
export function utility(seconds: number): Personality {
  return {
    id: 'test',
    brain: 'utility',
    weights: {
      approach: 1,
      circle: 1,
      retreat: 1,
      attack: 1,
      heavyAttack: 1,
      interrupt: 1,
      feint: 1,
      block: 1,
      dodge: 1,
      flee: 0,
      call: 0,
      snuff: 0,
      treat: 0,
      buff: 0,
      fetch: 0,
    },
    reaction: seconds,
    decideEvery: 0.2,
    randomness: 0.1,
    parryShare: 0.2,
    timingError: 0.05,
    lapses: 0.1,
    courage: 0.4,
    keepDistance: 1.6,
    roams: false,
    waitsTurn: 0,
    emboldened: 0,
    flanks: 0,
  };
}

export interface Scene {
  readonly world?: IWorldQuery;
  readonly lights?: readonly LightPlacement[];
  readonly characters?: readonly CharacterSpawn[];
  readonly areas?: readonly RoomArea[];
  readonly doorways?: readonly RoomDoorway[];
}

/**
 * Two areas that meet at `x`, and one doorway between them at z = 0, with a door that is open or
 * shut. So a sound between two points on the line z = 0 goes as far as they are apart, and farther by
 * the muffle of a shut door.
 */
export function split(x: number, door: 'open' | 'shut'): Pick<Scene, 'areas' | 'doorways'> {
  const half = (centre: number): RoomArea => ({
    centre: { x: centre, y: 1.5, z: 0 },
    size: { x: 100, y: 5, z: 100 },
  });
  return {
    areas: [half(x - 50), half(x + 50)],
    doorways: [
      { centre: { x, y: 1.35, z: 0 }, size: { x: 0.3, y: 3.3, z: 2 }, between: [0, 1], door },
    ],
  };
}

/** The Warrior at the origin facing +x and a goblin 3 m ahead, facing him, in the dark. */
export function sceneOf({ world = open, lights = [], characters, ...rooms }: Scene = {}): Sim {
  return createSim({
    ...rooms,
    seed: 1,
    world,
    lights,
    rules: RULES,
    characters: characters ?? [spawn(WARRIOR, 0, 0, 0), spawn(GOBLIN, 3, 0, 180, 'brain')],
  });
}

/** A steady light 1 m over the middle of one who stands at x, z: the level there is 0.98 of it. */
export function lightOver(x: number, z: number, height: number, brightness = 1): LightPlacement {
  return { source: source({ brightness }), position: { x, y: height / 2 + 1, z } };
}

/** The level that `lightOver` gives at that middle: the torch reaches 10 m. */
export const levelUnder = (brightness: number): number => Math.min(1, brightness * 0.99 ** 2);

export const sighted = (overrides: Partial<Character['sight']>): Character => ({
  ...GOBLIN,
  sight: { ...GOBLIN.sight, ...overrides },
});

/** The state, which only `step` may change in the game. */
export const inside = (sim: Sim): RunningSim => sim as RunningSim;

/** Puts a character somewhere else, without asking whether there is room. */
export function put(sim: Sim, id: number, x: number, z: number, degrees?: number): void {
  const character = inside(sim).characters[id];
  if (!character) throw new Error(`No character ${String(id)}`);
  character.position.x = x;
  character.position.z = z;
  if (degrees === undefined) return;
  character.facing.x = Math.cos((degrees * Math.PI) / 180);
  character.facing.z = Math.sin((degrees * Math.PI) / 180);
}

/** One tick of the senses alone, with the noise that each made in it. */
export function sense(sim: Sim, noise: readonly number[] = []): void {
  const running = inside(sim);
  running.tick += 1;
  running.events.length = 0;
  for (const character of running.characters) character.noise = noise[character.id] ?? 0;
  stepSenses(running);
}

/** What `observer` keeps of `other` now, as a copy. */
export function known(sim: Sim, observer: number, other: number) {
  const found = describeSenses(sim, observer).others[other];
  if (!found) throw new Error(`Character ${String(observer)} keeps nothing of ${String(other)}`);
  return found;
}
