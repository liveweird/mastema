// A net for breakage, not the target: that is `make difficulty`, with 2,000 fights.
import { actionOf, type Command, replay, type Sim, step } from '@mastema/sim';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { CLASSES } from '../src/classes';
import { BURNABLES, CHARACTERS, entry, PIECES, ROOMS } from '../src/content';
import { createFight, withClass } from '../src/duel';
import { boxesOf } from '../src/world/pieces';
import { createWorld, type World } from '../src/world/world';
import {
  type FightRecord,
  fightOut,
  recordFight,
  runBatch,
  type Script,
  withBot,
} from './difficulty/batch';
import {
  FOR_A_CROWD,
  FOR_ALLIES,
  HUNTER_KINDS,
  HUNTER_RUNS,
  ORC_BRUTE,
  ORC_WARRIOR,
  ROGUE_KINDS,
  runKind,
  THREE_GOBLINS,
  TWO_GOBLINS,
} from './difficulty/kinds';
import { reportOn } from './difficulty/report';
import { createRunner } from './difficulty/runner';
import { createSniper } from './difficulty/sniper';
import { createStalker } from './difficulty/stalker';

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
    world = await createWorld(boxesOf(room, PIECES, BURNABLES));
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

describe.each([
  { ...TWO_GOBLINS, most: 75, least: 15 },
  { ...THREE_GOBLINS, most: 40, least: 0 },
])('60 fights of $name', ({ most, least, ...kind }) => {
  it('end, but for 1 at most, and give the same report again, byte for byte', async () => {
    const run = () => runKind(kind, { ofEach: OF_BOTH });
    const fights = await run();
    const report = reportOn(kind.name, 'adventurers', fights);
    const withFlight = fights.filter(({ deeds }) => deeds.some(({ fled }) => fled > 0));

    expect(report.fights).toBe(2 * OF_BOTH);
    expect(report.rate).toBeGreaterThanOrEqual(least);
    expect(report.rate).toBeLessThanOrEqual(most);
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

// An orc alone has nobody to roar
// to, so its roar is `without`.
describe.each([
  { kind: ORC_WARRIOR, used: ['orc-hew', 'orc-shield-punch'], without: ['orc-roar'] },
  {
    kind: ORC_BRUTE,
    used: ['brute-slam', 'brute-sweep', 'brute-backhand'],
    without: ['orc-roar'],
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
    expect(report.rate).toBeGreaterThanOrEqual(30);
    expect(report.rate).toBeLessThanOrEqual(90);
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

  it('show none of the others: nobody is there to hear a roar', () => {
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
  const world = await createWorld(boxesOf(room, PIECES, BURNABLES));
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

/** Of each half of the Rogue's kinds. */
const OF_HIS = 10;

describe('100 fights of the Rogue’s bot, each begun by his stalker', () => {
  const run = async () => {
    const all: FightRecord[] = [];
    for (const kind of ROGUE_KINDS) all.push(...(await runKind(kind, { ofEach: OF_HIS })));
    return all;
  };
  let records: readonly FightRecord[];
  beforeAll(async () => {
    records = await run();
  });

  it('end, but for 3 at most, and are the same again, byte for byte', async () => {
    expect(records).toHaveLength(2 * ROGUE_KINDS.length * OF_HIS);
    expect(records.filter(({ timedOut }) => timedOut).length).toBeLessThanOrEqual(3);
    expect(JSON.stringify(await run())).toBe(JSON.stringify(records));
  });

  // Snuff is left out: no brain uses a skill that only quenches.
  it('show each of his skills but Snuff in 5 fights or more, and some openings come off', () => {
    const used = entry(CHARACTERS, 'rogue').skills.filter((skill) => skill !== 'snuff');
    const rare = used.filter(
      (skill) => records.filter(({ deeds }) => deeds[0]?.skills[skill]?.uses).length < 5,
    );

    expect(rare).toEqual([]);
    expect(records.filter(({ cameOff }) => cameOff).length).toBeGreaterThanOrEqual(10);
  });
});

describe('the stalker', () => {
  const duel = entry(ROOMS, 'watch');
  /** The room `watch` with its goblin turned so many degrees from +x, and the Rogue in its dark. */
  const watched = (facing: number) => {
    const spawns = duel.spawns.map((spawn) =>
      spawn.control === 'brain' ? { ...spawn, facing } : spawn,
    );
    return withClass({ ...duel, spawns }, CLASSES.rogue);
  };

  /** Plays it until the bot has him, and says what he had done by then. */
  async function handedOver(facing: number) {
    const room = watched(facing);
    const world = await createWorld(boxesOf(room, PIECES, BURNABLES));
    const sim = createFight(room, 1, world);
    const stalker = createStalker();
    const [he, goblin] = sim.characters;
    if (!he || !goblin) throw new Error('The room holds two');
    const skills = new Set<string>();
    while (he.control === 'player' && sim.tick < 30 * 60) {
      step(sim, stalker.player(sim));
      stalker.seen?.(sim);
      const { skill } = actionOf(sim, 0);
      if (skill !== null) skills.add(skill);
    }
    world.destroy();
    const x = he.position.x - goblin.position.x;
    const z = he.position.z - goblin.position.z;
    return {
      control: he.control,
      skills: [...skills],
      away: Math.hypot(x, z),
      cameOff: stalker.cameOff?.(),
    };
  }

  it('comes up behind one who looks away, and his Backstab counts for more', async () => {
    const { control, skills, away, cameOff } = await handedOver(180);

    expect({ control, skills, cameOff }).toEqual({
      control: 'brain',
      skills: ['backstab'],
      cameOff: true,
    });
    expect(away).toBeLessThan(2.5);
  });

  it('hands over at once when he is noticed on the way: the opening has failed', async () => {
    // It looks down the way that he comes.
    const { control, skills, away, cameOff } = await handedOver(0);

    expect({ control, skills, cameOff }).toEqual({ control: 'brain', skills: [], cameOff: false });
    expect(away).toBeGreaterThan(3);
  });
});

describe('100 fights of the Hunter’s bot, each begun by his script', () => {
  const run = async () => {
    const all: FightRecord[] = [];
    for (const kind of HUNTER_KINDS) all.push(...(await runKind(kind, { ofEach: OF_HIS })));
    return all;
  };
  let records: readonly FightRecord[];
  beforeAll(async () => {
    records = await run();
  });

  it('end, but for 3 at most, and are the same again, byte for byte', async () => {
    expect(records).toHaveLength(2 * HUNTER_KINDS.length * OF_HIS);
    expect(records.filter(({ timedOut }) => timedOut).length).toBeLessThanOrEqual(3);
    expect(JSON.stringify(await run())).toBe(JSON.stringify(records));
  });

  // His shots alone: a foe seldom comes so near in these fights that he kicks or draws his knife.
  it('show each of his shots in 5 fights or more, and some openings come off', () => {
    const rare = ['quick-shot', 'aimed-shot', 'crippling-bolt'].filter(
      (skill) => records.filter(({ deeds }) => deeds[0]?.skills[skill]?.uses).length < 5,
    );

    expect(rare).toEqual([]);
    expect(records.filter(({ cameOff }) => cameOff).length).toBeGreaterThanOrEqual(10);
  });

  it('count what left his bows, and what is left of it', () => {
    for (const { deeds } of records) {
      const [he] = deeds;
      const loosed = he?.shots ?? {};
      const arrows = (loosed['quick-shot']?.loosed ?? 0) + (loosed['aimed-shot']?.loosed ?? 0);
      // He fetches some again, so no fewer are left than he did not loose.
      expect(he?.quivers['arrow']?.left).toBeGreaterThanOrEqual(20 - arrows);
      expect(he?.quivers['bolt']?.left).toBeGreaterThanOrEqual(
        10 - (loosed['crippling-bolt']?.loosed ?? 0),
      );
    }
  });
});

describe('a script of the Hunter', () => {
  const duel = entry(ROOMS, 'watch');
  /** The room `watch` with its goblin turned so many degrees from +x, and the Hunter in its dark. */
  const watched = (facing: number) => {
    const spawns = duel.spawns.map((spawn) =>
      spawn.control === 'brain' ? { ...spawn, facing } : spawn,
    );
    return withClass({ ...duel, spawns }, CLASSES.hunter);
  };

  /** Plays it until the bot has him, or for 30 s, and says what he had done by then. */
  async function played(room: ReturnType<typeof watched>, script: Script) {
    const world = await createWorld(boxesOf(room, PIECES, BURNABLES));
    const sim = createFight(room, 1, world);
    const [he, goblin] = sim.characters;
    if (!he || !goblin) throw new Error('The room holds two');
    const skills = new Set<string>();
    while (he.control === 'player' && sim.tick < 30 * 60) {
      step(sim, script.player(sim));
      script.seen?.(sim);
      const { skill } = actionOf(sim, 0);
      if (skill !== null) skills.add(skill);
    }
    const control = he.control;
    // The arrow is still on its way.
    for (let tick = 0; tick < 60; tick += 1) {
      step(sim, script.player(sim));
      script.seen?.(sim);
    }
    world.destroy();
    const x = he.position.x - goblin.position.x;
    const z = he.position.z - goblin.position.z;
    return {
      control,
      skills: [...skills],
      away: Math.hypot(x, z),
      cameOff: script.cameOff?.(),
    };
  }

  it('looses an Aimed Shot from where he stands at one who looks away, and it counts', async () => {
    const { control, skills, away, cameOff } = await played(watched(180), createSniper());

    expect({ control, skills, cameOff }).toEqual({
      control: 'brain',
      skills: ['aimed-shot'],
      cameOff: true,
    });
    // He sees it by its brazier from the way in, so he goes no nearer.
    expect(away).toBeGreaterThan(12);
  });

  it('draws on one who looks down the way that he stands in, unseen in his dark', async () => {
    const { skills, cameOff } = await played(watched(0), createSniper());

    expect({ skills, cameOff }).toEqual({ skills: ['aimed-shot'], cameOff: true });
  });

  it('only runs and shoots, for all of the fight', async () => {
    const room = watched(180);
    const { control, skills } = await played(room, createRunner());

    expect({ control, skills }).toEqual({ control: 'player', skills: ['quick-shot'] });
  });

  it('runs and shoots no more once his arrows are gone', async () => {
    const records = await runKind(HUNTER_RUNS[4] ?? ORC_BRUTE, { ofEach: 2 });

    for (const { deeds } of records) {
      expect(deeds[0]?.skills['aimed-shot']?.uses).toBe(0);
      expect(deeds[0]?.skills['kick']?.uses).toBe(0);
      expect(deeds[0]?.shots['quick-shot']?.loosed).toBeLessThanOrEqual(20);
    }
  });
});

it('measures a class by its own bot', () => {
  const rogue = withClass(room, CLASSES.rogue);

  expect(() => withBot(rogue, 'average-rogue')).not.toThrow();
  expect(() => withBot(rogue)).toThrow("needs the personality 'average-player'");
});
