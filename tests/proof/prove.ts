// The proof over the dungeons that the seeds give (slice 14 of docs/milestones/m4.md): in each, a
// body finds a way by the real path query from the mark `start` to every other mark and back, and a
// run begins with nobody aware of the player. In some of them the rooms hold the rules of a room, and
// those who begin there stand unhurt. Some are gone through from end to end with everyone awake
// (`way.ts`). Their things that burn stand where the kind states, and in some every one of them, or
// every wooden door, is set alight (`piles.ts`). `check:dungeons` runs it
// outside coverage, in files of a tenth each that run side by side. `?dungeon=<seed>` shows a seed
// that fails.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import type { Character, Room } from '@mastema/contracts';
import { type Dungeon, generate } from '@mastema/dungeon-gen';
import {
  burnableOf,
  createPaths,
  type PathQuery,
  type Point,
  simOf,
  step,
  TICKS_PER_SECOND,
  vitalsOf,
  type Waypoint,
  WAYPOINTS,
} from '@mastema/sim';
import { FakeWorld } from '@mastema/sim/testing';
import { Ajv } from 'ajv';
import { describe, expect, it } from 'vitest';

import {
  BURNABLES,
  CHARACTERS,
  DUNGEONS,
  entry,
  PIECES,
  TEMPLATES,
} from '../../apps/game/src/content';
import { setupOf } from '../../apps/game/src/duel';
import { dungeonOf as playedOf } from '../../apps/game/src/dungeon';
import { boxesOf } from '../../apps/game/src/world/pieces';
import { loosePairs } from '../../apps/game/test/room-rules';
import { withoutBrains } from '../../apps/game/test/rooms';
import {
  floorsOf,
  ownFloating,
  piecesFloating,
  slitsOf,
  stoodIn,
  tooSteep,
} from '../../apps/game/test/shape-rules';
import { heightsOf } from '../../apps/game/test/standing';
import { withinStep } from '../../packages/sim/src/footing';
import { firesOf } from '../../packages/sim/src/fires';
import type { RunningSim } from '../../packages/sim/src/sim';
import { alightFaults, doorFaults, pileFaults, stayedFaults } from './piles';
import { faultsOfTheWay } from './way';

const KIND = entry(DUNGEONS, 'catacombs');
const templates = Object.values(TEMPLATES);
const WARRIOR: Character = entry(CHARACTERS, 'warrior');
/** The slice asks for the whole proof in under this long, in milliseconds. */
const LIMIT = 90_000;
/** The most times that a way is asked on from where it was cut short. */
const ASKED = 32;

const dungeonOf = (seed: number): Dungeon => generate(seed, KIND, templates);

/** Whether the paths lead from one place to the other, asked on where a way is cut short. */
function leads(paths: PathQuery, radius: number, from: Point, to: Point): boolean {
  const way: Waypoint[] = [];
  let here = from;
  for (let asked = 0; asked < ASKED; asked += 1) {
    const count = paths.route(radius, here, to, way);
    const last = way[count - 1];
    if (count === 0 || !last) return false;
    if (Math.hypot(last.x - to.x, last.z - to.z) <= 0.01 && withinStep(last.y, to.y)) return true;
    if (count < WAYPOINTS) return false;
    here = { x: last.x, y: last.y, z: last.z };
  }
  return false;
}

/** The marks that a body does not get to from the start and back, each as a line that names it. */
function cutOff(seed: number, bodies: readonly Character[]): string[] {
  const { room, plan } = dungeonOf(seed);
  const boxes = boxesOf(room, PIECES, BURNABLES);
  const fires = firesOf(setupOf(room, 1).lights);
  const paths = createPaths(new FakeWorld(boxes), boxes, bodies, fires);
  const start = plan.marks.find(({ mark }) => mark === 'start');
  const lost = (what: string): string => `seed ${String(seed)} (?dungeon=${String(seed)}): ${what}`;
  if (!start) return [lost('has no start')];
  return bodies.flatMap(({ id, radius }) =>
    plan.marks.flatMap(({ mark, position }) => {
      if (position === start.position) return [];
      const where = `the ${mark} at ${JSON.stringify(position)}`;
      return [
        ...(leads(paths, radius, start.position, position)
          ? []
          : [lost(`no way for the ${id} from the start to ${where}`)]),
        ...(leads(paths, radius, position, start.position)
          ? []
          : [lost(`no way for the ${id} back from ${where}`)]),
      ];
    }),
  );
}

const isRoom = new Ajv({ strict: true }).compile<Room>(
  JSON.parse(
    readFileSync(resolve(import.meta.dirname, '../../contracts/schemas/room.schema.json'), 'utf8'),
  ) as object,
);

/** The rules of a room that the dungeon of this seed breaks. */
function broken(seed: number): string[] {
  const { room, plan } = dungeonOf(seed);
  const boxes = boxesOf(room, PIECES, BURNABLES);
  const world = new FakeWorld(boxes);
  const stood = stoodIn(
    room,
    world,
    plan.marks.filter(({ mark }) => mark === 'start').map(({ position }) => position),
  );
  const floors = floorsOf(room, stood);
  const found: Readonly<Record<string, readonly unknown[]>> = {
    'the schema': isRoom(room) ? [] : (isRoom.errors ?? []),
    'boxes that overlap or stand clear': loosePairs(boxes),
    'no box that floats': ownFloating(room, floors),
    'no piece that floats': piecesFloating(room, floors),
    'no stair that a body cannot climb': tooSteep(boxes),
    // Without the things: each stands on a floor and takes nothing from it, and its top is no floor,
    // though it may be as high as a tread of a stair.
    'no slit in a floor': slitsOf(boxesOf({ ...room, burnables: [] }, PIECES), heightsOf(stood)),
  };
  return Object.entries(found).flatMap(([rule, what]) =>
    what.length === 0
      ? []
      : [
          `seed ${String(seed)} (?dungeon=${String(seed)}) breaks ${rule}: ${JSON.stringify(what.slice(0, 3))}`,
        ],
  );
}

let everyStand: readonly number[] | undefined;

/**
 * The first seeds of the thousand in which each character stands on each stand that it gets in any of
 * them: a mark of a template that fits a goblin may be too narrow for the brute.
 */
function showingEveryStand(): readonly number[] {
  const seen = new Set<string>();
  // Two tests of a file ask: the thousand are made once.
  everyStand ??= seeds(0, 1000).filter((seed) => {
    const { room, plan } = dungeonOf(seed);
    const before = seen.size;
    for (const { placed, spawns } of plan.fights) {
      const marks = plan.marks.filter((mark) => mark.placed === placed);
      for (const place of spawns) {
        const spawn = room.spawns[place];
        const mark = marks.findIndex(
          ({ position: { x, y, z } }) =>
            x === spawn?.position.x && y === spawn.position.y && z === spawn.position.z,
        );
        seen.add([plan.templates[placed]?.template, mark, spawn?.character].join());
      }
    }
    return seen.size > before;
  });
  return everyStand;
}

/** How long a run is watched as it begins, with no brain at work, in ticks. */
const WATCHED = TICKS_PER_SECOND;
/** How far one who stands may seem to have moved, in metres. */
const STILL = 0.01;

/**
 * Who is hurt or has left his stand a second into the run of a dungeon, with the player in it: a post
 * in a fire that burns would hurt whoever stands there, and one over no floor would let him drop.
 */
function unsettled(seed: number): string[] {
  const room = withoutBrains(playedOf(seed).room);
  const setup = setupOf(room, seed);
  const sim = simOf(setup, new FakeWorld(setup.boxes));
  const health = sim.characters.map(({ id }) => vitalsOf(sim, id).health);
  while (sim.tick < WATCHED) step(sim);
  return sim.characters.flatMap(({ id, stats, position }, i) => {
    const stand = room.spawns[i]?.position;
    const moved =
      !stand ||
      Math.hypot(position.x - stand.x, position.y - stand.y, position.z - stand.z) > STILL;
    const hurt = vitalsOf(sim, id).health !== health[i];
    if (!moved && !hurt) return [];
    return [
      `seed ${String(seed)} (?dungeon=${String(seed)}): the ${stats.id} ${String(i)} ` +
        `${hurt ? 'is hurt' : 'has left his stand'} at ${JSON.stringify(stand)}`,
    ];
  });
}

/** How long the player stands still at the start of a run, in ticks. */
const STANDS = 5 * TICKS_PER_SECOND;

/**
 * What goes wrong while the player stands where the run of a dungeon begins, its brains at work: who
 * notices him, or else which wooden door is not whole and cold at the end of it. Puts into `counts`
 * how many doors the dungeon has.
 */
function disturbed(seed: number, counts: number[]): string[] {
  const { room } = playedOf(seed);
  const setup = setupOf(room, seed);
  const sim = simOf(setup, new FakeWorld(setup.boxes));
  while (sim.tick < STANDS) {
    step(sim);
    for (const event of sim.events) {
      // The player is the first of the spawns.
      if (event.kind !== 'noticed' || event.other !== 0) continue;
      const who = room.spawns[event.character];
      return [
        `seed ${String(seed)} (?dungeon=${String(seed)}): the ${String(who?.character)} at ` +
          `${JSON.stringify(who?.position)} notices him on tick ${String(sim.tick)}`,
      ];
    }
  }
  const { burnables } = sim as RunningSim;
  const doors = (burnables?.doors ?? []).flatMap((door, thing) => (door < 0 ? [] : [thing]));
  counts.push(doors.length);
  return doors.flatMap((thing) =>
    burnableOf(sim, thing)?.stage === 'whole' && burnables?.warmth[thing] === 0
      ? []
      : [`seed ${String(seed)} (?dungeon=${String(seed)}): door thing ${String(thing)} is warm`],
  );
}

/**
 * What of the finds of a dungeon is not as its kind states. Of those that lie there: each on a mark
 * `find` of a side room, no two on one mark, and of each row so many, in so many rooms, and as many
 * different items as there can be. Of those that are held: each by a guard of its own, whose
 * character has a row of drops with its item, and from where he starts.
 */
function astray(seed: number): string[] {
  const { room, plan } = dungeonOf(seed);
  const lying = room.finds.filter(({ heldBy }) => heldBy === null);
  const held = room.finds.filter(({ heldBy }) => heldBy !== null);
  const marks = lying.map(({ position }) =>
    plan.marks.findIndex((each) => each.mark === 'find' && each.position === position),
  );
  const places = marks.map((mark) => plan.marks[mark]?.placed ?? -1);
  const rowsHold = KIND.finds.every(({ items, count }) => {
    const of = lying.flatMap(({ item }, i) =>
      items.includes(item) ? [{ item, place: places[i] }] : [],
    );
    return (
      of.length >= count.least &&
      of.length <= count.most &&
      new Set(of.map(({ place }) => place)).size === of.length &&
      new Set(of.map(({ item }) => item)).size === Math.min(of.length, items.length)
    );
  });
  const holdersHold = held.every(({ item, position, heldBy }) => {
    const holder = heldBy === null ? undefined : room.spawns[heldBy];
    return (
      holder?.control === 'brain' &&
      KIND.drops.some(
        ({ character, items }) => character === holder.character && items.includes(item),
      ) &&
      JSON.stringify(position) === JSON.stringify(holder.position)
    );
  });
  const sound =
    rowsHold &&
    holdersHold &&
    new Set(held.map(({ heldBy }) => heldBy)).size === held.length &&
    lying.every(({ item }) => KIND.finds.some(({ items }) => items.includes(item))) &&
    places.every((place) => plan.templates[place]?.part === 'side') &&
    new Set(marks).size === marks.length;
  return sound
    ? []
    : [`seed ${String(seed)} (?dungeon=${String(seed)}): ${JSON.stringify([marks, held])}`];
}

const seeds = (from: number, count: number): number[] =>
  Array.from({ length: count }, (_, index) => from + index);

/** So many seeds of each file are gone through from end to end. */
const WAYS = 8;
/** And so many of those once more, with every pile burnt out. */
const BURNT_WAYS = 2;

/** The ways through the dungeons of these seeds, one after another: each has a world of Jolt. */
async function faultsOfTheWays(all: readonly number[], burnt = false): Promise<string[]> {
  const faults: string[] = [];
  for (const seed of all) faults.push(...(await faultsOfTheWay(seed, burnt)));
  return faults;
}

/** The proof of one file: the tenth `tenth` of each share, counted from 0. */
export function prove(tenth: number): void {
  const share = (all: readonly number[]): number[] => all.filter((_, i) => i % 10 === tenth);
  const named = (from: number, count: number): string =>
    `seeds ${String(from)} to ${String(from + count - 1)}`;

  describe(`the dungeons of the catacombs, tenth ${String(tenth + 1)}`, () => {
    it(
      `lead the Warrior to every mark and back, ${named(100 * tenth, 100)}`,
      () => {
        expect(seeds(100 * tenth, 100).flatMap((seed) => cutOff(seed, [WARRIOR]))).toEqual([]);
      },
      LIMIT,
    );

    it(
      `lay and hand out each find as the kind states, ${named(100 * tenth, 100)}`,
      () => {
        expect(seeds(100 * tenth, 100).flatMap(astray)).toEqual([]);
      },
      LIMIT,
    );

    it(
      `stand their piles as the kind states, ${named(100 * tenth, 100)}`,
      () => {
        expect(seeds(100 * tenth, 100).flatMap(pileFaults)).toEqual([]);
      },
      LIMIT,
    );

    it(
      `burn every pile out, all set alight at the start, ${named(10 * tenth, 10)}`,
      () => {
        expect(seeds(10 * tenth, 10).flatMap(alightFaults)).toEqual([]);
      },
      LIMIT,
    );

    it(
      `let no guard die or stay in the flames of a pile, ${named(10 * tenth, 10)}`,
      () => {
        expect(seeds(10 * tenth, 10).flatMap(stayedFaults)).toEqual([]);
      },
      LIMIT,
    );

    it(
      `lead every body there, ${named(10 * tenth, 10)}`,
      () => {
        const bodies = Object.values(CHARACTERS);

        expect(seeds(10 * tenth, 10).flatMap((seed) => cutOff(seed, bodies))).toEqual([]);
      },
      LIMIT,
    );

    it(
      'leave all who begin there unhurt, a tenth of the seeds that show every stand',
      () => {
        const all = showingEveryStand();

        // Far fewer would mean that the stands were not told apart.
        expect(all.length).toBeGreaterThan(20);
        expect(share(all).flatMap(unsettled)).toEqual([]);
      },
      LIMIT,
    );

    it(
      `let the player stand 5 s at the start unnoticed, its doors whole, ${named(100 * tenth, 100)}`,
      () => {
        const doors: number[] = [];

        expect(seeds(100 * tenth, 100).flatMap((seed) => disturbed(seed, doors))).toEqual([]);
        // No dungeon without doors would say nothing of them.
        expect(Math.min(...doors)).toBeGreaterThan(0);
        process.stdout.write(
          `\n${named(100 * tenth, 100)}: ${String(Math.min(...doors))} to ` +
            `${String(Math.max(...doors))} wooden doors\n`,
        );
      },
      LIMIT,
    );

    it(
      `burn every door through, all set alight at the start, no guard dying, ${named(10 * tenth, 10)}`,
      () => {
        expect(seeds(10 * tenth, 10).flatMap(doorFaults)).toEqual([]);
      },
      LIMIT,
    );

    it(
      `let an undying Warrior through every room and out, everyone awake, ${named(WAYS * tenth, WAYS)}`,
      async () => {
        expect(await faultsOfTheWays(seeds(WAYS * tenth, WAYS))).toEqual([]);
      },
      LIMIT,
    );

    it(
      `let him through and out where every pile has burnt out, ${named(WAYS * tenth, BURNT_WAYS)}`,
      async () => {
        expect(await faultsOfTheWays(seeds(WAYS * tenth, BURNT_WAYS), true)).toEqual([]);
      },
      LIMIT,
    );

    it(
      `hold the rules of a room, ${named(2 * tenth, 2)}`,
      () => {
        expect(seeds(2 * tenth, 2).flatMap(broken)).toEqual([]);
      },
      LIMIT,
    );
  });
}
