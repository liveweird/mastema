// The things that burn of the dungeons that the seeds give: so many, in so many rooms, none where the
// run begins and none that catches by itself. And runs in which every one of them, or every wooden
// door, is set alight from the start, with the brains at work.
import type { Room } from '@mastema/contracts';
import { generate } from '@mastema/dungeon-gen';
import {
  burnableOf,
  createAreaAt,
  doorOf,
  FLOOR_WIDTH,
  groundAt,
  type Sim,
  simOf,
  step,
  TICKS_PER_SECOND,
  vitalsOf,
} from '@mastema/sim';
import { FakeWorld } from '@mastema/sim/testing';

import {
  BURNABLES,
  COMBAT_RULES,
  DUNGEONS,
  entry,
  LIGHT_SOURCES,
  PIECES,
  TEMPLATES,
} from '../../apps/game/src/content';
import { setupOf, WOODEN_DOOR } from '../../apps/game/src/duel';
import { dungeonOf as playedOf } from '../../apps/game/src/dungeon';
import { boxesOf, sizeOfPiece } from '../../apps/game/src/world/pieces';
import { setAllAlight, setDoorsAlight } from '../../apps/game/test/alight';
import type { RunningSim } from '../../packages/sim/src/sim';
import { flameOf, isAtFlames } from '../flames';

const KIND = entry(DUNGEONS, 'catacombs');
const templates = Object.values(TEMPLATES);
const { heat, rise } = entry(COMBAT_RULES, 'rules').fire;

/** The rooms of a dungeon that have a pile, and the things in them all, at the least and the most. */
const ROOMS = [2, 3] as const;
const THINGS = [2, 6] as const;

/** How long a guard may stand in the flames of a pile without a break, in ticks. */
const STAYS = 3 * TICKS_PER_SECOND;
/** The same in the flames of a door. */
const STAYS_AT_A_DOOR = 5 * TICKS_PER_SECOND;
/** The radius of a body that only what stood in a thing's place could be in the way of, in metres. */
const THIN = 0.2;
/** For how long a door burns, and so by when every one that was set alight is open. */
const DOOR_BURNS = entry(BURNABLES, WOODEN_DOOR).lasts * TICKS_PER_SECOND + TICKS_PER_SECOND;

const named = (seed: number, what: string): string =>
  `seed ${String(seed)} (?dungeon=${String(seed)}): ${what}`;

const between = (count: number, [least, most]: readonly [number, number]): boolean =>
  count >= least && count <= most;

/** What of the things of a dungeon is not as it should be. */
export function pileFaults(seed: number): string[] {
  const { room, plan } = generate(seed, KIND, templates);
  const areaAt = createAreaAt(room.areas);
  const start = plan.marks.find(({ mark }) => mark === 'start')?.position;
  // The floors, without the things.
  const floors = boxesOf({ ...room, burnables: [] }, PIECES);
  const rooms = new Set(room.burnables.map(({ position }) => areaAt(position)));
  const fires = room.lights.filter(
    ({ source, carriedBy }) => entry(LIGHT_SOURCES, source).burns !== null && carriedBy === null,
  );
  const found: string[] = [];
  if (!between(room.burnables.length, THINGS) || !between(rooms.size, ROOMS)) {
    found.push(`${String(room.burnables.length)} things in ${String(rooms.size)} rooms`);
  }
  if (!start || rooms.has(areaAt(start))) found.push('a pile where the run begins');
  for (const { kind, position } of room.burnables) {
    const { x, y, z } = position;
    const where = `the thing at ${String(x)}, ${String(y)}, ${String(z)}`;
    if (groundAt(floors, position, FLOOR_WIDTH) !== y) found.push(`${where} has no floor`);
    // Heat reaches to no flame that is more than `rise` above or below, as one of another storey.
    const near = fires.some(
      ({ position: at }) =>
        Math.hypot(at.x - x, at.z - z) <= heat && Math.abs(at.y - y - flameOf(kind)) <= rise,
    );
    if (near) found.push(`${where} is within heat of a fire`);
  }
  // Nobody is put at the flames of a pile, or between its things.
  for (const { position, character } of room.spawns) {
    for (const placed of rooms) {
      const pile = room.burnables
        .filter((t) => areaAt(t.position) === placed && t.position.y === position.y)
        .map((thing) => thing.position);
      if (isAtFlames(position, pile)) {
        found.push(`the place of a ${character} is at the flames of a pile`);
      }
    }
  }
  return found.map((what) => named(seed, what));
}

/** A run of a dungeon with something alight from the start, watched while it burns. */
interface Burnt {
  readonly sim: Sim;
  /** By the ids of those who have stood in flames: the most ticks without a break. */
  readonly stayed: ReadonlyMap<number, number>;
}

/** Steps the run until `done` says so, and keeps who stands in flames and for how long. */
function watched(sim: Sim, done: () => boolean): Burnt {
  const now = new Map<number, number>();
  const stayed = new Map<number, number>();
  while (!done()) {
    step(sim);
    const { flames } = sim as RunningSim;
    for (const { id, dead } of sim.characters) {
      const ticks = !dead && flames?.last[id] === sim.tick ? (now.get(id) ?? 0) + 1 : 0;
      now.set(id, ticks);
      if (ticks > (stayed.get(id) ?? 0)) stayed.set(id, ticks);
    }
  }
  return { sim, stayed };
}

/** The run of a dungeon at its start. */
function runOf(seed: number): { sim: Sim; room: Room } {
  const { room } = playedOf(seed);
  const setup = setupOf(room, seed);
  return { sim: simOf(setup, new FakeWorld(setup.boxes)), room };
}

/** The pools that are anywhere: nobody has thrown a flask, and one that lies sets nothing alight. */
function poolFaults(seed: number, sim: Sim): string[] {
  return ((sim as RunningSim).burnables?.loose ?? []).flatMap((thing) =>
    burnableOf(sim, thing)?.stage === 'away'
      ? []
      : [named(seed, `the pool ${String(thing)} is ${String(burnableOf(sim, thing)?.stage)}`)],
  );
}

/** With the run of all things alight, the things that are not burnt after the sum of their fuel. */
interface Piles extends Burnt {
  readonly room: Room;
  readonly left: readonly number[];
}

/** Two tests ask of one run. */
const runs = new Map<number, Piles>();

function setAlight(seed: number): Piles {
  const run = runs.get(seed) ?? burnOut(seed);
  runs.set(seed, run);
  return run;
}

function burnOut(seed: number): Piles {
  const { sim, room } = runOf(seed);
  const things = room.burnables.map((_, thing) => thing);
  setAllAlight(sim);
  const fuel = room.burnables.reduce(
    (sum, { kind }) => sum + entry(BURNABLES, kind).lasts * TICKS_PER_SECOND,
    0,
  );
  const burning = (): number[] => things.filter((t) => burnableOf(sim, t)?.stage !== 'burnt');
  const run = watched(sim, () => sim.tick >= fuel || burning().length === 0);
  return { ...run, room, left: burning() };
}

/**
 * The places of things that have burnt out where something is left in the way: a thin body finds no
 * room in the middle of where it stood, or no floor lies under it. A wall beside a thing stands a
 * little way into its place, so no wider body is asked.
 */
function remainsFaults(seed: number, { sim, room }: Piles): string[] {
  return room.burnables.flatMap(({ kind, position }, thing) => {
    const { piece, remains } = entry(BURNABLES, kind);
    if (remains === null || burnableOf(sim, thing)?.stage !== 'burnt') return [];
    const { x, y, z } = position;
    const { height } = sizeOfPiece(piece, PIECES);
    const hit = { fraction: 0, normalX: 0, normalZ: 0 };
    const body = { radius: THIN, height };
    const blocked = sim.world.sweep(body, position, position, hit);
    // From over where it stood to under its floor.
    const down = sim.world.ray({ x, y: y + height + 0.5, z }, { x, y: y - 0.5, z });
    const floor = y + height + 0.5 - down * (height + 1);
    const where = `where thing ${String(thing)} stood`;
    return [
      ...(blocked ? [named(seed, `no body has room ${where}`)] : []),
      ...(Math.abs(floor - y) < 0.01 ? [] : [named(seed, `no floor ${where}: ${String(floor)}`)]),
    ];
  });
}

/**
 * The things of a dungeon that are not burnt out after the sum of their fuel, all set alight, what is
 * left in their places, and the pools that are anywhere by then.
 */
export function alightFaults(seed: number): string[] {
  const run = setAlight(seed);
  return [
    ...run.left.map((thing) => named(seed, `thing ${String(thing)} is not burnt`)),
    ...remainsFaults(seed, run),
    ...poolFaults(seed, run.sim),
  ];
}

/** The guards who die of the fires of a run or stay in their flames for longer than `stays`. */
function guardFaults(seed: number, { sim, stayed }: Burnt, stays: number): string[] {
  return sim.characters.flatMap(({ id, stats }) => {
    // The player is the first, and stands at the start.
    if (id === 0) return [];
    const who = `the ${stats.id} ${String(id)}`;
    const ticks = stayed.get(id) ?? 0;
    return [
      ...(vitalsOf(sim, id).health > 0 ? [] : [named(seed, `${who} is dead`)]),
      ...(ticks <= stays ? [] : [named(seed, `${who} stood ${String(ticks)} ticks in flames`)]),
    ];
  });
}

/** The guards who die of the piles or stay in their flames. */
export function stayedFaults(seed: number): string[] {
  return guardFaults(seed, setAlight(seed), STAYS);
}

/**
 * What is wrong with a dungeon all of whose wooden doors are set alight: a door that is not open once
 * they have burnt, a guard who dies of them or stays in their flames, and a pool that is anywhere.
 */
export function doorFaults(seed: number): string[] {
  const { sim, room } = runOf(seed);
  setDoorsAlight(sim);
  const run = watched(sim, () => sim.tick >= DOOR_BURNS);
  // A web is a door to the run, and none of wood.
  const shut = room.doorways.flatMap((_, door) => {
    const found = doorOf(sim, door);
    return found?.shut && !found.web ? [named(seed, `door ${String(door)} is still there`)] : [];
  });
  return [...shut, ...guardFaults(seed, run, STAYS_AT_A_DOOR), ...poolFaults(seed, sim)];
}
