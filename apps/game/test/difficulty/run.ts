// The watched run: the bot fights the groups that a kind of dungeon puts into its halls, in their
// order and with one health, each in the room of the duel. It goes by content alone. What it does
// not tell is in docs/design/ai.md.
import type { DungeonGroup, DungeonKind, Room } from '@mastema/contracts';
import { generate } from '@mastema/dungeon-gen';
import { describeCombat, type Sim, TICKS_PER_SECOND } from '@mastema/sim';
import { hurt } from '@mastema/sim/testing';

import { BURNABLES, CONTENT, entry, FIGHTS, PIECES, ROOMS, TEMPLATES } from '../../src/content';
import type { FightContent } from '../../src/duel';
import { worldBoxesOf } from '../../src/world/pieces';
import { createWorld } from '../../src/world/world';
import { fightOut, withBot } from './batch';
import { rateOf, type Spread, spreadOf } from './report';

/** The room that every hall is fought in. */
const ROOM = 'duel';
/** The fights of that room that say where those against him stand, the smallest first. */
const PLACES = ['skirmisher-and-archer', 'two-skirmishers-and-archer'] as const;
/** The blow that a first blow is worth: the Warrior's. */
const SMASH = 'overhead-smash';
/** No run has as many halls, so that every hall of every run has a seed of its own. */
const SEEDS_OF_A_RUN = 100;

/**
 * The halls of a dungeon of the kind, as the generator fills them: one row of groups for each count
 * of main rooms that the kind can draw. Who stands in a hall goes by its place alone, so one seed
 * says it for all.
 */
export function rowsOf(kind: DungeonKind): DungeonGroup[][] {
  const { least, most } = kind.mainRooms;
  return Array.from({ length: most - least + 1 }, (_, more) => {
    const mainRooms = { least: least + more, most: least + more };
    const { room, plan } = generate(1, { ...kind, mainRooms }, Object.values(TEMPLATES));
    return plan.fights
      .filter(({ placed }) => plan.templates[placed]?.part === 'main')
      .map(({ spawns }) =>
        spawns.map((place) => {
          const spawn = room.spawns[place];
          if (!spawn) throw new Error(`The plan names a spawn ${String(place)} that is not there`);
          return { character: spawn.character, personality: spawn.personality };
        }),
      );
  });
}

/** The fight of the room of the duel that has places for a group of this size. */
function placesFor({ length }: DungeonGroup) {
  for (const id of PLACES) {
    const fight = entry(FIGHTS, id);
    const places = fight.spawns.filter(({ control }) => control === 'brain');
    if (places.length >= length) return { places, timeOut: fight.timeOut };
  }
  throw new Error(`No fight in the room of the duel places ${String(length)}`);
}

/** The room of the duel with this group against the player. */
export function hallRoom(group: DungeonGroup): Room {
  const room = entry(ROOMS, ROOM);
  const { places } = placesFor(group);
  return {
    ...room,
    spawns: [
      ...room.spawns.filter(({ control }) => control === 'player'),
      ...places.slice(0, group.length).map((place, index) => ({ ...place, ...group[index] })),
    ],
  };
}

/** What he takes from one hall to the next. */
export interface Carried {
  readonly health: number;
  readonly bandages: number;
}

/** One hall of a run. */
export interface Hall {
  /** What he had as it began. */
  readonly came: Carried;
  /** The health that the first of the group had as it began. */
  readonly first: number;
  /** What he had at its end. */
  readonly left: Carried;
  readonly won: boolean;
  readonly timedOut: boolean;
  readonly ticks: number;
}

function carriedBy(sim: Sim): Carried {
  const { health, supplies } = describeCombat(sim, 0);
  return { health, bandages: supplies.bandages };
}

/** The content with so many bandages on the one who plays: a copy, for no run states them. */
function withBandages(content: FightContent, character: string, bandages: number): FightContent {
  const he = entry(content.characters, character);
  return {
    ...content,
    characters: {
      ...content.characters,
      [character]: { ...he, supplies: { ...he.supplies, bandages } },
    },
  };
}

/** Takes from the first of the group what one smash of the Warrior would, and nothing else of it. */
function strikeFirst(sim: Sim): void {
  const [he, first] = sim.characters;
  const smash = he?.skills.find(({ id }) => id === SMASH);
  if (!smash || smash.harm === 'none' || !first) {
    throw new Error(`The Warrior needs the skill '${SMASH}' with a kind of harm`);
  }
  hurt(sim, first.id, smash.damage * first.stats.resists[smash.harm]);
}

export interface RunOptions {
  readonly runs: number;
  /** Whether the first of each group begins less one smash. */
  readonly blow: boolean;
  readonly content?: FightContent;
  /** In ticks, for every hall. Left out, what the fight whose places it takes says. */
  readonly timeOut?: number;
  /** Called as soon as all the runs through a row are done. */
  readonly done?: (runs: Hall[][], row: readonly DungeonGroup[]) => void;
}

/**
 * Runs through each row of halls, each run up to the first hall that he does not win, and gives the
 * runs of each row. Health and bandages go with him from hall to hall, and nothing else does. A
 * hall that two rows share, after the same health and bandages, is fought once.
 */
export async function runRows(
  rows: readonly (readonly DungeonGroup[])[],
  { runs, blow, content = CONTENT, timeOut, done }: RunOptions,
): Promise<Hall[][][]> {
  const player = entry(ROOMS, ROOM).spawns.find(({ control }) => control === 'player');
  if (!player) throw new Error('The room of the duel has no player');
  const he = entry(content.characters, player.character);
  const world = await createWorld(worldBoxesOf(entry(ROOMS, ROOM), PIECES, BURNABLES));

  const fight = (group: DungeonGroup, seed: number, carried: Carried): Hall => {
    let sim: Sim | undefined;
    let came = carried;
    let first = 0;
    const ticks = timeOut ?? placesFor(group).timeOut * TICKS_PER_SECOND;
    const record = fightOut(withBot(hallRoom(group)), seed, world, undefined, ticks, {
      content: withBandages(content, he.id, carried.bandages),
      begin: (begun) => {
        sim = begun;
        hurt(begun, 0, describeCombat(begun, 0).health - carried.health);
        if (blow) strikeFirst(begun);
        came = carriedBy(begun);
        first = describeCombat(begun, 1).health;
      },
    });
    if (!sim) throw new Error('A fight that was fought had a beginning');
    const left = carriedBy(sim);
    const won = record.winner === he.side;
    return { came, first, left, won, timedOut: record.timedOut, ticks: record.ticks };
  };

  // By all that decides a hall here: its seed, its group and what he brings to it.
  const fought = new Map<string, Hall>();
  const hallOf = (group: DungeonGroup, seed: number, carried: Carried): Hall => {
    const key = JSON.stringify([seed, group, carried]);
    const hall = fought.get(key) ?? fight(group, seed, carried);
    fought.set(key, hall);
    return hall;
  };

  const runThrough = (row: readonly DungeonGroup[], run: number): Hall[] => {
    const halls: Hall[] = [];
    let carried: Carried = { health: he.health, bandages: he.supplies.bandages };
    for (const [place, group] of row.entries()) {
      const hall = hallOf(group, run * SEEDS_OF_A_RUN + place, carried);
      halls.push(hall);
      if (!hall.won) break;
      carried = hall.left;
    }
    return halls;
  };

  try {
    return rows.map((row) => {
      const all = Array.from({ length: runs }, (_, index) => runThrough(row, index + 1));
      done?.(all, row);
      return all;
    });
  } finally {
    world.destroy();
  }
}

export type Way = 'face to face' | 'first blow';

export interface RunReport {
  readonly way: Way;
  readonly halls: number;
  readonly runs: number;
  /** How many reached the exit: won every hall. */
  readonly out: number;
  /** In percent, with how far off it may be. */
  readonly rate: number;
  readonly margin: number;
  /** Halls won, in the mean. */
  readonly passed: number;
  /** For each hall of the row, how many runs ended in it. */
  readonly endedIn: readonly number[];
  /** How many of those ended for time. */
  readonly timedOut: number;
  /** The fighting of a run in seconds, over all runs. */
  readonly seconds: Spread;
}

export function reportRuns(way: Way, halls: number, runs: readonly (readonly Hall[])[]): RunReport {
  const passed = runs.map((run) => run.filter(({ won }) => won).length);
  const out = passed.filter((won) => won === halls).length;
  return {
    way,
    halls,
    runs: runs.length,
    out,
    ...rateOf(out, runs.length),
    passed: Number((passed.reduce((sum, won) => sum + won, 0) / runs.length).toFixed(2)),
    endedIn: Array.from(
      { length: halls },
      (_, place) => passed.filter((won) => won === place).length,
    ),
    timedOut: runs.filter((run) => run.at(-1)?.timedOut).length,
    seconds: spreadOf(
      runs.map((run) => run.reduce((sum, { ticks }) => sum + ticks, 0) / TICKS_PER_SECOND),
    ),
  };
}

/** The line for a pull request. `took`: how long the measuring did, in seconds. */
export function lineOfRuns(report: RunReport, took: number): string {
  const { way, halls, runs, out, rate, margin, passed, endedIn, timedOut, seconds } = report;
  return (
    `run, ${String(halls)} halls, ${way}: ${String(out)} of ${String(runs)} out, ` +
    `${rate.toFixed(1)} % ±${margin.toFixed(1)}, ${passed.toFixed(2)} halls passed, ` +
    `ended in hall 1 to ${String(halls)}: ${endedIn.join(' ')}, ` +
    `median ${String(Math.round(seconds.median))} s of fighting, ${String(timedOut)} timed out, ` +
    `${String(Math.round(took))} s (watched)`
  );
}
