// The things that burn of the dungeons that the seeds give: so many, in so many rooms, none where the
// run begins and none that catches by itself. And runs in which every one is set alight from the
// start, with the brains at work.
import { generate } from '@mastema/dungeon-gen';
import {
  burnableOf,
  createAreaAt,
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
import { setupOf } from '../../apps/game/src/duel';
import { dungeonOf as playedOf } from '../../apps/game/src/dungeon';
import { boxesOf } from '../../apps/game/src/world/pieces';
import { setAllAlight } from '../../apps/game/test/alight';
import type { RunningSim } from '../../packages/sim/src/sim';
import { isAtFlames } from '../flames';

const KIND = entry(DUNGEONS, 'catacombs');
const templates = Object.values(TEMPLATES);
const { heat, rise } = entry(COMBAT_RULES, 'rules').fire;

/** How high over the floor the flame of a thing of a kind stands. */
const flameOf = (kind: string): number => {
  const { piece, light } = entry(BURNABLES, kind);
  return (
    Math.max(...entry(PIECES, piece).boxes.map(({ centre, size }) => centre.y + size.y / 2)) +
    light.above
  );
};

/** The rooms of a dungeon that have a pile, and the things in them all, at the least and the most. */
const ROOMS = [2, 3] as const;
const THINGS = [2, 6] as const;

/** How long a guard may stand in flames without a break before he has stayed in them, in ticks. */
const STAYS = 3 * TICKS_PER_SECOND;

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

/** A run of a dungeon with all its things alight, watched until the last is burnt. */
interface Burnt {
  readonly sim: Sim;
  /** The things that are not burnt after the sum of their fuel. */
  readonly left: readonly number[];
  /** By the ids of those who have stood in flames: the most ticks without a break. */
  readonly stayed: ReadonlyMap<number, number>;
}

/** Two tests ask of one run. */
const runs = new Map<number, Burnt>();

function setAlight(seed: number): Burnt {
  const run = runs.get(seed) ?? burnOut(seed);
  runs.set(seed, run);
  return run;
}

function burnOut(seed: number): Burnt {
  const { room } = playedOf(seed);
  const setup = setupOf(room, seed);
  const sim = simOf(setup, new FakeWorld(setup.boxes));
  const things = room.burnables.map((_, thing) => thing);
  setAllAlight(sim);
  const fuel = room.burnables.reduce(
    (sum, { kind }) => sum + entry(BURNABLES, kind).lasts * TICKS_PER_SECOND,
    0,
  );
  const now = new Map<number, number>();
  const stayed = new Map<number, number>();
  const burning = (): number[] => things.filter((t) => burnableOf(sim, t)?.stage !== 'burnt');
  while (sim.tick < fuel && burning().length > 0) {
    step(sim);
    const { flames } = sim as RunningSim;
    for (const { id, dead } of sim.characters) {
      const ticks = !dead && flames?.last[id] === sim.tick ? (now.get(id) ?? 0) + 1 : 0;
      now.set(id, ticks);
      if (ticks > (stayed.get(id) ?? 0)) stayed.set(id, ticks);
    }
  }
  return { sim, left: burning(), stayed };
}

/** The things of a dungeon that are not burnt out after the sum of their fuel, all set alight. */
export function alightFaults(seed: number): string[] {
  return setAlight(seed).left.map((thing) => named(seed, `thing ${String(thing)} is not burnt`));
}

/** The guards who die of the piles or stay in their flames. */
export function stayedFaults(seed: number): string[] {
  const { sim, stayed } = setAlight(seed);
  return sim.characters.flatMap(({ id, stats }) => {
    // The player is the first, and stands at the start.
    if (id === 0) return [];
    const who = `the ${stats.id} ${String(id)}`;
    const ticks = stayed.get(id) ?? 0;
    return [
      ...(vitalsOf(sim, id).health > 0 ? [] : [named(seed, `${who} is dead`)]),
      ...(ticks <= STAYS ? [] : [named(seed, `${who} stood ${String(ticks)} ticks in flames`)]),
    ];
  });
}
