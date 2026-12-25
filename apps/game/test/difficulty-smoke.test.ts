// A net for breakage, not the target: that is `make difficulty`, with 2,000 fights.
import { type Command, replay, type Sim } from '@mastema/sim';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { CHARACTERS, entry, PIECES, ROOMS } from '../src/content';
import { boxesOf } from '../src/world/pieces';
import { createWorld, type World } from '../src/world/world';
import { type FightRecord, fightOut, recordFight, runBatch, withBot } from './difficulty/batch';
import {
  FOR_A_CROWD,
  FOR_ALLIES,
  ORC_BRUTE,
  ORC_WARRIOR,
  runKind,
  THREE_GOBLINS,
  TWO_GOBLINS,
} from './difficulty/kinds';
import { reportOn } from './difficulty/report';

const FIGHTS = 100;
const ALL = { from: 1, to: FIGHTS };
/** Of each half of a group kind. */
const GROUPS = 20;
/** The same where all that shows in both halves counts. Goblins that call each other leave him little time to dress a wound. */
const OF_BOTH = 30;
/** Of each orc. */
const ORCS = 40;
const room = entry(ROOMS, 'duel');

describe('100 fights of the bot', () => {
  let records: readonly FightRecord[];
  let world: World;
  beforeAll(async () => {
    records = await runBatch(withBot(room), ALL);
    world = await createWorld(boxesOf(room, PIECES));
  });
  afterAll(() => {
    world.destroy();
  });
  const report = () => reportOn('duel', 'adventurers', records);

  it('end, but for 3 at most, and he wins 65 % to 97 % of them', () => {
    const { fights, rate, timedOut } = report();

    expect(fights).toBe(FIGHTS);
    expect(timedOut).toBeLessThanOrEqual(3);
    expect(rate).toBeGreaterThanOrEqual(65);
    expect(rate).toBeLessThanOrEqual(97);
  });

  it('show every verb and every skill of both sides, each in 5 fights or more', () => {
    const { sides } = report();
    const elsewhere = [...FOR_A_CROWD, ...FOR_ALLIES];
    expect(sides.map(({ character }) => character)).toEqual(['warrior', 'goblin-skirmisher']);

    const rare = sides.flatMap(({ character, verbs, skills }) =>
      Object.entries({ ...verbs, ...skills })
        .filter(([deed, { fights }]) => fights < 5 && !elsewhere.includes(deed))
        .map(([deed, { fights }]) => `${character}: ${deed} in ${String(fights)}`),
    );

    expect(rare).toEqual([]);
  });

  it('give the same report again, byte for byte', async () => {
    const again = reportOn('duel', 'adventurers', await runBatch(withBot(room), ALL));

    expect(JSON.stringify(again)).toBe(JSON.stringify(report()));
  });

  it('replay to the same hashes from the commands he gave', () => {
    for (const { seed, ticks, winner } of records.slice(0, 10)) {
      const { sim, differsAt } = replay(recordFight(room, seed, world), world);

      // The played fight is the measured one, and not merely one that repeats itself.
      expect(differsAt).toBeNull();
      expect(sim.tick).toBe(ticks);
      expect(sim.events).toContainEqual({ kind: 'ended', winner });
    }
  });
});

/** In how many of its fights the Warrior used a skill. */
const fightsWith = ({ sides }: ReturnType<typeof reportOn>, skill: string): number =>
  sides.find(({ character }) => character === 'warrior')?.skills[skill]?.fights ?? 0;

// How often the bot wins them is only watched, by `make difficulty`.
describe.each([TWO_GOBLINS, THREE_GOBLINS])('60 fights of $name', (kind) => {
  it('end, but for 1 at most, and give the same report again, byte for byte', async () => {
    const run = () => runKind(kind, { ofEach: OF_BOTH });
    const fights = await run();
    const report = reportOn(kind.name, 'adventurers', fights);
    const withFlight = fights.filter(({ deeds }) => deeds.some(({ fled }) => fled > 0));

    expect(report.fights).toBe(2 * OF_BOTH);
    expect(report.timedOut).toBeLessThanOrEqual(1);
    expect(fightsWith(report, 'bandage')).toBeGreaterThanOrEqual(5);
    // Goblins run, and no fight ends by time for it.
    expect(withFlight.length).toBeGreaterThanOrEqual(5);
    expect(withFlight.filter(({ timedOut }) => timedOut)).toEqual([]);
    const again = reportOn(kind.name, 'adventurers', await run());
    expect(JSON.stringify(again)).toBe(JSON.stringify(report));
  });
});

// An archer keeps away, so only the first half of a kind is sure to bring a crowd.
it.each([TWO_GOBLINS, THREE_GOBLINS])(
  'the bot uses each skill for a crowd in 5 of 40 fights of the first half of $name',
  async ({ name, parts: [half] }) => {
    if (!half) throw new Error('A group kind has two halves');
    const { room: crowd, timeOut } = half;
    const seeds = { from: 1, to: 2 * GROUPS };

    const report = reportOn(
      name,
      'adventurers',
      await runBatch(withBot(crowd), seeds, { timeOut }),
    );

    for (const skill of FOR_A_CROWD) {
      expect(fightsWith(report, skill), skill).toBeGreaterThanOrEqual(5);
    }
  },
);

// How often the bot wins them is only watched, by `make difficulty`. An orc alone has nobody to roar
// to, and no brain rule chooses a third blow beside the quickest and the hardest: those of an orc
// are `without`, and have to move up once a rule chooses them.
describe.each([
  { kind: ORC_WARRIOR, used: ['orc-hew', 'orc-shield-punch'], without: ['orc-roar'] },
  {
    kind: ORC_BRUTE,
    used: ['brute-slam', 'brute-backhand'],
    without: ['brute-sweep', 'orc-roar'],
  },
])('40 fights of $kind.name', ({ kind, used, without }) => {
  let report: ReturnType<typeof reportOn>;
  const run = async () => reportOn(kind.name, 'adventurers', await runKind(kind, { ofEach: ORCS }));
  beforeAll(async () => {
    report = await run();
  });
  const ofOrc = (skill: string) =>
    report.sides.find(({ character }) => character === kind.name)?.skills[skill];

  it('end, but for 1 at most, and give the same report again, byte for byte', async () => {
    expect(report.fights).toBe(ORCS);
    expect(report.timedOut).toBeLessThanOrEqual(1);
    expect(JSON.stringify(await run())).toBe(JSON.stringify(report));
  });

  it('show each skill that its brain can choose in 5 fights or more, and it hits', () => {
    expect([...used, ...without].sort()).toEqual([...entry(CHARACTERS, kind.name).skills].sort());
    for (const skill of used) {
      expect(ofOrc(skill)?.fights, skill).toBeGreaterThanOrEqual(5);
      expect(ofOrc(skill)?.hits, skill).toBeGreaterThan(0);
    }
  });

  it('show none of the others: nobody hears a roar, and no rule chooses the third blow', () => {
    for (const skill of without) expect(ofOrc(skill)?.fights, skill).toBe(0);
  });
});

it('fights each part of a kind with its seeds, and until its time-out', async () => {
  const [first, second] = TWO_GOBLINS.parts;
  if (!first || !second) throw new Error('A group kind has two halves');
  const brief = {
    ...TWO_GOBLINS,
    parts: [
      { ...first, timeOut: 60 },
      { ...second, timeOut: 30 },
    ],
  };

  const records = await runKind(brief, { ofEach: 2 });

  const notWon = { winner: null, timedOut: true };
  expect(records).toMatchObject([
    { ...notWon, seed: 1, ticks: 60 },
    { ...notWon, seed: 2, ticks: 60 },
    { ...notWon, seed: 1001, ticks: 30 },
    { ...notWon, seed: 1002, ticks: 30 },
  ]);
});

it('one who runs up and only Cleaves loses most fights', async () => {
  const cleaves = (sim: Sim): readonly Command[] => {
    const [he, it] = sim.characters;
    if (!he || !it) throw new Error('The duel needs two fighters');
    const x = it.position.x - he.position.x;
    const z = it.position.z - he.position.z;
    const near = Math.hypot(x, z) <= 1.2;
    return [
      { kind: 'aim', character: 0, x: it.position.x, z: it.position.z },
      { kind: 'move', character: 0, x: near ? 0 : x, z: near ? 0 : z, pace: 'run' },
      { kind: 'use', character: 0, skill: 'cleave' },
    ];
  };

  const { rate } = reportOn('duel', 'adventurers', await runBatch(room, ALL, { player: cleaves }));

  // The goal is under 45 %, and 100 fights are off by up to 10. When this was written he won 7 %.
  expect(rate).toBeLessThanOrEqual(35);
});

it('the bot is only measured in a room whose player is the bot', () => {
  const spawns = room.spawns.map((spawn) => ({ ...spawn, personality: 'goblin-skirmisher' }));

  expect(() => withBot(room)).not.toThrow();
  expect(() => withBot({ ...room, spawns })).toThrow("needs the personality 'average-player'");
});

it('a guard that breaks counts among the blocks', async () => {
  const world = await createWorld(boxesOf(room, PIECES));
  let blocked = 0;
  let broken = 0;
  // He only hides behind his guard. `sim.events` still holds the tick before.
  const hides = (sim: Sim): readonly Command[] => {
    for (const event of sim.events) {
      if (event.kind === 'blocked' && event.character === 0) blocked += 1;
      if (event.kind === 'guardBroken' && event.character === 0) broken += 1;
    }
    const { x = 0, z = 0 } = sim.characters[1]?.position ?? {};
    return [
      { kind: 'aim', character: 0, x, z },
      { kind: 'move', character: 0, x: x - 7, z, pace: 'walk' },
      { kind: 'guard', character: 0, up: true },
    ];
  };

  const { deeds } = fightOut(room, 1, world, hides);
  world.destroy();

  expect(broken).toBeGreaterThan(0);
  expect(deeds[0]?.verbs.block).toBe(blocked + broken);
});
