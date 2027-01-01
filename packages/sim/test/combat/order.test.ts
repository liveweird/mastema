// Who is listed first decides nothing: a Warrior who guards and dodges, a goblin that lunges and
// another that stabs, played with the three listed every way round. So are a blow that two share and
// a meeting of three bodies. Two hands at one door are played both ways round.
import type { RoomDoorway } from '@mastema/contracts';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import {
  burnableOf,
  type Command,
  createSim,
  describeCombat,
  type Sim,
  type SimEvent,
  step,
} from '../../src';
import type { RunningSim } from '../../src/sim';
import { FakeWorld } from '../../src/testing/fake-world';
import { between, RUNS, source } from '../fixtures';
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
  type Placed,
  play as playScript,
  RULES,
  SMASH,
  STAB,
  use,
  WARRIOR,
} from './fixtures';
import { barrel, boxOf, doorThing, pyre, SCORCHING } from './fire';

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

/** An event of this tick with who it names. */
function told(event: SimEvent, listed: readonly number[]): string {
  const named = Object.fromEntries(
    Object.entries(event).map(([key, value]) => [
      key,
      ['character', 'by', 'other'].includes(key) ? listed[value as number] : value,
    ]),
  );
  return JSON.stringify(named);
}

/**
 * Plays `ticks` ticks of the cast with the three listed this way, and gives what each tick left.
 * `commandsAt` gives the commands of a tick.
 */
function watch(
  cast: readonly Placed[],
  listed: readonly number[],
  ticks: number,
  commandsAt: (sim: Sim, tick: number) => Command[],
): string[] {
  const sim = fight(
    listed.map((who) => {
      const here = cast[who];
      if (!here) throw new Error(`There is no fighter ${String(who)}`);
      return placed(here);
    }),
  );
  const idOf = (who: number) => listed.indexOf(who);
  const seen: string[] = [];
  for (let tick = 1; tick < ticks; tick += 1) {
    step(sim, commandsAt(sim, tick));
    const state = [0, 1, 2].map((who) => {
      const id = idOf(who);
      // Whom a use has hit is told in the order it found them.
      const fighter = describeCombat(sim, id);
      const { position, facing, dead } = sim.characters[id] ?? {};
      const struck = fighter.struck.map((other) => listed[other]).sort();
      const target = listed[fighter.target] ?? -1;
      const felledBy = listed[fighter.felledBy ?? -1] ?? -1;
      return { ...fighter, struck, target, felledBy, position, facing, dead };
    });
    seen.push(JSON.stringify([state, sim.events.map((event) => told(event, listed)).sort()]));
  }
  return seen;
}

/** Plays the orders with the three listed this way. */
function play(listed: readonly number[], given: readonly Order[], energy: number): string[] {
  const [warrior, ...goblins] = HERE;
  const cast = [{ ...warrior, stats: { ...WARRIOR, energy } }, ...goblins];
  const idOf = (who: number) => listed.indexOf(who);
  let dodged = false;
  return watch(cast, listed, 260, (sim, tick) => {
    const now = given.filter((order) => order.tick === tick);
    const commands = commandsFor(sim, listed, now);
    // A dodge takes its way as it starts: after that the Warrior stands.
    if (dodged) commands.unshift(move(idOf(0), 0, 0));
    dodged = now.some((order) => order.who === 0 && order.act === 'dodge');
    return commands;
  });
}

/** Plays it every way round, expects the same of each, and gives what the first listing left. */
function everyWayRound(playListed: (listed: readonly number[]) => string[]): string[] {
  const [straight = [], ...others] = LISTINGS;
  const first = playListed(straight);
  for (const listed of others) expect(playListed(listed)).toEqual(first);
  return first;
}

/** How often an event of this kind is in what was seen. */
const timesIn = (seen: readonly string[], what: string): number =>
  seen.join().split(`\\"kind\\":\\"${what}\\"`).length - 1;

function count(seen: readonly string[]): void {
  const times = (what: string) => timesIn(seen, what);
  met.hits += times('hit');
  met.parries += times('parried');
  // A block that breaks the guard is told as that.
  met.blocks += times('blocked') + times('guardBroken');
  met.dodges += times('dodged');
  met.staggers += times('staggered');
}

/** What one of the three does in the fight around a shared blow, and from which tick. */
const part = <T extends string>(act: T, from: number, to: number) =>
  fc.record({ act: fc.constant(act), tick: fc.integer({ min: from, max: to }) });

/** The goblins often begin on the same tick, so that their blows land together. */
const goblinPart = fc.record({
  act: fc.constantFrom('stab', 'stab', 'stab', 'guard', 'stand'),
  tick: fc.constantFrom(5, 5, 5, 3, 9),
  degrees: between(18, 40),
  distance: between(1.2, 1.9),
  health: fc.integer({ min: 10, max: 60 }),
});

const shared = fc.record({
  // A Cleave begun early lands as the goblins' strikes do. A guard may be up in time, or too late.
  warrior: fc.oneof(part('cleave', 2, 8), part('guard', 2, 28)),
  health: fc.integer({ min: 5, max: 40 }),
  energy: fc.integer({ min: 5, max: 100 }),
  goblins: fc.tuple(goblinPart, goblinPart),
});

/** A point so many metres from the origin, so many degrees round from +x. */
function around(degrees: number, distance: number): { x: number; z: number } {
  const way = (degrees * Math.PI) / 180;
  return { x: distance * Math.cos(way), z: distance * Math.sin(way) };
}

type Scene = typeof shared extends fc.Arbitrary<infer Drawn> ? Drawn : never;

/** A Warrior with a goblin ahead to each side, both within reach of one Cleave. */
function sharedCast({ health, energy, goblins }: Scene): Placed[] {
  return [
    { stats: { ...WARRIOR, health, energy }, skills: [CLEAVE] },
    ...goblins.map((goblin, index) => {
      const degrees = index === 0 ? goblin.degrees : -goblin.degrees;
      return {
        stats: { ...GOBLIN, health: goblin.health },
        skills: [STAB],
        ...around(degrees, goblin.distance),
        facing: (degrees + 180 + 360) % 360,
      };
    }),
  ];
}

/** One who dodges, one who leaps and one who walks, each to the middle from its own side. */
const meetingOfThree = fc.record({
  turn: between(0, 360),
  apart: fc.tuple(between(90, 150), between(210, 270)),
  distances: fc.tuple(between(1.2, 2.2), between(1.6, 2.4), between(1, 2)),
  dodges: fc.integer({ min: 30, max: 55 }),
  lunges: fc.integer({ min: 2, max: 8 }),
  walks: fc.integer({ min: 2, max: 45 }),
});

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

  it('decides nothing about a blow that two share', async () => {
    const often = { together: 0, onHim: 0, trades: 0, breaks: 0, deaths: 0 };
    await fc.assert(
      fc.property(shared, (scene) => {
        const cast = sharedCast(scene);
        const script = [scene.warrior, ...scene.goblins];
        const seen = everyWayRound((listed) =>
          watch(cast, listed, 90, (_, tick) =>
            script.flatMap(({ act, tick: at }, who) => {
              const id = listed.indexOf(who);
              if (tick !== at || act === 'stand') return [];
              if (act === 'guard') return [guard(id)];
              return [use(id, act === 'cleave' ? CLEAVE : STAB)];
            }),
          ),
        );

        for (const line of seen) {
          const [, events] = JSON.parse(line) as [unknown, string[]];
          const blows = events
            .map((event) => JSON.parse(event) as { kind: string; character: number; by: number })
            .filter(({ kind }) => kind === 'hit' || kind === 'blocked');
          const onGoblins = blows.filter(({ character }) => character !== 0).length;
          const onHim = blows.length - onGoblins;
          if (onGoblins === 2) often.together += 1;
          if (onHim === 2) often.onHim += 1;
          if (onGoblins > 0 && onHim > 0) often.trades += 1;
        }
        // A broken guard is told as a block, so it shows in the state.
        if (seen.some((line) => line.includes('"energy":0,'))) often.breaks += 1;
        often.deaths += timesIn(seen, 'died');
      }),
      RUNS,
    );

    for (const [what, times] of Object.entries(often)) expect(times, what).toBeGreaterThan(5);
  });

  it('decides nothing about a meeting of three bodies', async () => {
    // Which two came to touch, over all the meetings.
    const touched = [0, 0, 0];
    await fc.assert(
      fc.property(meetingOfThree, ({ turn, apart, distances, dodges, lunges, walks }) => {
        const degrees = [turn, turn + apart[0], turn + apart[1]];
        const cast = [
          { stats: WARRIOR, skills: [CLEAVE] },
          { stats: GOBLIN, skills: [LUNGE] },
          { stats: GOBLIN, skills: [STAB] },
        ].map((fighter, who) => ({
          ...fighter,
          ...around(degrees[who] ?? 0, distances[who] ?? 0),
          facing: ((degrees[who] ?? 0) + 180) % 360,
        }));
        const towards = (who: number) => around((degrees[who] ?? 0) + 180, 1);

        const seen = everyWayRound((listed) => {
          const [he, leaper, walker] = [0, 1, 2].map((who) => listed.indexOf(who));
          if (he === undefined || leaper === undefined || walker === undefined) {
            throw new Error('A meeting of three needs three');
          }
          return watch(cast, listed, 100, (_, tick) => {
            const commands: Command[] = [];
            if (tick === walks) commands.push(move(walker, towards(2).x, towards(2).z));
            if (tick === lunges) commands.push(aim(leaper, 0, 0), use(leaper, LUNGE));
            if (tick === dodges) commands.push(move(he, towards(0).x, towards(0).z), dodge(he));
            // A dodge takes its way as it starts: after that the Warrior stands.
            if (tick === dodges + 1) commands.push(move(he, 0, 0));
            return commands;
          });
        });

        const states = seen.map(
          (line) => (JSON.parse(line) as [{ position: { x: number; z: number } }[]])[0],
        );
        const pairs = [
          [0, 1],
          [0, 2],
          [1, 2],
        ] as const;
        for (const [index, [a, b]] of pairs.entries()) {
          const touch = states.some((state) => {
            const one = state[a]?.position;
            const other = state[b]?.position;
            if (!one || !other) return false;
            const radii = (cast[a]?.stats.radius ?? 0) + (cast[b]?.stats.radius ?? 0);
            return Math.hypot(one.x - other.x, one.z - other.z) < radii + 0.03;
          });
          if (touch) touched[index] = (touched[index] ?? 0) + 1;
        }
      }),
      RUNS,
    );

    for (const [index, times] of touched.entries()) {
      expect(times, `pair ${String(index)}`).toBeGreaterThan(5);
    }
  });
});

describe('two hands at one door', () => {
  const DOORWAY: RoomDoorway = {
    centre: { x: 0, y: 1.5, z: 0 },
    size: { x: 0.3, y: 3, z: 2 },
    between: [0, 1],
    door: 'shut',
  };
  /** A brazier beyond the doorway, which a hand takes 48 ticks to put out. */
  const BRAZIER = { source: source(), position: { x: 0.4, y: 1.5, z: 0 } };

  /**
   * Plays two Warriors on the two sides of a door, listed this way, and gives what was told of the
   * door and the brazier, by who of the two it was.
   */
  function atTheDoor(
    listed: readonly number[],
    { door, lights = [] }: { door: RoomDoorway['door']; lights?: (typeof BRAZIER)[] },
    script: (idOf: (who: number) => number) => Readonly<Record<number, readonly Command[]>>,
  ) {
    const cast: Placed[] = [{ x: -0.8 }, { x: 1.2, facing: 180 }];
    const sim = createSim({
      seed: 1,
      world: new FakeWorld([]),
      lights,
      rules: RULES,
      characters: listed.map((who) => placed(cast[who] ?? {})),
      doorways: [{ ...DOORWAY, door }],
    });
    return playScript(
      sim,
      60,
      script((who) => listed.indexOf(who)),
    ).flatMap((event) => {
      if (event.kind !== 'opened' && event.kind !== 'shut' && event.kind !== 'quenched') return [];
      return [[event.tick, event.kind, listed[event.character]]];
    });
  }

  const interact = (character: number): Command => ({ kind: 'interact', character });

  it.each([[[0, 1]], [[1, 0]]])(
    'are done on one tick: the nearer has opened it, listed %j',
    (listed) => {
      const told = atTheDoor(listed, { door: 'shut' }, (idOf) => ({
        1: [interact(idOf(0)), interact(idOf(1))],
      }));

      expect(told).toEqual([[31, 'opened', 0]]);
    },
  );

  it.each([[[0, 1]], [[1, 0]]])(
    'meet the door as it stood when one shuts it and one reaches through, %j',
    (listed) => {
      // A brazier takes 48 ticks and a door 30, so both are done on tick 49.
      const told = atTheDoor(listed, { door: 'open', lights: [BRAZIER] }, (idOf) => ({
        1: [{ kind: 'aim', character: idOf(0), x: 0.4, z: 0 }, interact(idOf(0))],
        19: [{ kind: 'aim', character: idOf(1), x: 0.16, z: 0 }, interact(idOf(1))],
      }));

      expect(told.sort()).toEqual([
        [49, 'quenched', 0],
        [49, 'shut', 1],
      ]);
    },
  );
});

describe('a press to shut a door on a tick on which a torch moves', () => {
  const DOORWAY: RoomDoorway = {
    centre: { x: 0, y: 1.5, z: 0 },
    size: { x: 0.3, y: 3, z: 2 },
    between: [0, 1],
    door: 'open',
  };
  /** Who shuts, who starts with a torch in his hand, and who picks it up. */
  const SHUTTER = 0;
  const BEARER = 1;
  const TAKER = 2;

  /**
   * Plays the three, listed every way round, and gives what was told of the door, of refusals and of
   * what was taken, by who it was. The same must be told of every listing.
   */
  function told(
    bearer: Placed & { readonly y?: number },
    script: (idOf: (who: number) => number) => Readonly<Record<number, readonly Command[]>>,
    rules = RULES,
  ): unknown[] {
    const cast = [{ x: -0.8 }, bearer, { x: 0.8, facing: 180 }];
    const [first = [], ...others] = LISTINGS.map((listed) => {
      const sim = createSim({
        seed: 1,
        world: new FakeWorld([]),
        lights: [
          { source: source(), position: { x: 0, y: 0, z: 0 }, carriedBy: listed.indexOf(BEARER) },
        ],
        rules,
        characters: listed.map((who) => {
          const { y = 0, ...here } = cast[who] ?? {};
          const spawn = placed(here);
          return { ...spawn, position: { ...spawn.position, y } };
        }),
        doorways: [DOORWAY],
      });
      return playScript(
        sim,
        90,
        script((who) => listed.indexOf(who)),
      )
        .flatMap((event) => {
          const { tick, kind } = event;
          if (kind !== 'shut' && kind !== 'took' && kind !== 'refused') return [];
          const what = kind === 'refused' ? event.reason : kind;
          return [[tick, what, listed[event.character]]];
        })
        .sort();
    });
    for (const other of others) expect(other).toEqual(first);
    return first;
  }

  const interact = (character: number): Command => ({ kind: 'interact', character });
  const atHandle = (character: number): Command => ({
    kind: 'aim',
    character,
    x: -0.16,
    z: 0,
  });

  it('is judged when the hand is done if one throws through the doorway', () => {
    expect(
      told({ x: 1.6, z: 0.6, facing: 180 }, (idOf) => ({
        2: [
          atHandle(idOf(SHUTTER)),
          interact(idOf(SHUTTER)),
          aim(idOf(BEARER), -3, 0),
          { kind: 'throw', character: idOf(BEARER) },
        ],
      })),
    ).toEqual([[32, 'blocked', SHUTTER]]);
  });

  // From above the doorway: no body beside it holds a torch far enough over it.
  const ABOVE = { x: 0.2, y: 5, facing: 180 };
  /** Where the torch lies that is let go from there. */
  const atTorch = (character: number): Command => ({ kind: 'aim', character, x: -0.05, z: 0.25 });

  it('is judged when the hand is done if one lets a torch go into the doorway', () => {
    expect(
      told(ABOVE, (idOf) => ({
        2: [
          atHandle(idOf(SHUTTER)),
          interact(idOf(SHUTTER)),
          { kind: 'drop', character: idOf(BEARER) },
        ],
      })),
    ).toEqual([[32, 'blocked', SHUTTER]]);
  });

  it('takes the door and not a torch that another lets go on that tick', () => {
    // He aims where the torch comes to lie, which the later listed would find there already.
    expect(
      told(ABOVE, (idOf) => ({
        2: [
          atTorch(idOf(SHUTTER)),
          interact(idOf(SHUTTER)),
          { kind: 'drop', character: idOf(BEARER) },
        ],
      })),
    ).toEqual([[32, 'blocked', SHUTTER]]);
  });

  it('is begun if one picks the torch out of the doorway on that tick', () => {
    // Picking up takes 36 ticks, so the doorway is free from tick 39.
    expect(
      told(ABOVE, (idOf) => ({
        2: [{ kind: 'drop', character: idOf(BEARER) }],
        3: [atTorch(idOf(TAKER)), interact(idOf(TAKER))],
        39: [atHandle(idOf(SHUTTER)), interact(idOf(SHUTTER))],
      })),
    ).toEqual([
      [39, 'took', TAKER],
      [69, 'shut', SHUTTER],
    ]);
  });

  it('is blocked when one picks the torch up on the tick on which the hand is done', () => {
    const quick = {
      ...RULES,
      combat: { ...RULES.combat, hand: { ...RULES.combat.hand, pickUp: 0.2 } },
    };
    expect(
      told(
        ABOVE,
        (idOf) => ({
          1: [atHandle(idOf(SHUTTER)), interact(idOf(SHUTTER))],
          2: [{ kind: 'drop', character: idOf(BEARER) }],
          19: [atTorch(idOf(TAKER)), interact(idOf(TAKER))],
        }),
        quick,
      ),
    ).toEqual([
      [31, 'blocked', SHUTTER],
      [31, 'took', TAKER],
    ]);
  });
});

describe('a potion that is finished on the tick of a blow', () => {
  const RULES_WITH_ITEMS = {
    ...RULES,
    items: {
      'healing-potion': {
        id: 'healing-potion',
        name: 'Healing potion',
        piece: 'flask',
        slot: 'potion' as const,
        most: 2,
        drink: { seconds: 1, heals: 40, gives: null },
        wield: null,
        throw: null,
      },
    },
  };

  it.each([[[0, 1]], [[1, 0]]])('is drunk before the blow lands, listed %j', (listed) => {
    // A Stab begun 24 ticks before the potion is done can first hit on that tick.
    const cast: Placed[] = [
      { stats: { ...WARRIOR, health: 100 } },
      { stats: GOBLIN, x: 1.2, facing: 180 },
    ];
    const sim = createSim({
      seed: 1,
      world: new FakeWorld([]),
      lights: [],
      rules: RULES_WITH_ITEMS,
      characters: listed.map((who) => ({
        ...placed(cast[who] ?? {}),
        ...(who === 0 && { carries: ['healing-potion'] }),
      })),
    });
    const he = listed.indexOf(0);
    const goblin = listed.indexOf(1);
    const drinker = (sim as RunningSim).combat[he];
    if (drinker) drinker.health = 50;

    const events = playScript(sim, 61, {
      1: [{ kind: 'use', character: he, skill: 'healing-potion' }],
      37: [use(goblin, STAB)],
    }).flatMap(({ kind, tick }) => (kind === 'drank' || kind === 'hit' ? [[tick, kind]] : []));

    expect(events).toEqual([
      [61, 'drank'],
      [61, 'hit'],
    ]);
    expect(describeCombat(sim, he).health).toBe(50 + 40 - STAB.damage);
  });
});

describe('two doors and a pile listed either way round', () => {
  const doorways: RoomDoorway[] = [-1.5, 1.5].map((z) => ({
    centre: { x: 0, y: 1.5, z },
    size: { x: 0.3, y: 3, z: 2 },
    between: [0, 1],
    door: 'shut',
  }));
  const PILE = [barrel(-1, -0.9), barrel(-1, 0.9)];

  /** Where each thing is and how it stands, on every second of a fire from the pile. */
  function burnt(turned: boolean): string[] {
    const given = turned ? [...doorways].reverse() : doorways;
    const pile = turned ? [...PILE].reverse() : PILE;
    const burnables = [...pile, ...given.map(doorThing)];
    const sim = createSim({
      seed: 1,
      world: new FakeWorld(PILE.map(boxOf)),
      lights: [pyre(-2, -0.9)],
      rules: SCORCHING,
      burnables,
      doorways: given,
    });
    const told: string[] = [];
    for (let tick = 1; tick <= 1800; tick += 1) {
      step(sim);
      if (tick % 60 !== 0) continue;
      const stands = burnables.map(({ position: { x, z } }, thing) => {
        const now = burnableOf(sim, thing) ?? expect.fail();
        return `${String(x)} ${String(z)} ${now.stage} ${String(now.fuel)} ${String(now.light)}`;
      });
      told.push(stands.sort().join('; '));
    }
    return told;
  }

  it('burn the same', () => {
    const one = burnt(false);

    expect(one.at(-1)).toContain('burnt');
    expect(burnt(true)).toEqual(one);
  });
});
