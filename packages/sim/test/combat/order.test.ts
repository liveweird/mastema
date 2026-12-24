// Who is listed first decides nothing: a Warrior who guards and dodges, a goblin that lunges and
// another that stabs, played with the three listed every way round.
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { type Command, describeCombat, type Sim, type SimEvent, step } from '../../src';
import { between, RUNS } from '../fixtures';
import {
  aim,
  BASH,
  CLEAVE,
  dodge,
  fight,
  GOBLIN,
  guard,
  LUNGE,
  move,
  placed,
  SMASH,
  STAB,
  use,
  WARRIOR,
} from './fixtures';

/** One thing that one of the three is told to do on a tick. The Warrior is 0, the lunger 1. */
interface Order {
  readonly tick: number;
  readonly who: number;
  readonly act: 'skill' | 'guard' | 'lower' | 'dodge';
  readonly skill: number;
  readonly degrees: number;
}

const order = fc.record<Order>({
  tick: fc.integer({ min: 2, max: 150 }),
  who: fc.constantFrom(0, 0, 0, 1, 1, 2),
  act: fc.constantFrom('skill', 'skill', 'guard', 'lower', 'dodge'),
  skill: fc.nat(2),
  degrees: between(0, 360),
});

/** A goblin's strike and the Warrior's guard raised about when it lands. */
const meeting = fc
  .record({
    tick: fc.integer({ min: 2, max: 150 }),
    who: fc.constantFrom(1, 2),
    before: fc.integer({ min: -2, max: 20 }),
  })
  .map(({ tick, who, before }): Order[] => {
    const windup = Math.round((who === 1 ? LUNGE : STAB).windup * 60);
    const rest = { skill: 0, degrees: 0 };
    return [
      { tick, who, act: 'skill', ...rest },
      { tick, who: 0, act: 'lower', ...rest },
      { tick: tick + windup - before, who: 0, act: 'guard', ...rest },
    ];
  });

const orders = fc
  .tuple(
    fc.array(order, { minLength: 4, maxLength: 24 }),
    fc.array(meeting, { minLength: 1, maxLength: 4 }),
  )
  .map(([loose, met]) => [...loose, ...met.flat()]);

/** Every way to list three. `listed[id]` is who stands at that place. */
const LISTINGS = [
  [0, 1, 2],
  [0, 2, 1],
  [1, 0, 2],
  [1, 2, 0],
  [2, 0, 1],
  [2, 1, 0],
];

const HERE = [
  { stats: WARRIOR, skills: [CLEAVE, BASH, SMASH], x: 0, z: 0, facing: 0 },
  { stats: GOBLIN, skills: [LUNGE], x: 2.4, z: 0.3, facing: 180 },
  { stats: GOBLIN, skills: [STAB], x: -0.5, z: 1.3, facing: 290 },
];

/** How often the orders of the listing could have mattered. */
const met = { hits: 0, parries: 0, blocks: 0, staggers: 0, dodges: 0 };

function commandsFor(sim: Sim, listed: readonly number[], given: readonly Order[]): Command[] {
  const idOf = (who: number) => listed.indexOf(who);
  return given.flatMap(({ who, act, skill, degrees }) => {
    const id = idOf(who);
    // Each turns to what it strikes: the Warrior to the lunger, the goblins to him.
    const foe = sim.characters[idOf(who === 0 ? 1 : 0)]?.position ?? { x: 0, z: 0 };
    if (act === 'guard' || act === 'lower') return [guard(id, act === 'guard')];
    if (act === 'skill') {
      const skills = HERE[who]?.skills ?? [];
      return [aim(id, foe.x, foe.z), use(id, skills[skill % skills.length] ?? STAB)];
    }
    // Only the Warrior dodges: two dodges, like two leaps, are a matter of who moves first.
    if (who !== 0) return [];
    const way = (degrees * Math.PI) / 180;
    return [move(id, Math.cos(way), Math.sin(way)), dodge(id)];
  });
}

/** An event with who it names, and without what only tells which of two blows was counted first. */
function told(event: SimEvent, listed: readonly number[]): string {
  const named = Object.fromEntries(
    Object.entries(event)
      .filter(([key]) => !['ticks', 'energy'].includes(key))
      .filter(
        ([key]) => !(key === 'by' && ['staggered', 'died', 'guardBroken'].includes(event.kind)),
      )
      .map(([key, value]) => [
        key,
        ['character', 'by', 'other'].includes(key) ? listed[value as number] : value,
      ]),
  );
  return JSON.stringify({ ...named, kind: event.kind === 'guardBroken' ? 'blocked' : event.kind });
}

/** Plays the orders with the three listed this way, and gives what each tick left. */
function play(listed: readonly number[], given: readonly Order[], energy: number): string[] {
  const sim = fight(
    listed.map((who) => {
      const here = HERE[who];
      if (!here) throw new Error(`There is no fighter ${String(who)}`);
      return placed(who === 0 ? { ...here, stats: { ...WARRIOR, energy } } : here);
    }),
  );
  const idOf = (who: number) => listed.indexOf(who);
  const seen: string[] = [];
  let dodged = false;
  for (let tick = 1; tick < 260; tick += 1) {
    const now = given.filter((order) => order.tick === tick);
    const commands = commandsFor(sim, listed, now);
    // A dodge takes its way as it starts: after that the Warrior stands.
    if (dodged) commands.unshift(move(idOf(0), 0, 0));
    dodged = now.some((order) => order.who === 0 && order.act === 'dodge');
    step(sim, commands);
    const state = [0, 1, 2].map((who) => {
      const id = idOf(who);
      // Whom a use has hit is told in the order it found them.
      const fighter = describeCombat(sim, id);
      const { position, facing, dead } = sim.characters[id] ?? {};
      const struck = fighter.struck.map((other) => listed[other]).sort();
      return { ...fighter, struck, target: listed[fighter.target] ?? -1, position, facing, dead };
    });
    seen.push(JSON.stringify([state, sim.events.map((event) => told(event, listed)).sort()]));
  }
  return seen;
}

function count(seen: readonly string[]): void {
  const all = seen.join();
  const times = (what: string) => all.split(`\\"kind\\":\\"${what}\\"`).length - 1;
  met.hits += times('hit');
  met.parries += times('parried');
  met.blocks += times('blocked');
  met.dodges += times('dodged');
  met.staggers += times('staggered');
}

describe('the order of the list', { timeout: 60_000 }, () => {
  it('decides nothing about guards, dodges and leaps', async () => {
    await fc.assert(
      fc.property(orders, fc.constantFrom(18, 40, 100), (given, energy) => {
        const first = play(LISTINGS[0] ?? [], given, energy);
        count(first);

        for (const listed of LISTINGS.slice(1)) {
          expect(play(listed, given, energy)).toEqual(first);
        }
      }),
      RUNS,
    );

    for (const what of ['hits', 'parries', 'blocks', 'dodges', 'staggers'] as const) {
      expect(met[what], what).toBeGreaterThan(20);
    }
  });
});
