// The table of the measure: what is fought, by which class, with which seeds, and what the bot is to
// win of it. The Warrior's kinds come first. Each other class has its own, over fights that it opens
// its own way (docs/milestones/m5.md, section 4).
import type { Room } from '@mastema/contracts';
import { secondsToTicks } from '@mastema/sim';

import { CLASSES, DEFAULT_CLASS, type PlayerClass } from '../../src/classes';
import { entry, FIGHTS, ROOMS } from '../../src/content';
import { roomOf, withClass } from '../../src/duel';
import {
  demandBot,
  type FightRecord,
  runBatch,
  type Script,
  type Seeds,
  TIME_OUT,
  withBot,
} from './batch';
import { createStabber } from './stabber';
import { createStalker } from './stalker';

/** Fights that differ only in their seeds. */
export interface Part {
  /** The room with those who take part, the player not yet handed to the bot. */
  readonly room: Room;
  /** In ticks. */
  readonly timeOut: number;
  readonly seeds: Seeds;
}

export interface Band {
  readonly from: number;
  readonly to: number;
}

export interface Kind {
  readonly name: string;
  /** Fixed seeds, so the rate moves only when the rules or the numbers do. */
  readonly parts: readonly Part[];
  /**
   * What the bot is to win, in percent: a rate outside it fails the run. Left out, the kind is only
   * watched. The band is the user's: never widen it without asking.
   */
  readonly band?: Band;
  /** Who is put in the player's place, with his bot. Left out, the Warrior. */
  readonly as?: PlayerClass;
  /** Who has him in each fight before the bot, or for all of it. Left out, the bot from the start. */
  readonly script?: () => Script;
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
};

// Each of the two group kinds has two halves: in the second an archer stands in for a skirmisher.

export const TWO_GOBLINS: Kind = {
  name: 'two-goblins',
  parts: [fought('two-skirmishers', 1, 1000), fought('skirmisher-and-archer', 1001, 2000)],
  band: { from: 40, to: 50 },
};

export const THREE_GOBLINS: Kind = {
  name: 'three-goblins',
  parts: [fought('three-skirmishers', 1, 1000), fought('two-skirmishers-and-archer', 1001, 2000)],
  band: { from: 5, to: 15 },
};

// Each orc is fought alone, in the plain room of the duel.

export const ORC_WARRIOR: Kind = {
  name: 'orc-warrior',
  parts: [fought('orc-warrior', 1, 2000)],
  band: { from: 55, to: 65 },
};

export const ORC_BRUTE: Kind = {
  name: 'orc-brute',
  parts: [fought('orc-brute', 1, 2000)],
  band: { from: 55, to: 65 },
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

/** How many fights a kind that is only watched has. */
const WATCHED = 400;

/** The first seeds of each part, so many fights in all. */
const first = (parts: readonly Part[], fights: number): readonly Part[] =>
  parts.map((part) => ({
    ...part,
    seeds: { from: part.seeds.from, to: part.seeds.from + fights / parts.length - 1 },
  }));

/** A kind with what is asked of it, or only watched, in fewer fights. */
const asked = (kind: Omit<Kind, 'band'>, band: Band | undefined): Kind =>
  band ? { ...kind, band } : { ...kind, parts: first(kind.parts, WATCHED) };

/**
 * What the Rogue is to win, by the user's word (docs/milestones/m5.md, decision 1). A lone foe that
 * has not noticed him has no band: a Backstab from the dark kills a goblin, and that is meant.
 */
const OPENED: Readonly<Record<string, Band>> = {
  [TWO_GOBLINS.name]: { from: 60, to: 75 },
  [THREE_GOBLINS.name]: { from: 5, to: 15 },
  [ORC_BRUTE.name]: { from: 55, to: 65 },
};
/** And caught, face to face. The other three are only watched. */
const CAUGHT: Readonly<Record<string, Band>> = {
  [ONE_GOBLIN.name]: { from: 70, to: 80 },
  [ORC_WARRIOR.name]: { from: 50, to: 60 },
};

/**
 * One of the Warrior's kinds as the Rogue has it: opened by his stalker in the room `watch`, where the
 * foes look away from the way in in one half and across it in the other. Whom he fights in a half is
 * whom the Warrior does in his. The room itself holds one goblin that looks away.
 */
function opened({ name }: Kind): Kind {
  const away =
    name === ONE_GOBLIN.name
      ? { room: entry(ROOMS, 'watch'), timeOut: TIME_OUT, seeds: { from: 1, to: 1000 } }
      : fought(`watch-${name}-away`, 1, 1000);
  return asked(
    {
      name: `rogue-${name}`,
      parts: [away, fought(`watch-${name}-across`, 1001, 2000)],
      as: CLASSES.rogue,
      script: createStalker,
    },
    OPENED[name],
  );
}

/** Each has a file `<name>.measure.ts`, which `make difficulty` runs. */
export const ROGUE_KINDS: readonly Kind[] = KINDS.map(opened);

/** The Warrior's five as they are, face to face, with the Rogue in his place: what being caught costs. */
export const ROGUE_FACE: readonly Kind[] = KINDS.map(({ name, parts }) =>
  asked({ name: `rogue-face-${name}`, parts, as: CLASSES.rogue }, CAUGHT[name]),
);

/** Only watched: one who only stabs must lose most fights. */
export const ROGUE_STABS: readonly Kind[] = KINDS.map(({ name, parts }) =>
  asked(
    { name: `rogue-stabs-${name}`, parts, as: CLASSES.rogue, script: createStabber },
    undefined,
  ),
);

/** Only watched: one to whom everything comes 0.25 s later. */
export const ROGUE_LATE: readonly Kind[] = ROGUE_KINDS.map(({ name, parts }) =>
  asked(
    {
      name: name.replace('rogue-', 'rogue-late-'),
      parts,
      as: { ...CLASSES.rogue, personality: 'late-rogue' },
      script: createStalker,
    },
    undefined,
  ),
);

/** The fights of a kind, the bot in the player's place. `ofEach` cuts every part short. */
export async function runKind(
  { parts, as = CLASSES[DEFAULT_CLASS], script }: Kind,
  { ofEach = Infinity }: { ofEach?: number } = {},
): Promise<FightRecord[]> {
  const records: FightRecord[] = [];
  for (const { room, timeOut, seeds } of parts) {
    const some = { from: seeds.from, to: Math.min(seeds.to, seeds.from + ofEach - 1) };
    const taken = withClass(room, as);
    if (!script) {
      records.push(...(await runBatch(withBot(taken, as.personality), some, { timeOut })));
      continue;
    }
    // A script has him as a player, and may give him to the bot, which has to be its own.
    demandBot(taken, as.personality);
    records.push(...(await runBatch(taken, some, { timeOut, script })));
  }
  return records;
}
