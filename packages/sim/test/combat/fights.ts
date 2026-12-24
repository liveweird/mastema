// Random fights: a Warrior against one or two goblins about a pillar, every one of them walking,
// turning, using its skills and raising its guard as the orders say.
import * as fc from 'fast-check';

import { type CharacterSpawn, type Command, createSim, type Sim } from '../../src';
import { FakeWorld } from '../../src/testing/fake-world';
import { between, RUNS, seeds } from '../fixtures';
import { ARENA, distanceTo, inTheWay } from '../walks';
import { GOBLIN, GOBLIN_SKILLS, placed, RULES, WARRIOR, WARRIOR_SKILLS } from './fixtures';

export const world = new FakeWorld(ARENA.boxes);

const stand = fc.record({ x: between(-1.4, 1.8), z: between(-1.4, 1.4), facing: between(0, 360) });

const fighter = fc.record({
  stand,
  health: between(1, 100),
  energy: between(1, 250),
});

interface Setup {
  readonly stand: { readonly x: number; readonly z: number; readonly facing: number };
  readonly health: number;
  readonly energy: number;
}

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
   * or `late` ticks after one another.
   */
  readonly act: 'none' | 'use' | 'cross' | 'unknown' | 'guard' | 'lower' | 'dodge';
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
    'use',
    'use',
    'cross',
    'cross',
    'cross',
    'cross',
    'unknown',
    'guard',
    'guard',
    'lower',
    'dodge',
  ),
  skill: fc.nat(5),
  late: fc.oneof(fc.constant(0), fc.integer({ min: 1, max: 40 })),
  ticks: fc.integer({ min: 1, max: 50 }),
});

export const fights = fc.record({
  seed: seeds,
  sides: fc.tuple(fighter, fighter, fighter).filter((all) => clear(all)),
  two: fc.boolean(),
  orders: fc.array(order, { minLength: 10, maxLength: 60 }),
});

export type Fight = typeof fights extends fc.Arbitrary<infer T> ? T : never;

export const FIGHT_RUNS = { ...RUNS, numRuns: 200 };

export function start({ seed, sides, two }: Fight): Sim {
  const characters: CharacterSpawn[] = sides.slice(0, two ? 2 : 3).map((each, index) => {
    const stats = index === 0 ? WARRIOR : GOBLIN;
    const health = Math.min(stats.health, each.health);
    const energy = Math.min(stats.energy, each.energy);
    return placed({ stats: { ...stats, health, energy }, ...each.stand });
  });
  return createSim({ seed, world, lights: [], rules: RULES, characters });
}

/** The commands of each tick, as the orders give them from where everyone stands. */
export function commander(sim: Sim, { orders }: Fight): () => Command[] | null {
  const later = new Map<number, Command[]>();
  const skills = (id: number) => (id === 0 ? WARRIOR_SKILLS : GOBLIN_SKILLS);
  const skillOf = (id: number, choice: number) => {
    const all = skills(id);
    const skill = all[choice % all.length];
    if (!skill) throw new Error('No skill');
    return skill;
  };
  let next = 0;
  let wait = 0;
  let ticks = 0;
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
        if (given.act === 'use') commands.push({ kind: 'use', character: id, skill: mine.id });
        if (given.act === 'unknown') commands.push({ kind: 'use', character: id, skill: 'bite' });
        if (given.act === 'guard' || given.act === 'lower') {
          commands.push({ kind: 'guard', character: id, up: given.act === 'guard' });
        }
        if (given.act === 'dodge') commands.push({ kind: 'dodge', character: id });
        if (given.act === 'cross') {
          const theirs = skillOf(enemy.id, Math.floor(given.skill / 2));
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
            const when = ticks + Math.round((longest - skill.windup) * 60) + late;
            const queued = later.get(when) ?? [];
            queued.push({ kind: 'use', character: who, skill: skill.id });
            later.set(when, queued);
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
    commands.push(...(later.get(ticks) ?? []));
    ticks += 1;
    wait = Math.max(0, wait - 1);
    return commands;
  };
  // The fight runs for as long as there are orders, and then long enough for the last to finish.
  let after = 100;
  return () => {
    if (next >= orders.length && wait === 0) after -= 1;
    return after > 0 ? give() : null;
  };
}
