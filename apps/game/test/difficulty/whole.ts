// The watched run through whole dungeons, everyone in them awake: what one way through
// (`../whole-way.ts`) is measured by, and what many say in sum. What it does not tell is in
// docs/design/ai.md.
import type { Dungeon } from '@mastema/dungeon-gen';
import { describeCombat, TICKS_PER_SECOND } from '@mastema/sim';

import { everyRoom, playDungeon, wayOut } from '../whole-way';
import { rateOf, type Spread, spreadOf } from './report';

/** Where a guard began. */
export interface Home {
  /** Its room, as its place in the plan. */
  readonly room: number;
  /** The number of its hall from the entrance, from 1, or `null` for a side room. */
  readonly hall: number | null;
}

/** Where each who is not the player began, by his id in the run. */
export function homesOf({ plan }: Dungeon): ReadonlyMap<number, Home> {
  const homes = new Map<number, Home>();
  let halls = 0;
  for (const { placed, spawns } of plan.fights) {
    const hall = plan.templates[placed]?.part === 'main' ? ++halls : null;
    // The game puts the player before those of the plan.
    for (const spawn of spawns) homes.set(spawn + 1, { room: placed, hall });
  }
  return homes;
}

/** A lull that ends no fight, in ticks. */
const LULL = TICKS_PER_SECOND;

export interface Fights {
  /** The ticks on which somebody hunted him. */
  readonly fighting: number;
  readonly fights: number;
  /** The fights in which guards of two rooms or more hunted him, and of two halls or more. */
  readonly joined: number;
  readonly joinedHalls: number;
}

/** Tells the fights of one run apart, from those who hunt him tick for tick. */
export function createFights(homes: ReadonlyMap<number, Home>) {
  const rooms = new Set<number>();
  const halls = new Set<number>();
  const sum = { fighting: 0, fights: 0, joined: 0, joinedHalls: 0 };
  let quiet = Infinity;
  return {
    tick(hunters: readonly number[]): void {
      if (hunters.length === 0) {
        quiet += 1;
        return;
      }
      sum.fighting += 1;
      if (quiet > LULL) {
        sum.fights += 1;
        rooms.clear();
        halls.clear();
      }
      quiet = 0;
      for (const id of hunters) {
        const home = homes.get(id);
        if (!home) continue;
        // Each fight is counted once, when the second room or hall comes into it.
        if (!rooms.has(home.room) && rooms.add(home.room).size === 2) sum.joined += 1;
        if (home.hall === null || halls.has(home.hall)) continue;
        if (halls.add(home.hall).size === 2) sum.joinedHalls += 1;
      }
    },
    result: (): Fights => ({ ...sum }),
  };
}

export interface WholeRun extends Fights {
  readonly seed: number;
  /** `left`, `dead`, or why he got no further (`Way.end`). */
  readonly end: string;
  readonly ticks: number;
  /** How many stood against him, and how many of them lived at the end. */
  readonly guards: number;
  readonly alive: number;
  /** Whose guard took the last of his health, for one who died. */
  readonly felledBy: string | null;
}

/**
 * One run through the dungeon of a seed. By the way out he can die and leaves the side rooms be;
 * through every room he cannot, as in the proof.
 */
export async function goWhole(seed: number, way: 'way out' | 'every room'): Promise<WholeRun> {
  let count: ReturnType<typeof createFights> | undefined;
  let homes: ReadonlyMap<number, Home> = new Map();
  const {
    sim,
    way: { end, ticks },
  } = await playDungeon(seed, {
    errands: way === 'way out' ? wayOut : everyRoom,
    undying: way === 'every room',
    seen: (dungeon) => {
      homes = homesOf(dungeon);
      const fights = createFights(homes);
      count = fights;
      return (_, hunters) => {
        fights.tick(hunters);
      };
    },
  });
  if (!count) throw new Error('A way that was gone had its fights counted');
  const guards = sim.characters.filter(({ id }) => homes.has(id));
  const felledBy = (): string => {
    const by = describeCombat(sim, 0).felledBy;
    const home = by === null ? undefined : homes.get(by);
    if (!home) return 'nobody’s blow';
    return home.hall === null ? 'a side room' : `hall ${String(home.hall)}`;
  };
  return {
    seed,
    end,
    ticks,
    ...count.result(),
    guards: guards.length,
    alive: guards.filter(({ dead }) => !dead).length,
    felledBy: end === 'dead' ? felledBy() : null,
  };
}

export interface WholeReport {
  readonly runs: number;
  readonly out: number;
  /** In percent, with how far off it may be. */
  readonly rate: number;
  readonly margin: number;
  /** How many of the dead fell to the guard of each place. */
  readonly felled: Readonly<Record<string, number>>;
  /** Those who neither got out nor died. */
  readonly stuck: readonly { readonly seed: number; readonly end: string }[];
  /** The length of a run that got out, in minutes. */
  readonly minutes: Spread;
  /** The share of all ticks on which somebody hunted him. */
  readonly fighting: number;
  /** The fights of a run, those joined by another room and by another hall, in the mean. */
  readonly fights: number;
  readonly joined: number;
  readonly joinedHalls: number;
  /** The guards of a run, and those still alive at its end, in the mean. */
  readonly guards: number;
  readonly alive: number;
}

export function reportWhole(runs: readonly WholeRun[]): WholeReport {
  const sum = (of: (run: WholeRun) => number): number =>
    runs.reduce((total, run) => total + of(run), 0);
  const mean = (of: (run: WholeRun) => number): number =>
    Number((sum(of) / runs.length).toFixed(2));
  const out = runs.filter(({ end }) => end === 'left');
  const felled = runs.flatMap(({ felledBy }) => felledBy ?? []).sort();
  return {
    runs: runs.length,
    out: out.length,
    ...rateOf(out.length, runs.length),
    felled: Object.fromEntries(
      [...new Set(felled)].map((place) => [place, felled.filter((each) => each === place).length]),
    ),
    stuck: runs
      .filter(({ end }) => end !== 'left' && end !== 'dead')
      .map(({ seed, end }) => ({ seed, end })),
    minutes: spreadOf(out.map(({ ticks }) => ticks / (60 * TICKS_PER_SECOND))),
    fighting: Number((sum(({ fighting }) => fighting) / sum(({ ticks }) => ticks)).toFixed(3)),
    fights: mean(({ fights }) => fights),
    joined: mean(({ joined }) => joined),
    joinedHalls: mean(({ joinedHalls }) => joinedHalls),
    guards: mean(({ guards }) => guards),
    alive: mean(({ alive }) => alive),
  };
}

/** The lines for a pull request. `took`: how long the measuring did, in seconds. */
export function lineOfWhole(name: string, report: WholeReport, took: number): string {
  const { runs, out, rate, margin, felled, stuck, minutes, fighting } = report;
  const { fights, joined, joinedHalls, guards, alive } = report;
  const fell = Object.entries(felled).map(([place, count]) => `${place}: ${String(count)}`);
  return [
    `${name}: ${String(out)} of ${String(runs)} out, ${rate.toFixed(1)} % ±${margin.toFixed(1)}, ` +
      `${String(minutes.median)} min in the median for those (${String(minutes.tenth)} to ` +
      `${String(minutes.ninetieth)} for eight in ten), ${String(Math.round(took))} s (watched)`,
    ...(fell.length > 0 ? [`  fell to ${fell.join(', ')}`] : []),
    `  ${String(Math.round(100 * fighting))} % of the time hunted, ${String(fights)} fights a run, ` +
      `joined by another room ${String(joined)}, by another hall ${String(joinedHalls)}; ` +
      `${String(alive)} of ${String(guards)} guards alive at the end`,
    ...stuck.map(
      ({ seed, end }) => `  stuck: seed ${String(seed)} (?dungeon=${String(seed)}): ${end}`,
    ),
  ].join('\n');
}
