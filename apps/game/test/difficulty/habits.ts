// What each class does on its way through a dungeon beside what the Warrior does, by the way that it
// is played. From the dark, as it is meant to be: without a torch, sneaking where a foe may be, and
// opening on each that it sees unaware. Or with the torch in the hand, straight on as the Warrior
// goes, to see what that costs. The Hunter picks up his arrows either way.
import type { Room } from '@mastema/contracts';
import { arrowsOf, type Command, type Sim } from '@mastema/sim';

import type { Doing, Habits } from '../whole-way';
import { createFetching } from './fetching';
import { createOpenings, type Openings, type OpeningTally } from './openings';
import type { Opens } from './scripted';
import { createSneaking } from './sneaking';
import { SHOT, snipe } from './sniper';
import { BLOW, stalk } from './stalker';

/** What his way tells of a class, beside what it tells of the Warrior. */
export interface Tally extends OpeningTally {
  /** What is left in each of his quivers, by the kind. */
  readonly left: Readonly<Record<string, number>>;
  /** Whether one of them was empty at some time. */
  readonly ranDry: boolean;
}

export type ClassHabits = Habits & { readonly tally: () => Tally };

type Ground = Pick<Room, 'areas' | 'doorways'>;

/** The torch that he holds, let fall. */
function* dropping(): Doing {
  yield [{ kind: 'drop', character: 0 } satisfies Command];
}

/** What all ways of a class share: the count of its quivers, and the Hunter's picking up. */
function habitsOf(sim: Sim, habits: Habits, openings?: Openings): ClassHabits {
  const [he] = sim.characters;
  if (!he) throw new Error('Nobody is there to go');
  const kinds = he.stats.supplies.ammunition.map(({ kind }) => kind);
  const fetching = kinds.length > 0 ? createFetching(sim, habits.pace) : null;
  let ranDry = false;
  return {
    ...habits,
    ...(fetching && { detour: fetching.detour }),
    seen: (now, hunters, brain) => {
      habits.seen?.(now, hunters, brain);
      openings?.seen(now, hunters);
      fetching?.seen(now, hunters);
      ranDry ||= kinds.some((kind) => arrowsOf(now, 0, kind) === 0);
    },
    tally: () => ({
      ...(openings?.tally() ?? { tried: 0, cameOff: 0, passedBy: 0 }),
      left: Object.fromEntries(kinds.map((kind) => [kind, arrowsOf(sim, 0, kind)])),
      ranDry,
    }),
  };
}

function fromTheDark(room: Ground, sim: Sim, skill: string, opens: Opens): ClassHabits {
  const sneaking = createSneaking(room, sim);
  const openings = createOpenings(sim, skill, opens);
  const holdsTorch = (): boolean => sim.lights.some(({ carriedBy }) => carriedBy === 0);
  return habitsOf(
    sim,
    {
      pace: sneaking.pace,
      keepsTorch: false,
      // His torch goes first: some skills need the hand that holds it.
      breaksIn: () => (holdsTorch() ? dropping() : openings.breaksIn()),
      keeps: openings.keeps,
      seen: sneaking.seen,
    },
    openings,
  );
}

const withTorch = (_: Ground, sim: Sim): ClassHabits => habitsOf(sim, {});

/** By the name of the way, which begins with the class. */
export const HABITS = {
  'rogue way out': (room: Ground, sim: Sim) => fromTheDark(room, sim, BLOW, stalk),
  'rogue way out with torch': withTorch,
  'hunter way out': (room: Ground, sim: Sim) => fromTheDark(room, sim, SHOT, snipe),
  'hunter way out with torch': withTorch,
} as const;
