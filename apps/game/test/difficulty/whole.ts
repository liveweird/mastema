// The watched run through whole dungeons, everyone in them awake: what one way through
// (`../whole-way.ts`) is measured by, and what many say in sum, for the Warrior and for each other
// class (`habits.ts`). What it does not tell is in docs/design/ai.md.
import type { Dungeon } from '@mastema/dungeon-gen';
import { carriedOf, describeCombat, findOf, type Sim, TICKS_PER_SECOND } from '@mastema/sim';

import { CLASSES, type PlayerClass } from '../../src/classes';
import { entry, LEVELS, POTION } from '../../src/content';
import { DEFAULT_LEVEL, type LevelName } from '../../src/level';
import { byThePotions, everyRoom, playDungeon, type Setting, wayOut } from '../whole-way';
import { type ClassHabits, HABITS, type Tally } from './habits';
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
  /** For one who is not the Warrior. */
  readonly ofClass?: Tally;
  /** For one who drinks. */
  readonly potions?: Potions;
}

/**
 * The healing potions of a run: how many lay in the dungeon, and how many he picked up and drank.
 * Those that guards hold do not count: he who goes by the potions takes none of them.
 */
export interface Potions {
  readonly lay: number;
  readonly found: number;
  readonly drunk: number;
}

/** How a way is gone: what he sets out to do, who he is and what he does besides. */
type Gone = Pick<Setting, 'errands' | 'undying' | 'playerClass' | 'potions'> & {
  readonly habits?: (room: Dungeon['room'], sim: Sim) => ClassHabits;
  /**
   * Whether he takes only a door of his own floor for one before him (`walking`), as one with a pace
   * of his own does. The Warrior's way out is gone without, so that its line stays what it was.
   */
  readonly ownFloor?: boolean;
};

const { rogue, hunter } = CLASSES;
const byWayOut = (playerClass: PlayerClass, way: keyof typeof HABITS): Gone => ({
  errands: wayOut,
  playerClass,
  habits: HABITS[way],
});

/** One who drinks: he starts with so many potions and does these errands. */
const drinking = (
  potions: number,
  errands: Gone['errands'],
  playerClass?: PlayerClass,
  way?: keyof typeof HABITS,
): Gone => ({
  errands,
  potions,
  ...(playerClass && { playerClass }),
  ...(way && { habits: HABITS[way] }),
});

export const WAYS = {
  'way out': { errands: wayOut },
  'every room': { errands: everyRoom, undying: true },
  'rogue way out': byWayOut(rogue, 'rogue way out'),
  'rogue way out with torch': byWayOut(rogue, 'rogue way out with torch'),
  'hunter way out': byWayOut(hunter, 'hunter way out'),
  'hunter way out with torch': byWayOut(hunter, 'hunter way out with torch'),
  'by the potions': { ...drinking(0, byThePotions), ownFloor: true },
  'way out with two potions': drinking(2, wayOut),
  'rogue by the potions': drinking(0, byThePotions, rogue, 'rogue way out'),
  'rogue way out with two potions': drinking(2, wayOut, rogue, 'rogue way out'),
  'hunter by the potions': drinking(0, byThePotions, hunter, 'hunter way out'),
  'hunter way out with two potions': drinking(2, wayOut, hunter, 'hunter way out'),
} satisfies Readonly<Record<string, Gone>>;

export type Way = keyof typeof WAYS;

/** How many potions the level has him start with. */
const givenBy = (level: LevelName = DEFAULT_LEVEL): number =>
  entry(LEVELS, level).carries.filter((item) => item === POTION).length;

/**
 * One run through the dungeon of a seed. By the way out he can die and leaves the side rooms be;
 * by the potions he can too, and goes into those that hold one. Through every room he cannot, as in
 * the proof. He drinks on a way with potions, and on a level that has him start with some.
 */
export async function goWhole(seed: number, way: Way, level?: LevelName): Promise<WholeRun> {
  let count: ReturnType<typeof createFights> | undefined;
  let homes: ReadonlyMap<number, Home> = new Map();
  let habits: ClassHabits | undefined;
  const { habits: habitsOf, ownFloor, ...gone }: Gone = WAYS[way];
  const { potions } = gone;
  // What a way brings takes the place of what the level gives (`playDungeon`).
  const brought = potions || givenBy(level);
  const drinks = potions !== undefined || brought > 0;
  const {
    dungeon,
    sim,
    way: { end, ticks },
  } = await playDungeon(seed, {
    ...gone,
    level,
    habits: ({ room }, sim) => {
      habits = habitsOf?.(room, sim);
      return {
        ...(ownFloor && { pace: () => 'walk' }),
        ...habits,
        drinks,
      };
    },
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
    ...(habits && { ofClass: habits.tally() }),
    ...(drinks && { potions: potionsIn(dungeon, sim, brought) }),
  };
}

function potionsIn({ room }: Dungeon, sim: Sim, brought: number): Potions {
  const isPotion = ({ item, heldBy }: Dungeon['room']['finds'][number]): boolean =>
    item === POTION && heldBy === null;
  const found = room.finds.filter((each, find) => isPotion(each) && findOf(sim, find) === 0).length;
  const lay = room.finds.filter(isPotion).length;
  return { lay, found, drunk: brought + found - carriedOf(sim, 0, POTION) };
}

/** What many runs of a class say beside what those of the Warrior do. */
export interface ClassReport {
  /** The openings of all runs, and those that came off. */
  readonly tried: number;
  readonly cameOff: number;
  /** The foes that he could not open on, and the seeds where there was one. */
  readonly passedBy: { readonly foes: number; readonly seeds: readonly number[] };
  /** What is left of each kind of ammunition at the end of a run, in the mean. */
  readonly left: Readonly<Record<string, number>>;
  /** The runs in which a quiver was empty at some time. */
  readonly ranDry: number;
  /** The length of a run, however it ended, in minutes. */
  readonly minutes: Spread;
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
  readonly ofClass?: ClassReport;
  /** The potions of a run, in the mean. */
  readonly potions?: Potions;
}

export function reportWhole(runs: readonly WholeRun[]): WholeReport {
  const sum = (of: (run: WholeRun) => number): number =>
    runs.reduce((total, run) => total + of(run), 0);
  const mean = (of: (run: WholeRun) => number): number =>
    Number((sum(of) / runs.length).toFixed(2));
  const out = runs.filter(({ end }) => end === 'left');
  const minutesOf = (some: readonly WholeRun[]): Spread =>
    spreadOf(some.map(({ ticks }) => ticks / (60 * TICKS_PER_SECOND)));
  const ofClass = (): ClassReport => {
    const tally = (of: (tally: Tally) => number): number =>
      sum((run) => (run.ofClass ? of(run.ofClass) : 0));
    const kinds = Object.keys(runs[0]?.ofClass?.left ?? {});
    return {
      tried: tally(({ tried }) => tried),
      cameOff: tally(({ cameOff }) => cameOff),
      passedBy: {
        foes: tally(({ passedBy }) => passedBy),
        seeds: runs.flatMap(({ seed, ofClass }) => (ofClass?.passedBy ? [seed] : [])),
      },
      left: Object.fromEntries(
        kinds.map((kind) => [
          kind,
          Number((tally(({ left }) => left[kind] ?? 0) / runs.length).toFixed(1)),
        ]),
      ),
      ranDry: tally(({ ranDry }) => Number(ranDry)),
      minutes: minutesOf(runs),
    };
  };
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
    minutes: minutesOf(out),
    fighting: Number((sum(({ fighting }) => fighting) / sum(({ ticks }) => ticks)).toFixed(3)),
    fights: mean(({ fights }) => fights),
    joined: mean(({ joined }) => joined),
    joinedHalls: mean(({ joinedHalls }) => joinedHalls),
    guards: mean(({ guards }) => guards),
    alive: mean(({ alive }) => alive),
    ...(runs.some((run) => run.ofClass) && { ofClass: ofClass() }),
    ...(runs.some((run) => run.potions) && {
      potions: {
        lay: mean(({ potions }) => potions?.lay ?? 0),
        found: mean(({ potions }) => potions?.found ?? 0),
        drunk: mean(({ potions }) => potions?.drunk ?? 0),
      },
    }),
  };
}

/** The lines that only a class has. */
function linesOfClass({ runs, ofClass }: WholeReport): string[] {
  if (!ofClass) return [];
  const { tried, cameOff, passedBy, left, ranDry, minutes } = ofClass;
  const lines = [
    `  all runs: ${String(minutes.median)} min in the median (${String(minutes.tenth)} to ` +
      `${String(minutes.ninetieth)} for eight in ten)`,
  ];
  if (tried > 0 || passedBy.foes > 0) {
    const share = tried > 0 ? Math.round((100 * cameOff) / tried) : 0;
    lines.push(
      `  openings: ${String(tried)} tried, ${String(cameOff)} came off (${String(share)} %); ` +
        `${String(passedBy.foes)} foes that he could not open on`,
    );
  }
  if (passedBy.seeds.length > 0)
    lines.push(`  could not open in seeds ${passedBy.seeds.join(', ')}`);
  const quivers = Object.entries(left).map(([kind, count]) => `${kind} ${String(count)}`);
  if (quivers.length > 0) {
    lines.push(
      `  left at the end in the mean: ${quivers.join(', ')}; a quiver was empty at some time in ` +
        `${String(ranDry)} of ${String(runs)} runs`,
    );
  }
  return lines;
}

/** The lines for a pull request. `took`: how long the measuring did, in seconds. */
export function lineOfWhole(name: string, report: WholeReport, took: number): string {
  const { runs, out, rate, margin, felled, stuck, minutes, fighting } = report;
  const { fights, joined, joinedHalls, guards, alive, potions } = report;
  const fell = Object.entries(felled).map(([place, count]) => `${place}: ${String(count)}`);
  return [
    `${name}: ${String(out)} of ${String(runs)} out, ${rate.toFixed(1)} % ±${margin.toFixed(1)}, ` +
      `${String(minutes.median)} min in the median for those (${String(minutes.tenth)} to ` +
      `${String(minutes.ninetieth)} for eight in ten), ${String(Math.round(took))} s (watched)`,
    ...(fell.length > 0 ? [`  fell to ${fell.join(', ')}`] : []),
    `  ${String(Math.round(100 * fighting))} % of the time hunted, ${String(fights)} fights a run, ` +
      `joined by another room ${String(joined)}, by another hall ${String(joinedHalls)}; ` +
      `${String(alive)} of ${String(guards)} guards alive at the end`,
    ...(potions
      ? [
          `  potions a run: ${String(potions.lay)} lay there, ${String(potions.found)} found, ` +
            `${String(potions.drunk)} drunk`,
        ]
      : []),
    ...linesOfClass(report),
    ...stuck.map(
      ({ seed, end }) => `  stuck: seed ${String(seed)} (?dungeon=${String(seed)}): ${end}`,
    ),
  ].join('\n');
}
