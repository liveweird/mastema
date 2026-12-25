// The table of the measure: what is fought, with which seeds, and what the bot is to win of it.
import type { Room } from '@mastema/contracts';
import { secondsToTicks } from '@mastema/sim';

import { entry, FIGHTS, ROOMS } from '../../src/content';
import { roomOf } from '../../src/duel';
import { type FightRecord, runBatch, type Seeds, TIME_OUT, withBot } from './batch';

/** Fights that differ only in their seeds. */
export interface Part {
  /** The room with those who take part, the player not yet handed to the bot. */
  readonly room: Room;
  /** In ticks. */
  readonly timeOut: number;
  readonly seeds: Seeds;
}

export interface Kind {
  readonly name: string;
  /** Fixed seeds, so the rate moves only when the rules or the numbers do. */
  readonly parts: readonly Part[];
  /** What the bot is to win, in percent. The band is the user's: never widen it without asking. */
  readonly band: { readonly from: number; readonly to: number };
  /** Whether a rate outside the band fails the run. One that does not is only watched. */
  readonly gated: boolean;
}

/** The fights of content/fights under this id. */
function fought(id: string, from: number, to: number): Part {
  const fight = entry(FIGHTS, id);
  return { room: roomOf(fight), timeOut: secondsToTicks(fight.timeOut), seeds: { from, to } };
}

export const ONE_GOBLIN: Kind = {
  name: 'one-goblin',
  parts: [{ room: entry(ROOMS, 'duel'), timeOut: TIME_OUT, seeds: { from: 1, to: 2000 } }],
  band: { from: 80, to: 90 },
  gated: true,
};

// Each of the two group kinds has two halves: in the second an archer stands in for a skirmisher.

export const TWO_GOBLINS: Kind = {
  name: 'two-goblins',
  parts: [fought('two-skirmishers', 1, 1000), fought('skirmisher-and-archer', 1001, 2000)],
  band: { from: 40, to: 50 },
  gated: false,
};

export const THREE_GOBLINS: Kind = {
  name: 'three-goblins',
  parts: [fought('three-skirmishers', 1, 1000), fought('two-skirmishers-and-archer', 1001, 2000)],
  band: { from: 5, to: 15 },
  gated: false,
};

// Each orc is fought alone, in the plain room of the duel.

export const ORC_WARRIOR: Kind = {
  name: 'orc-warrior',
  parts: [fought('orc-warrior', 1, 2000)],
  band: { from: 55, to: 65 },
  gated: false,
};

export const ORC_BRUTE: Kind = {
  name: 'orc-brute',
  parts: [fought('orc-brute', 1, 2000)],
  band: { from: 55, to: 65 },
  gated: false,
};

/** The skills that a duel gives the Warrior little cause for. The group kinds must show them. */
export const FOR_A_CROWD: readonly string[] = ['whirlwind', 'hold-ground'];
/** The skills of a goblin that has allies. In a duel there is nobody to call. */
export const FOR_ALLIES: readonly string[] = ['goblin-shout'];

/** Each has a file `<name>.measure.ts`, which `make difficulty` runs. */
export const KINDS: readonly Kind[] = [
  ONE_GOBLIN,
  TWO_GOBLINS,
  THREE_GOBLINS,
  ORC_WARRIOR,
  ORC_BRUTE,
];

/** The fights of a kind, the bot in the player's place. `ofEach` cuts every part short. */
export async function runKind(
  { parts }: Kind,
  { ofEach = Infinity }: { ofEach?: number } = {},
): Promise<FightRecord[]> {
  const records: FightRecord[] = [];
  for (const { room, timeOut, seeds } of parts) {
    const some = { from: seeds.from, to: Math.min(seeds.to, seeds.from + ofEach - 1) };
    records.push(...(await runBatch(withBot(room), some, { timeOut })));
  }
  return records;
}
