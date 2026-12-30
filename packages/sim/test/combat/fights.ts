// Random fights: a Warrior against one or two goblins about a pillar, every one of them walking,
// turning, using its skills, guarding, parrying, dodging and asking before it can, as the orders say.
import * as fc from 'fast-check';

import { type CharacterSpawn, type Command, createSim, describeCombat, type Sim } from '../../src';
import { FakeWorld } from '../../src/testing/fake-world';
import { between, RUNS, seeds } from '../fixtures';
import { ARENA, distanceTo, inTheWay } from '../walks';
import {
  dodge,
  GOBLIN,
  GOBLIN_SKILLS,
  guard,
  placed,
  RULES,
  use,
  WARRIOR,
  WARRIOR_SKILLS,
} from './fixtures';

export const world = new FakeWorld(ARENA.boxes);

const stand = fc.record({ x: between(-1.4, 1.8), z: between(-1.4, 1.4), facing: between(0, 360) });

/** What a block or two cost whoever stops them. */
const PRICES = [18, 27, 30, 45, 55, 60];

const fighter = fc.record({
  stand,
  // Often one blow from death, so that two sometimes fall on one tick.
  health: fc.oneof(between(1, 100), between(1, 12)),
  // The costs of blocks among them, so that a guard is often emptied exactly.
  energy: fc.oneof(between(1, 250), fc.constantFrom(...PRICES)),
});

interface Setup {
  readonly stand: { readonly x: number; readonly z: number; readonly facing: number };
  readonly health: number;
  readonly energy: number;
}

/** A goblin half the time stands anywhere, and else close about the Warrior, on any side. */
const sides = fc
  .tuple(
    fighter,
    fighter,
    fighter,
    fc.array(fc.option(fc.record({ round: between(0, 360), far: between(0.75, 1.9) })), {
      minLength: 2,
      maxLength: 2,
    }),
  )
  .map(([warrior, first, second, close]) => [
    warrior,
    ...[first, second].map((goblin, index) => {
      const near = close[index];
      if (!near) return goblin;
      const way = (near.round * Math.PI) / 180;
      const x = warrior.stand.x + near.far * Math.cos(way);
      const z = warrior.stand.z + near.far * Math.sin(way);
      return { ...goblin, stand: { ...goblin.stand, x, z } };
    }),
  ]);

/** Whether all stand clear of the boxes and of each other. */
function clear(setups: readonly Setup[]): boolean {
  return setups.every(({ stand: { x, z } }, index) => {
    const radius = index === 0 ? WARRIOR.radius : GOBLIN.radius;
    return (
      inTheWay(ARENA.boxes, WARRIOR.height).every(
        (box) => distanceTo(box, { x, y: 0, z }) > radius + 0.02,
      ) &&
      setups.every((other, at) => {
        const far = Math.hypot(other.stand.x - x, other.stand.z - z);
        return at === index || far > WARRIOR.radius + GOBLIN.radius + 0.02;
      })
    );
  });
}

export interface Order {
  readonly who: number;
  readonly walk: 'keep' | 'stand' | 'in' | 'out' | 'round';
  /** `back` turns it from the enemy, so that it can be struck from behind. */
  readonly aim: 'keep' | 'enemy' | 'back' | 'point';
  readonly point: { readonly x: number; readonly z: number };
  /**
   * `cross` makes it, its enemy and any other goblin start skills that would hit on the same tick,
   * or `late` ticks after one another. `meet` makes the enemy, or every goblin, strike, and it
   * answer `before` ticks ahead of the blow. `queue` makes it strike and answer `late` ticks later, while it is busy.
   * `wake` makes it answer on the first tick after its next stagger.
   */
  readonly act:
    'none' | 'use' | 'cross' | 'unknown' | 'guard' | 'lower' | 'dodge' | 'meet' | 'queue' | 'wake';
  readonly answer: 'guard' | 'tap' | 'dodge' | 'use';
  /** How long before the blow it answers; after it, when less than 0. */
  readonly before: number;
  readonly skill: number;
  readonly late: number;
  /** How long until the next order. */
  readonly ticks: number;
}

const order: fc.Arbitrary<Order> = fc.record({
  who: fc.nat(2),
  walk: fc.constantFrom<Order['walk']>('keep', 'stand', 'in', 'in', 'in', 'in', 'out', 'round'),
  aim: fc.constantFrom<Order['aim']>(
    'keep',
    'enemy',
    'enemy',
    'enemy',
    'enemy',
    'enemy',
    'back',
    'point',
  ),
  point: fc.record({ x: between(-5, 5), z: between(-4, 4) }),
  act: fc.constantFrom<Order['act']>(
    'none',
    'use',
    'use',
    'cross',
    'cross',
    'cross',
    'unknown',
    'guard',
    'guard',
    'lower',
    'dodge',
    'meet',
    'meet',
    'meet',
    'meet',
    'meet',
    'queue',
    'queue',
    'wake',
    'wake',
  ),
  answer: fc.constantFrom<Order['answer']>('guard', 'guard', 'tap', 'dodge', 'dodge', 'use'),
  // Most within a parry window.
  before: fc.oneof(
    fc.integer({ min: 0, max: 11 }),
    fc.integer({ min: -3, max: 15 }),
    fc.integer({ min: -3, max: 45 }),
  ),
  skill: fc.nat(5),
  late: fc.oneof(fc.constant(0), fc.integer({ min: 1, max: 40 })),
  ticks: fc.integer({ min: 1, max: 60 }),
});

export const fights = fc.record({
  seed: seeds,
  sides: sides.filter((all) => clear(all)),
  two: fc.boolean(),
  /**
   * A fight opens with one of the two sides met, so that two goblins often strike the Warrior as
   * one, and a bash often meets a fresh guard.
   */
  opening: order,
  orders: fc.array(order, { minLength: 10, maxLength: 60 }),
});

export type Fight = typeof fights extends fc.Arbitrary<infer T> ? T : never;

export const FIGHT_RUNS = { ...RUNS, numRuns: 500 };

/**
 * The `ambush` of the skills, half of them above 1. Two bits of the seed draw each, so that drawing
 * them moves no other draw of a fight.
 */
const AMBUSHES = [1, 1, 1.5, 2.5];

/**
 * Holding a guard costs nothing in a fight in which somebody starts with the price of a block or two:
 * there a block is to take the very last of it. In all others it costs what the rules say.
 */
const rulesFor = (energies: readonly number[]): typeof RULES => {
  const { guard } = RULES.combat;
  const drain = energies.some((energy) => PRICES.includes(energy)) ? 0 : guard.drain;
  return { ...RULES, combat: { ...RULES.combat, guard: { ...guard, drain } } };
};

export function start({ seed, sides, two }: Fight): Sim {
  const drawn = [...WARRIOR_SKILLS, ...GOBLIN_SKILLS].map((skill, place) => ({
    ...skill,
    ambush: AMBUSHES[(seed >>> (2 * place)) & 3] ?? 1,
  }));
  const characters: CharacterSpawn[] = sides.slice(0, two ? 2 : 3).map((each, index) => {
    const stats = index === 0 ? WARRIOR : GOBLIN;
    const health = Math.min(stats.health, each.health);
    const energy = Math.min(stats.energy, each.energy);
    const skills =
      index === 0 ? drawn.slice(0, WARRIOR_SKILLS.length) : drawn.slice(WARRIOR_SKILLS.length);
    return placed({ stats: { ...stats, health, energy }, skills, ...each.stand });
  });
  return createSim({
    seed,
    world,
    lights: [],
    rules: rulesFor(sides.map(({ energy }) => energy)),
    characters,
  });
}

/** The commands of each tick, as the orders give them from where everyone stands. */
export function commander(sim: Sim, fight: Fight): () => Command[] | null {
  const who = fight.opening.who % 2;
  const opening: Order = { ...fight.opening, who, act: 'meet', aim: 'enemy' };
  const orders = [opening, ...fight.orders];
  const later = new Map<number, Command[]>();
  /** What each does on the first tick after a stagger. */
  const waking = new Map<number, Command>();
  const skills = (id: number) => (id === 0 ? WARRIOR_SKILLS : GOBLIN_SKILLS);
  const skillOf = (id: number, choice: number) => {
    const all = skills(id);
    const skill = all[choice % all.length];
    if (!skill) throw new Error('No skill');
    return skill;
  };
  let next = 0;
  // Nobody has been noticed on the first tick, so no target skill could open the fight on it.
  let wait = 1;
  let ticks = 0;
  const queue = (late: number, ...commands: Command[]) => {
    const queued = later.get(ticks + late) ?? [];
    queued.push(...commands);
    later.set(ticks + late, queued);
  };
  /** The answer of a character, `late` ticks from now. A tap lets go on the next tick. */
  const answer = (id: number, { answer: how, skill }: Order, late: number) => {
    if (how === 'dodge') queue(late, dodge(id));
    else if (how === 'use') queue(late, use(id, skillOf(id, skill)));
    else {
      queue(late, guard(id));
      if (how === 'tap') queue(late + 1, guard(id, false));
    }
  };
  const give = (): Command[] => {
    const commands: Command[] = [];
    const given = wait === 0 ? orders[next] : undefined;
    if (given) {
      next += 1;
      wait = given.ticks;
      const id = given.who % sim.characters.length;
      // The nearest enemy that lives, or else the first other.
      const self = sim.characters[id];
      const enemies = sim.characters.filter((other) => (other.id === 0) !== (id === 0));
      const living = enemies.filter((other) => !other.dead);
      const enemy = (living.length > 0 ? living : enemies)[given.skill % 2] ?? enemies[0];
      if (self && enemy) {
        const x = enemy.position.x - self.position.x;
        const z = enemy.position.z - self.position.z;
        const way = { keep: null, stand: [0, 0], in: [x, z], out: [-x, -z], round: [-z, x] }[
          given.walk
        ];
        if (way) {
          const [wayX = 0, wayZ = 0] = way;
          commands.push({ kind: 'move', character: id, x: wayX, z: wayZ, pace: 'walk' });
        }
        const at = {
          keep: null,
          enemy: enemy.position,
          back: { x: self.position.x - x, z: self.position.z - z },
          point: given.point,
        }[given.aim];
        if (at) commands.push({ kind: 'aim', character: id, x: at.x, z: at.z });
        const mine = skillOf(id, given.skill);
        const theirs = skillOf(enemy.id, Math.floor(given.skill / 2));
        if (given.act === 'use') commands.push(use(id, mine));
        if (given.act === 'unknown') commands.push({ kind: 'use', character: id, skill: 'bite' });
        if (given.act === 'guard' || given.act === 'lower') {
          commands.push(guard(id, given.act === 'guard'));
        }
        if (given.act === 'dodge') commands.push(dodge(id));
        if (given.act === 'meet') {
          commands.push(guard(id, false));
          // Both goblins strike the Warrior together.
          for (const { id: from } of id === 0 ? enemies : [enemy]) {
            const { x: toX, z: toZ } = self.position;
            commands.push(use(from, theirs), { kind: 'aim', character: from, x: toX, z: toZ });
          }
          answer(id, given, Math.max(1, Math.round(theirs.windup * 60) - given.before));
        }
        if (given.act === 'queue') {
          commands.push(use(id, mine));
          answer(id, given, given.late + 1);
        }
        if (given.act === 'wake') {
          waking.set(id, given.answer === 'dodge' ? dodge(id) : guard(id));
          if (given.answer !== 'dodge') commands.push(guard(id, false));
        }
        if (given.act === 'cross') {
          const longest = Math.max(mine.windup, theirs.windup);
          // Any other goblin does as the goblin of the two does.
          const goblins = sim.characters.slice(1).map((goblin) => goblin.id);
          const both = [
            [0, id === 0 ? mine : theirs, id === 0 ? 0 : given.late],
            ...goblins.map((goblin) => [
              goblin,
              id === 0 ? theirs : mine,
              id === 0 ? given.late : 0,
            ]),
          ] as [number, typeof mine, number][];
          for (const [who, skill, late] of both) {
            queue(Math.round((longest - skill.windup) * 60) + late, use(who, skill));
          }
          // Each turns to the one it strikes at.
          const [warrior, foe] = [sim.characters[0], id === 0 ? enemy : self];
          if (warrior) {
            const { x: atX, z: atZ } = foe.position;
            commands.push({ kind: 'aim', character: 0, x: atX, z: atZ });
            for (const goblin of goblins) {
              const { x: toX, z: toZ } = warrior.position;
              commands.push({ kind: 'aim', character: goblin, x: toX, z: toZ });
            }
          }
        }
      }
    }
    for (const [id, command] of waking) {
      const { action, until } = describeCombat(sim, id);
      if (action === 'stagger' && until === sim.tick + 1) {
        commands.push(command);
        waking.delete(id);
      }
    }
    commands.push(...(later.get(ticks) ?? []));
    ticks += 1;
    wait = Math.max(0, wait - 1);
    return commands;
  };
  // The fight runs for as long as there are orders, and then long enough for the last to finish.
  let after = 130;
  return () => {
    if (next >= orders.length && wait === 0) after -= 1;
    return after > 0 ? give() : null;
  };
}
