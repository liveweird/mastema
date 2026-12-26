// Scenes with more than two in them, whose list can stand in any order.
import type { RoomArea, UtilityPersonality } from '@mastema/contracts';

import {
  type CharacterSpawn,
  createSim,
  type IWorldQuery,
  type LightPlacement,
  type Sim,
  type SimRules,
} from '../../src';
import { FakeWorld } from '../../src/testing/fake-world';
import { GOBLIN, placed, type Placed, RULES } from '../combat/fixtures';
import { LIT } from './scenes';

/** One of the cast: a goblin that thinks, or somebody whom the test drives. */
export interface Member extends Placed {
  readonly personality?: UtilityPersonality;
}

export const thinker = (personality: UtilityPersonality, rest: Placed = {}): Member => ({
  stats: GOBLIN,
  control: 'brain',
  personality,
  ...rest,
});

function spawnOf({ personality, ...rest }: Member): CharacterSpawn {
  const spawn = placed(rest);
  return personality ? { ...spawn, personality } : spawn;
}

/**
 * The cast in the order of `listed`, which holds the place of each in `cast`. `idOf` says where one
 * of the cast is listed.
 */
export function gather(
  cast: readonly Member[],
  listed: readonly number[] = [...cast.keys()],
  world: IWorldQuery = new FakeWorld([]),
  seed = 1,
  lights: readonly LightPlacement[] = LIT,
  rules: SimRules = RULES,
  areas: readonly RoomArea[] = [],
): { sim: Sim; idOf: (who: number) => number } {
  const characters = listed.map((who) => {
    const member = cast[who];
    if (!member) throw new Error(`There is no member ${String(who)}`);
    return spawnOf(member);
  });
  const sim = createSim({ seed, world, lights, rules, characters, areas });
  return { sim, idOf: (who) => listed.indexOf(who) };
}

/** Every order in which three can be listed. */
export const ORDERS: readonly (readonly [number, number, number])[] = [
  [0, 1, 2],
  [0, 2, 1],
  [1, 0, 2],
  [1, 2, 0],
  [2, 0, 1],
  [2, 1, 0],
];
