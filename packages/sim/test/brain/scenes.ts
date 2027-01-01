// Fights with a brain in them: a goblin that thinks, a Warrior whom the test drives, and how to look
// at what the brain gave.
import type { RoomDoorway, Skill, UtilityPersonality } from '@mastema/contracts';
import * as fc from 'fast-check';

import {
  type Box,
  type BurnablePlacement,
  type CharacterSpawn,
  type Command,
  createSim,
  type Decision,
  describeBrain,
  type IWorldQuery,
  type LightPlacement,
  type Option,
  type Point,
  type Sim,
  type SimRules,
  step,
} from '../../src';
import { type Mind, OPTIONS } from '../../src/brain/mind';
import type { View } from '../../src/brain/view';
import type { Stage } from '../../src/senses/awareness';
import type { RunningSim } from '../../src/sim';
import { FakeWorld } from '../../src/testing/fake-world';
import { GOBLIN, GOBLIN_SKILLS, placed, type Placed, RULES, WARRIOR } from '../combat/fixtures';
import { seeds, source } from '../fixtures';

/** A goblin before any tuning: all its weights are 1. The one in content/ has other numbers. */
export const GOBLINS: UtilityPersonality = {
  id: 'goblin-skirmisher',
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
  reaction: 0.2,
  decideEvery: 0.2,
  randomness: 0.15,
  parryShare: 0.2,
  timingError: 0.05,
  lapses: 0.08,
  courage: 0.4,
  keepDistance: 2.9,
  roams: false,
  waitsTurn: 0,
  emboldened: 0,
  flanks: 0,
};

export const personalityOf = ({
  weights,
  ...rest
}: Partial<Omit<UtilityPersonality, 'weights'>> & {
  weights?: Partial<UtilityPersonality['weights']>;
} = {}): UtilityPersonality => ({
  ...GOBLINS,
  ...rest,
  weights: { ...GOBLINS.weights, ...weights },
});

export interface Setting {
  readonly seed?: number;
  readonly world?: IWorldQuery;
  /** What is solid in `world`, for the paths. Left out, there are none. */
  readonly boxes?: readonly Box[];
  readonly lights?: readonly LightPlacement[];
  readonly personality?: UtilityPersonality;
  readonly warrior?: Placed;
  readonly goblin?: Placed;
  readonly skills?: readonly Skill[];
  /** Whether the goblin is listed first. */
  readonly goblinFirst?: boolean;
  readonly rules?: SimRules;
  readonly burnables?: readonly BurnablePlacement[];
  readonly doorways?: readonly RoomDoorway[];
}

/** Light enough to see across any scene here. */
export const LIT: readonly LightPlacement[] = [
  { source: source({ reach: 100 }), position: { x: 0, y: 2, z: 0 } },
];

/** A goblin at the origin that thinks, facing +x, and a Warrior 5 m ahead of it who faces it. */
export function meeting({
  seed = 1,
  world = new FakeWorld([]),
  boxes,
  lights = LIT,
  personality = GOBLINS,
  warrior = {},
  goblin = {},
  goblinFirst = false,
  rules = RULES,
  burnables,
  doorways,
}: Setting = {}): { sim: Sim; warrior: number; goblin: number } {
  const him: CharacterSpawn = placed({ stats: WARRIOR, x: 5, facing: 180, ...warrior });
  const it: CharacterSpawn = {
    ...placed({ stats: GOBLIN, skills: GOBLIN_SKILLS, control: 'brain', ...goblin }),
    personality,
  };
  const sim = createSim({
    seed,
    world,
    ...(boxes ? { boxes } : {}),
    ...(burnables ? { burnables } : {}),
    ...(doorways ? { doorways } : {}),
    lights,
    rules,
    characters: goblinFirst ? [it, him] : [him, it],
  });
  return { sim, warrior: goblinFirst ? 1 : 0, goblin: goblinFirst ? 0 : 1 };
}

export function decisionOf(sim: Sim, character: number): Decision {
  const { decision } = describeBrain(sim, character);
  if (!decision) throw new Error(`Character ${String(character)} does not think`);
  return decision;
}

/** What a brain keeps, itself and no copy. */
export function mindOf(sim: Sim, id: number): Mind {
  const { mind } = (sim as RunningSim).brains[id] ?? {};
  if (!mind) throw new Error(`Character ${String(id)} does not think`);
  return mind;
}

/** What a brain was handed on the last tick, itself and no copy. */
export function viewOf(sim: Sim, id: number): View {
  const view = (sim as RunningSim).views[id];
  if (!view) throw new Error(`Character ${String(id)} has no view`);
  return view;
}

/** The weights of one that can choose only these options. */
export function only(...options: readonly Option[]): UtilityPersonality['weights'] {
  const weights = { ...GOBLINS.weights };
  for (const option of OPTIONS) weights[option] = options.includes(option) ? 1 : 0;
  return weights;
}

/**
 * Writes over all that a goblin knows of the Warrior, so that its stage is this and he is, or was, at
 * the place. It holds for the next tick.
 */
export function tell(sim: Sim, stage: Stage, place: Point, id = 1, warrior = 0): void {
  const senses = (sim as RunningSim).senses[id];
  if (!senses) throw new Error(`There is no character ${String(id)}`);
  for (const known of [senses.now, ...senses.ring]) {
    Object.assign(known[warrior] ?? {}, {
      stage,
      sense: 'sight',
      seen: stage === 'alerted',
      tick: sim.tick,
      place: { ...place },
    });
  }
}

/** The commands that the brains gave on the last tick, as a copy. */
export const ordersOf = (sim: Sim): Command[] =>
  (sim as RunningSim).orders.map((order) => ({ ...order }));

export function distanceOf({ characters: [a, b] }: Sim): number {
  if (!a || !b) throw new Error('There are not two');
  return Math.hypot(a.position.x - b.position.x, a.position.z - b.position.z);
}

/** A command that names nobody yet, so that one script drives the Warrior wherever he is listed. */
export type Anyone = Command extends infer C
  ? C extends Command
    ? Omit<C, 'character'>
    : never
  : never;

export const givenTo = (character: number, orders: readonly Anyone[]): Command[] =>
  orders.map((order) => ({ ...order, character }));

const coordinate = fc.integer({ min: -80, max: 80 }).map((tenth) => tenth / 10);

/** Anything a player could press. */
export const anyone: fc.Arbitrary<Anyone> = fc.oneof(
  fc.record({
    kind: fc.constant('move' as const),
    x: fc.integer({ min: -2, max: 2 }),
    z: fc.integer({ min: -2, max: 2 }),
    pace: fc.constantFrom('sneak' as const, 'walk' as const, 'run' as const),
  }),
  fc.record({ kind: fc.constant('aim' as const), x: coordinate, z: coordinate }),
  fc.record({ kind: fc.constant('guard' as const), up: fc.boolean() }),
  fc.record({
    kind: fc.constant('use' as const),
    skill: fc.constantFrom('cleave', 'shield-bash', 'overhead-smash'),
  }),
  fc.record({ kind: fc.constant('dodge' as const) }),
);

/** For each of so many tenths of a second, what the player does at its start. */
export const script = (tenths: number): fc.Arbitrary<readonly (readonly Anyone[])[]> =>
  fc.array(fc.array(anyone, { maxLength: 2 }), { minLength: tenths, maxLength: tenths });

export { fc, seeds };

/** Steps so many ticks, giving on each what `orders` says for it, and calls `after` after each. */
export function runFor(
  sim: Sim,
  ticks: number,
  orders: (tick: number) => readonly Command[] = () => [],
  after: (sim: Sim) => void = () => undefined,
): void {
  for (let count = 0; count < ticks; count += 1) {
    step(sim, orders(sim.tick + 1));
    after(sim);
  }
}
