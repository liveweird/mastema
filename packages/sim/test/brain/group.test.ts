// A brain among more than two: it knows of everyone, friend and foe, by its senses alone, and who
// is listed first decides nothing. docs/design/ai.md says the same in words.
import type { Character, Skill, UtilityPersonality } from '@mastema/contracts';
import { describe, expect, it } from 'vitest';

import { type CharacterSpawn, type Command, createSim, type Sim, step } from '../../src';
import { createRng } from '../../src/rng';
import type { RunningSim } from '../../src/sim';
import { FakeWorld } from '../../src/testing/fake-world';
import {
  aim,
  BASH,
  CLEAVE,
  GOBLIN,
  guard,
  placed,
  type Placed,
  RULES,
  SMASH,
  use,
  WARRIOR,
} from '../combat/fixtures';
import { RUNS } from '../fixtures';
import {
  decisionOf,
  fc,
  LIT,
  mindOf,
  only,
  ordersOf,
  personalityOf,
  runFor,
  seeds,
  viewOf,
} from './scenes';

/** One of the cast: a goblin that thinks, or somebody whom the test drives. */
interface Member extends Placed {
  readonly personality?: UtilityPersonality;
}

/** A goblin that is held where it is put, so that a scene keeps its shape. */
const ROOTED: Character = { ...GOBLIN, speed: { sneak: 0, walk: 0, run: 0 } };

/** A Cleave slow enough for a second one to show before the guard must be up. */
const SLOW: Skill = { ...CLEAVE, windup: 0.9 };
/** How late the goblin learns of things, in ticks. */
const REACTION = 12;

/** A place so many degrees round from +x, facing the middle. */
function at(degrees: number, distance: number): { x: number; z: number; facing: number } {
  const way = (degrees * Math.PI) / 180;
  return {
    x: distance * Math.cos(way),
    z: distance * Math.sin(way),
    facing: (degrees + 180) % 360,
  };
}

const thinker = (personality: UtilityPersonality, rest: Placed = {}): Member => ({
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
function gather(
  cast: readonly Member[],
  listed: readonly number[] = [...cast.keys()],
  world = new FakeWorld([]),
  seed = 1,
): { sim: Sim; idOf: (who: number) => number } {
  const characters = listed.map((who) => {
    const member = cast[who];
    if (!member) throw new Error(`There is no member ${String(who)}`);
    return spawnOf(member);
  });
  const sim = createSim({ seed, world, lights: LIT, rules: RULES, characters });
  return { sim, idOf: (who) => listed.indexOf(who) };
}

/** Every event of so many ticks, with the tick. */
function eventsOf(sim: Sim, ticks: number, orders: (tick: number) => Command[]) {
  const events: (Sim['events'][number] & { tick: number })[] = [];
  runFor(sim, ticks, orders, () => {
    for (const event of sim.events) events.push({ ...event, tick: sim.tick });
  });
  return events;
}

const strike = (id: number, skill: Skill, x = 0, z = 0): Command[] => [
  aim(id, x, z),
  use(id, skill),
];

/** What a player of a cast of three may press: nothing that moves him, so that only the goblin moves. */
const press = fc.record({
  who: fc.constantFrom(1, 2),
  act: fc.constantFrom('cleave', 'bash', 'smash', 'guard', 'lower'),
});
const presses = fc.array(fc.array(press, { maxLength: 2 }), { minLength: 50, maxLength: 50 });
type Presses = typeof presses extends fc.Arbitrary<infer Drawn> ? Drawn : never;

/** The commands of a tick: every tenth of a second, whoever is a foe strikes at the goblin. */
function pressed(sim: Sim, idOf: (who: number) => number, given: Presses, tick: number): Command[] {
  if (tick % 6 !== 0) return [];
  return (given[tick / 6 - 1] ?? []).flatMap(({ who, act }) => {
    const id = idOf(who);
    if (sim.characters[id]?.control === 'brain') return [];
    const goblin = sim.characters[idOf(0)]?.position ?? { x: 0, z: 0 };
    if (act === 'guard' || act === 'lower') return [guard(id, act === 'guard')];
    const skill = act === 'cleave' ? CLEAVE : act === 'bash' ? BASH : SMASH;
    return strike(id, skill, goblin.x, goblin.z);
  });
}

/** What the goblin did on the last tick, and how everyone is, by their places in the cast. */
function told(sim: Sim, idOf: (who: number) => number): string {
  const { characters, combat } = sim as RunningSim;
  const id = idOf(0);
  const { option, why, scores } = decisionOf(sim, id);
  const orders = ordersOf(sim)
    .filter(({ character }) => character === id)
    .map((order) => ({ ...order, character: 0 }));
  const all = [0, 1, 2].map((who) => [
    characters[idOf(who)]?.position,
    characters[idOf(who)]?.facing,
    combat[idOf(who)]?.health,
    combat[idOf(who)]?.action,
  ]);
  return JSON.stringify([all, option, why, scores, orders]);
}

describe('a brain among more than two', () => {
  it('knows of an ally what it has seen of it, and takes it for no enemy', () => {
    const cast = [
      thinker(personalityOf(), { facing: 0 }),
      { stats: GOBLIN, x: 2, z: 1 },
      { stats: WARRIOR, x: 6, facing: 180 },
    ];
    const { sim } = gather(cast);
    runFor(sim, 30);

    const { others, foe } = viewOf(sim, 0);
    expect(others.map(({ id, hostile }) => [id, hostile])).toEqual([
      [1, false],
      [2, true],
    ]);
    expect(others[0]?.known).toMatchObject({ seen: true, place: { x: 2, z: 1 } });
    expect(foe?.id).toBe(2);
  });

  it.each([
    ['a foe', WARRIOR],
    ['an ally', GOBLIN],
  ])('%s it has not noticed changes none of its commands', async (_what, stats) => {
    // A wall close behind the goblin: who stands behind it, and is still, is neither seen nor heard.
    const wall = new FakeWorld([
      { centre: { x: -0.8, y: 1.5, z: 0 }, size: { x: 0.1, y: 3, z: 200 } },
    ]);
    const castWith = (x: number) => [
      thinker(personalityOf()),
      { stats: WARRIOR, x: 5, facing: 180 },
      { stats, x },
    ];
    const orders = fc.array(fc.constantFrom('cleave', 'guard', 'lower', 'walk', 'none'), {
      minLength: 40,
      maxLength: 40,
    });
    await fc.assert(
      fc.property(seeds, orders, (seed, given) => {
        // It is near in one run, and far away in the other.
        const near = gather(castWith(-1.5), [0, 1, 2], wall, seed).sim;
        const far = gather(castWith(-40), [0, 1, 2], wall, seed).sim;
        for (let tick = 1; tick <= 240; tick += 1) {
          const act = tick % 6 === 0 ? given[tick / 6 - 1] : 'none';
          const commands: Command[] = [];
          if (act === 'cleave') commands.push(use(1, CLEAVE));
          if (act === 'guard' || act === 'lower') commands.push(guard(1, act === 'guard'));
          if (act === 'walk')
            commands.push({ kind: 'move', character: 1, x: -1, z: 1, pace: 'run' });
          const mine = (sim: Sim) => {
            runFor(sim, 1, () => commands);
            return ordersOf(sim).filter(({ character }) => character === 0);
          };
          expect(mine(near)).toEqual(mine(far));
        }
      }),
      { ...RUNS, numRuns: 25 },
    );
  });

  it('it guards against the blow that lands first', () => {
    for (const listed of [
      [0, 1, 2],
      [0, 2, 1],
    ]) {
      const cast = [
        thinker(
          personalityOf({ weights: only('block'), timingError: 0, lapses: 0, parryShare: 0 }),
          {
            // Enough to block both, whatever a block costs.
            stats: { ...ROOTED, energy: 500 },
          },
        ),
        { stats: WARRIOR, ...at(0, 1.8) },
        { stats: WARRIOR, ...at(130, 1.8) },
      ];
      const { sim, idOf } = gather(cast, listed);
      // The Smash begins first and lands last.
      const events = eventsOf(sim, 130, (tick) => {
        if (tick === 55) return strike(idOf(1), SMASH);
        return tick === 60 ? strike(idOf(2), CLEAVE) : [];
      });

      const met = events.filter(({ kind }) => ['blocked', 'parried', 'hit'].includes(kind));
      expect(met.map((event) => [event.kind, 'by' in event && event.by])).toEqual([
        ['blocked', idOf(2)],
        ['blocked', idOf(1)],
      ]);
    }
  });

  it('two blows from two sides at once ask for a dodge or a step back', () => {
    const cast = [
      thinker(personalityOf({ weights: only('block', 'dodge'), lapses: 0 }), { stats: ROOTED }),
      { stats: WARRIOR, ...at(0, 1.8) },
      { stats: WARRIOR, ...at(180, 1.8) },
    ];
    const { sim } = gather(cast);
    runFor(
      sim,
      100,
      (tick) => (tick === 60 ? [...strike(1, CLEAVE), ...strike(2, CLEAVE)] : []),
      () => {
        if (sim.tick !== 74) return;
        const { option, scores } = decisionOf(sim, 0);
        expect(scores.block).toEqual({ score: 0, why: 'blows come from two sides' });
        expect(scores.dodge.why).toBe('blows come from two sides');
        expect(option).toBe('dodge');
      },
    );
    expect.assertions(3);
  });

  it.each([0, 3, 6, 10].flatMap((late) => [0, 1].map((parries) => [late, parries] as const)))(
    'a second blow from behind, begun %i ticks later, is dodged too (means to parry: %i)',
    (late, parryShare) => {
      const personality = personalityOf({
        weights: only('block', 'dodge'),
        randomness: 0,
        lapses: 0,
        timingError: 0,
        parryShare,
      });
      const cast = [
        thinker(personality, { stats: { ...ROOTED, energy: 500 } }),
        { stats: WARRIOR, skills: [SLOW], ...at(0, 1.8) },
        { stats: WARRIOR, skills: [SLOW], ...at(180, 1.8) },
      ];
      const { sim } = gather(cast);
      let dodges = 0;
      const events = eventsOf(sim, 160, (tick) => {
        if (dodges === 0 && tick > 1 && decisionOf(sim, 0).option === 'dodge') dodges = sim.tick;
        return [
          ...(tick === 60 ? strike(1, SLOW) : []),
          ...(tick === 60 + late ? strike(2, SLOW) : []),
        ];
      });

      // Not before it has seen the second blow, one reaction after it began, and at once then.
      expect(dodges).toBeGreaterThanOrEqual(60 + late + REACTION);
      expect(dodges).toBeLessThanOrEqual(60 + late + REACTION + 3);
      expect(events.filter(({ kind }) => kind === 'hit')).toEqual([]);
    },
  );

  it('blocks one of two blows when it cannot dodge', () => {
    const cast = [
      thinker(personalityOf({ weights: only('block', 'dodge'), lapses: 0, parryShare: 0 }), {
        stats: { ...ROOTED, energy: 500, dodge: { ...GOBLIN.dodge, energy: 600 } },
      }),
      { stats: WARRIOR, ...at(0, 1.8) },
      { stats: WARRIOR, ...at(180, 1.8) },
    ];
    const { sim } = gather(cast);
    const events = eventsOf(sim, 100, (tick) =>
      tick === 60 ? [...strike(1, CLEAVE), ...strike(2, CLEAVE)] : [],
    );

    const met = events.filter(({ kind }) => kind === 'blocked' || kind === 'hit');
    expect(met.map(({ kind }) => kind).sort()).toEqual(['blocked', 'hit']);
  });

  it('does not strike while the blow of another than it fights is coming', () => {
    const cast = [
      thinker(personalityOf({ weights: only('attack'), lapses: 0 }), { stats: ROOTED }),
      { stats: WARRIOR, ...at(0, 1.5) },
      { stats: WARRIOR, ...at(90, 1.9) },
    ];
    const { sim } = gather(cast);
    // The Smash is under way when the goblin becomes alerted and makes its first choice.
    let first: ReturnType<typeof decisionOf> | undefined;
    runFor(
      sim,
      60,
      (tick) => (tick === 30 ? strike(2, SMASH) : []),
      () => {
        if (!first && decisionOf(sim, 0).option !== 'none') first = decisionOf(sim, 0);
      },
    );

    expect(viewOf(sim, 0).foe?.id).toBe(1);
    expect(first?.scores.attack).toEqual({ score: 0, why: 'a blow is coming' });
  });

  it('dodges away from the one who strikes, not from the one it fights', () => {
    const cast = [
      thinker(personalityOf({ weights: only('dodge'), lapses: 0, timingError: 0 }), {
        stats: ROOTED,
      }),
      { stats: WARRIOR, ...at(0, 1.5) },
      { stats: WARRIOR, ...at(180, 1.9) },
    ];
    const { sim } = gather(cast);
    runFor(sim, 100, (tick) => (tick === 60 ? strike(2, CLEAVE) : []));

    expect(sim.characters[0]?.position.x).toBeGreaterThan(1);
  });

  it('leaves a foe that has fallen at once, though it chose him a moment ago', () => {
    const cast = [
      thinker(personalityOf({ weights: only('attack') }), { stats: ROOTED }),
      { stats: { ...WARRIOR, health: 1 }, ...at(0, 1.5) },
      { stats: WARRIOR, ...at(40, 1.8) },
    ];
    const { sim } = gather(cast);
    let fell = 0;
    for (let tick = 1; tick <= 200 && (fell === 0 || sim.tick < fell + REACTION + 2); tick += 1) {
      // It is always within the half second for which it keeps a choice.
      mindOf(sim, 0).foeSince = sim.tick;
      step(sim, []);
      if (sim.characters[1]?.dead && fell === 0) fell = sim.tick;
    }

    expect(fell).toBeGreaterThan(0);
    expect(viewOf(sim, 0).foe?.id).toBe(2);
  });

  it('with two foes near it backs to where both are in its guard arc, when there is room', () => {
    const cast = [
      thinker(personalityOf({ weights: only('retreat'), keepDistance: 5 })),
      { stats: WARRIOR, ...at(70, 1.5) },
      { stats: WARRIOR, ...at(-70, 1.5) },
    ];
    const { sim } = gather(cast);
    // Until it is as far from them as it keeps, and then it only circles.
    runFor(sim, 100);

    const [goblin, ...foes] = sim.characters;
    if (!goblin) throw new Error('There is no goblin');
    for (const { position } of foes) {
      const x = position.x - goblin.position.x;
      const z = position.z - goblin.position.z;
      const along = (x * goblin.facing.x + z * goblin.facing.z) / Math.hypot(x, z);
      expect(Math.acos(Math.min(1, along)) * (180 / Math.PI)).toBeLessThan(GOBLIN.guard.arc / 2);
    }
    expect(goblin.position.x).toBeLessThan(-1);
    expect(Math.abs(goblin.position.z)).toBeLessThan(0.5);
  });

  it('a blow that catches two scores above one that catches one', () => {
    const scoreWith = (degrees: number): number => {
      const cast = [
        thinker(personalityOf({ weights: only('attack') }), { stats: ROOTED, skills: [CLEAVE] }),
        { stats: WARRIOR, ...at(0, 1.6) },
        { stats: WARRIOR, ...at(degrees, 1.7) },
      ];
      const { sim } = gather(cast);
      let score = 0;
      runFor(sim, 90, undefined, () => {
        if (score === 0 && decisionOf(sim, 0).option === 'attack') {
          score = decisionOf(sim, 0).scores.attack.score;
        }
      });
      return score;
    };

    const one = scoreWith(180);
    expect(one).toBeGreaterThan(0);
    expect(scoreWith(35)).toBeGreaterThan(one);
  });

  it('it walks round an ally that stands in its way', () => {
    const cast = [
      thinker(personalityOf({ weights: only('approach'), keepDistance: 2 })),
      { stats: GOBLIN, x: 1.5 },
      { stats: WARRIOR, x: 6, facing: 180 },
    ];
    const { sim } = gather(cast);
    let aside = 0;
    let nearest = Infinity;
    runFor(sim, 240, undefined, () => {
      const [goblin, ally] = sim.characters;
      if (!goblin || !ally) throw new Error('There are not two goblins');
      aside = Math.max(aside, Math.abs(goblin.position.z));
      const x = goblin.position.x - ally.position.x;
      nearest = Math.min(nearest, Math.hypot(x, goblin.position.z - ally.position.z));
    });

    const [goblin, , warrior] = sim.characters;
    if (!goblin || !warrior) throw new Error('There is no goblin or no warrior');
    expect(warrior.position.x - goblin.position.x).toBeLessThan(3);
    expect(aside).toBeGreaterThan(GOBLIN.radius);
    // It went round, and did not come to lean on its ally.
    expect(nearest).toBeGreaterThan(2 * GOBLIN.radius);
  });

  it('turns to one who is open, and keeps to him for half a second', () => {
    const cast = [
      thinker(personalityOf({ weights: only('block') }), { stats: ROOTED }),
      { stats: WARRIOR, ...at(0, 1.5) },
      // One who recovers from his blow for less than half a second.
      { stats: WARRIOR, skills: [{ ...CLEAVE, recovery: 0.4 }], ...at(40, 1.8) },
    ];
    const { sim } = gather(cast);
    const changes: [number, number][] = [];
    // He strikes away from the goblin.
    runFor(
      sim,
      160,
      (tick) => (tick === 60 ? strike(2, CLEAVE, 5, 5) : []),
      () => {
        const foe = viewOf(sim, 0).foe?.id ?? -1;
        if (sim.tick > 45 && changes.at(-1)?.[1] !== foe) changes.push([sim.tick, foe]);
      },
    );

    expect(changes.map(([, foe]) => foe)).toEqual([1, 2, 1]);
    const [, [to], [back]] = changes as [[number, number], [number, number], [number, number]];
    expect(back - to).toBe(30);
  });
});

/** Every way to list three. */
const LISTINGS = [
  [0, 1, 2],
  [0, 2, 1],
  [1, 0, 2],
  [1, 2, 0],
  [2, 0, 1],
  [2, 1, 0],
];

describe('the order of the list, with three', { timeout: 60_000 }, () => {
  it('listing the foes the other way round changes nothing', async () => {
    const cast = [
      thinker(personalityOf()),
      { stats: WARRIOR, ...at(20, 2.6) },
      { stats: WARRIOR, ...at(-35, 2.2) },
    ];
    let blows = 0;
    await fc.assert(
      fc.property(seeds, presses, (seed, given) => {
        // The goblin keeps its place in the list, and so its own chance.
        const one = gather(cast, [0, 1, 2], new FakeWorld([]), seed);
        const other = gather(cast, [0, 2, 1], new FakeWorld([]), seed);
        for (let tick = 1; tick <= 300; tick += 1) {
          step(one.sim, pressed(one.sim, one.idOf, given, tick));
          step(other.sim, pressed(other.sim, other.idOf, given, tick));
          expect(told(other.sim, other.idOf)).toBe(told(one.sim, one.idOf));
          blows += one.sim.events.filter(({ kind }) => kind === 'hit' || kind === 'blocked').length;
        }
      }),
      { ...RUNS, numRuns: 30 },
    );
    expect(blows).toBeGreaterThan(30);
  });

  it.each([
    ['two foes', { stats: WARRIOR, ...at(100, 2) }],
    ['an ally and a foe', { stats: GOBLIN, ...at(10, 1.4) }],
  ])('every way round, with %s, the goblin does the same', async (_what, third: Member) => {
    // It scores on every tick, so that its id offsets nothing.
    const cast = [
      thinker(personalityOf({ decideEvery: 1 / 60 })),
      { stats: WARRIOR, ...at(-30, 2.4) },
      third,
    ];
    await fc.assert(
      fc.property(seeds, presses, (seed, given) => {
        const played = LISTINGS.map((listed) => {
          const { sim, idOf } = gather(cast, listed, new FakeWorld([]), seed);
          // The same chance wherever it is listed.
          Object.assign((sim as RunningSim).brains[idOf(0)] ?? {}, { rng: createRng(seed) });
          const lines: string[] = [];
          for (let tick = 1; tick <= 200; tick += 1) {
            step(sim, pressed(sim, idOf, given, tick));
            lines.push(told(sim, idOf));
          }
          return lines;
        });
        for (const lines of played.slice(1)) expect(lines).toEqual(played[0]);
      }),
      { ...RUNS, numRuns: 8 },
    );
  });
});
