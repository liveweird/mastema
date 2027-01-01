// The skills of content/skills, and short ways to set up a fight and look into it.
import type { Character, Skill, Spawn } from '@mastema/contracts';

import {
  type CharacterSpawn,
  type Command,
  createSim,
  describeCombat,
  type IWorldQuery,
  type Sim,
  type SimEvent,
  type SimEventKind,
  step,
} from '../../src';
import { CLEAVE, GOBLIN, open, PLAIN, RULES, WARRIOR } from '../fixtures';

export { CLEAVE, GOBLIN, RULES, WARRIOR };

export const BASH: Skill = {
  id: 'shield-bash',
  name: 'Shield Bash',
  aim: { kind: 'target', reach: 1.6, arc: 60 },
  timing: 'instant',
  windup: 0.25,
  active: 0.05,
  recovery: 0.45,
  energy: 20,
  damage: 6,
  guardCost: 10,
  stagger: 0.6,
  interrupts: true,
  cooldown: 4,
  walkShare: 0,
  leap: 0,
  ...PLAIN,
};

export const SMASH: Skill = {
  id: 'overhead-smash',
  name: 'Overhead Smash',
  aim: { kind: 'circle', radius: 1.4, range: 2.2 },
  timing: 'delayed',
  windup: 0.9,
  active: 0.05,
  recovery: 0.7,
  energy: 30,
  damage: 45,
  guardCost: 50,
  stagger: 0.6,
  interrupts: false,
  cooldown: 0,
  walkShare: 0,
  leap: 0,
  ...PLAIN,
};

export const STAB: Skill = {
  id: 'goblin-stab',
  name: 'Stab',
  aim: { kind: 'cone', reach: 1.7, arc: 50 },
  timing: 'instant',
  windup: 0.4,
  active: 0.05,
  recovery: 0.35,
  energy: 15,
  damage: 12,
  guardCost: 18,
  stagger: 0.2,
  interrupts: false,
  cooldown: 0,
  walkShare: 0.4,
  leap: 0,
  ...PLAIN,
};

export const LUNGE: Skill = {
  id: 'goblin-lunge',
  name: 'Lunge',
  aim: { kind: 'cone', reach: 1.9, arc: 40 },
  timing: 'instant',
  windup: 0.6,
  active: 0.1,
  recovery: 0.6,
  energy: 25,
  damage: 22,
  guardCost: 30,
  stagger: 0.35,
  interrupts: false,
  cooldown: 0,
  walkShare: 0,
  leap: 2,
  ...PLAIN,
};

/** All round its user, four times: 24, 48, 72 and 96 ticks after a windup of 30. */
export const WHIRL: Skill = {
  ...CLEAVE,
  id: 'whirlwind',
  name: 'Whirlwind',
  aim: { kind: 'circle', radius: 2.1, range: 0 },
  timing: 'channelled',
  windup: 0.5,
  active: 1.6,
  recovery: 0.6,
  damage: 12,
  guardCost: 12,
  stagger: 0.15,
  cooldown: 8,
  walkShare: 0,
  channel: { every: 0.4, energy: 8 },
};

/** It works once, 150 ticks after a windup of 18. */
export const BANDAGE: Skill = {
  ...CLEAVE,
  id: 'bandage',
  name: 'Bandage',
  aim: { kind: 'self' },
  timing: 'channelled',
  windup: 0.3,
  active: 2.5,
  recovery: 0.2,
  energy: 0,
  damage: 0,
  guardCost: 0,
  stagger: 0,
  walkShare: 0,
  harm: 'none',
  treats: true,
  channel: { every: 2.5, energy: 0 },
};

export const WARRIOR_SKILLS = [CLEAVE, BASH, SMASH];
export const GOBLIN_SKILLS = [STAB, LUNGE];

export interface Placed {
  readonly stats?: Character;
  readonly skills?: readonly Skill[];
  readonly x?: number;
  readonly y?: number;
  readonly z?: number;
  readonly facing?: number;
  readonly control?: Spawn['control'];
  readonly everySeconds?: number;
  /** The ids of the items that it starts with. */
  readonly carries?: readonly string[];
}

export function placed({
  stats = WARRIOR,
  skills = stats.side === 'adventurers' ? WARRIOR_SKILLS : GOBLIN_SKILLS,
  x = 0,
  y = 0,
  z = 0,
  facing = 0,
  control = 'player',
  everySeconds = 2,
  carries,
}: Placed): CharacterSpawn {
  return {
    character: stats,
    skills,
    personality: { id: 'training-dummy', brain: 'dummy', everySeconds },
    control,
    position: { x, y, z },
    facing,
    ...(carries && { carries: [...carries] }),
  };
}

export function fight(characters: readonly CharacterSpawn[], world: IWorldQuery = open): Sim {
  return createSim({ seed: 1, world, lights: [], rules: RULES, characters });
}

/**
 * A Warrior at the origin facing +x and a goblin ahead of it, facing back. The senses have had
 * their first tick, so tick 1 is over and everyone is noticed.
 */
export function duel(distance = 1.5, warrior: Placed = {}, goblin: Placed = {}): Sim {
  const sim = fight([
    placed(warrior),
    placed({ stats: GOBLIN, x: distance, facing: 180, ...goblin }),
  ]);
  step(sim);
  return sim;
}

export const use = (character: number, { id }: Skill): Command => ({
  kind: 'use',
  character,
  skill: id,
});
export const guard = (character: number, up = true): Command => ({ kind: 'guard', character, up });
export const aim = (character: number, x: number, z: number): Command => ({
  kind: 'aim',
  character,
  x,
  z,
});
export const dodge = (character: number): Command => ({ kind: 'dodge', character });
export const move = (character: number, x: number, z: number): Command => ({
  kind: 'move',
  character,
  x,
  z,
  pace: 'walk',
});

/**
 * Steps `ticks` ticks, with the commands on the first, and gives each event with its tick. It leaves
 * out what the senses tell, which is theirs to test.
 */
export function run(
  sim: Sim,
  ticks: number,
  ...commands: Command[]
): (SimEvent & { tick: number })[] {
  const seen: (SimEvent & { tick: number })[] = [];
  for (let tick = 0; tick < ticks; tick += 1) {
    step(sim, tick === 0 ? commands : []);
    for (const event of sim.events) {
      if (event.kind !== 'noticed') seen.push({ ...event, tick: sim.tick });
    }
  }
  return seen;
}

/**
 * Steps until the tick `until`, giving on each tick what the script holds for it, and gives the
 * events as `run` does.
 */
export function play(
  sim: Sim,
  until: number,
  script: Readonly<Record<number, readonly Command[]>> = {},
): (SimEvent & { tick: number })[] {
  const seen: (SimEvent & { tick: number })[] = [];
  while (sim.tick < until) seen.push(...run(sim, 1, ...(script[sim.tick + 1] ?? [])));
  return seen;
}

/** The member of the union of events that a kind belongs to, with the tick it was seen on. */
type EventOf<K, E = SimEvent> = E extends { kind: infer Kinds }
  ? K extends Kinds
    ? E & { tick: number }
    : never
  : never;

export function ofKind<K extends SimEventKind>(
  events: readonly (SimEvent & { tick?: number })[],
  kind: K,
): EventOf<K>[] {
  return events.filter((event) => event.kind === kind) as EventOf<K>[];
}

export const fighter = (sim: Sim, id = 0) => describeCombat(sim, id);
export const health = (sim: Sim, id = 0) => describeCombat(sim, id).health;
export const energy = (sim: Sim, id = 0) => describeCombat(sim, id).energy;
