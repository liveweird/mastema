// The table of the measure: what is fought, by which class, with which seeds, and what the bot is to
// win of it. The Warrior's kinds come first. Each other class has its own, over fights that it opens
// its own way (docs/milestones/m5.md, section 4).
import type { Room } from '@mastema/contracts';
import { secondsToTicks } from '@mastema/sim';

import { CLASSES, DEFAULT_CLASS, type PlayerClass } from '../../src/classes';
import { entry, FIGHTS, ROOMS } from '../../src/content';
import { roomOf, withClass } from '../../src/duel';
import type { LevelName } from '../../src/level';
import {
  demandBot,
  type FightRecord,
  runBatch,
  type Script,
  type Seeds,
  TIME_OUT,
  withBot,
} from './batch';
import { createRunner } from './runner';
import { createSniper } from './sniper';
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
  /** How hard the fights are. Left out, Normal, for which alone there are bands. */
  readonly level?: LevelName;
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
const ROGUE_OPENED: Readonly<Record<string, Band>> = {
  [TWO_GOBLINS.name]: { from: 60, to: 75 },
  [THREE_GOBLINS.name]: { from: 5, to: 15 },
  [ORC_BRUTE.name]: { from: 55, to: 65 },
};
/** And caught, face to face. The other three are only watched. */
const ROGUE_CAUGHT: Readonly<Record<string, Band>> = {
  [ONE_GOBLIN.name]: { from: 70, to: 80 },
  [ORC_WARRIOR.name]: { from: 50, to: 60 },
};
/**
 * What the Hunter is to win when he is caught, by the user's word too. What he opens from the dark
 * has no band, for his Aimed Shot is as deadly there as a Backstab, nor has the orc warrior face to
 * face, who begins too far off to have noticed him.
 */
const HUNTER_CAUGHT: Readonly<Record<string, Band>> = {
  [ONE_GOBLIN.name]: { from: 70, to: 80 },
  [TWO_GOBLINS.name]: { from: 45, to: 55 },
  [THREE_GOBLINS.name]: { from: 5, to: 15 },
  [ORC_BRUTE.name]: { from: 50, to: 60 },
};

/**
 * One of the Warrior's kinds in the room `watch`, where the foes look away from the way in in one half
 * and across it in the other. Whom he fights in a half is whom the Warrior does in his. The room
 * itself holds one goblin that looks away.
 */
function watched({ name }: Kind): readonly Part[] {
  const away =
    name === ONE_GOBLIN.name
      ? { room: entry(ROOMS, 'watch'), timeOut: TIME_OUT, seeds: { from: 1, to: 1000 } }
      : fought(`watch-${name}-away`, 1, 1000);
  return [away, fought(`watch-${name}-across`, 1001, 2000)];
}

/** These kinds, the five unless told else, as a class opens them, its script first and then its bot. */
const opened = (
  as: PlayerClass,
  script: () => Script,
  bands: Readonly<Record<string, Band>> = {},
  kinds: readonly Kind[] = KINDS,
): readonly Kind[] =>
  kinds.map((kind) =>
    asked(
      { name: `${as.character}-${kind.name}`, parts: watched(kind), as, script },
      bands[kind.name],
    ),
  );

/** The Warrior's five as they are, face to face, with another in his place: what being caught costs. */
const caught = (as: PlayerClass, bands: Readonly<Record<string, Band>> = {}): readonly Kind[] =>
  KINDS.map(({ name, parts }) =>
    asked({ name: `${as.character}-face-${name}`, parts, as }, bands[name]),
  );

/** Only watched: the five face to face by a script that has him all of the fight and does one thing. */
const tricked = (as: PlayerClass, trick: string, script: () => Script): readonly Kind[] =>
  KINDS.map(({ name, parts }) =>
    asked({ name: `${as.character}-${trick}-${name}`, parts, as, script }, undefined),
  );

/** Only watched: the opened ones by one to whom everything comes 0.25 s later. */
const late = (kinds: readonly Kind[], as: PlayerClass, personality: string): readonly Kind[] =>
  kinds.map(({ name, parts, script }) =>
    asked(
      {
        name: name.replace(`${as.character}-`, `${as.character}-late-`),
        parts,
        as: { ...as, personality },
        ...(script && { script }),
      },
      undefined,
    ),
  );

/** Each has a file `<name>.measure.ts`, which `make difficulty` runs. */
export const ROGUE_KINDS = opened(CLASSES.rogue, createStalker, ROGUE_OPENED);
export const ROGUE_FACE = caught(CLASSES.rogue, ROGUE_CAUGHT);
/** One who only stabs must lose most fights. */
export const ROGUE_STABS = tricked(CLASSES.rogue, 'stabs', createStabber);
export const ROGUE_LATE = late(ROGUE_KINDS, CLASSES.rogue, 'late-rogue');

export const HUNTER_KINDS = opened(CLASSES.hunter, createSniper);
export const HUNTER_FACE = caught(CLASSES.hunter, HUNTER_CAUGHT);
/** One who only runs and shoots must not beat what a band would ask. */
export const HUNTER_RUNS = tricked(CLASSES.hunter, 'runs', createRunner);
export const HUNTER_LATE = late(HUNTER_KINDS, CLASSES.hunter, 'late-hunter');

// Two of the Warrior's kinds again, with a lit torch in the hand of one skirmisher.
const TORCH_ONE_GOBLIN: Kind = {
  name: 'torch-one-goblin',
  parts: [fought('torch-one-goblin', 1, 2000)],
};
const TORCH_TWO_GOBLINS: Kind = {
  name: 'torch-two-goblins',
  parts: [
    fought('torch-two-skirmishers', 1, 1000),
    fought('torch-skirmisher-and-archer', 1001, 2000),
  ],
};

/** Only watched, by the user's word: each is a kind above but for the torch. */
export const TORCH_KINDS: readonly Kind[] = [
  asked(TORCH_ONE_GOBLIN, undefined),
  asked(TORCH_TWO_GOBLINS, undefined),
  ...opened(CLASSES.rogue, createStalker, {}, [TORCH_TWO_GOBLINS]),
  ...opened(CLASSES.hunter, createSniper, {}, [TORCH_TWO_GOBLINS]),
];

/** The names of the kinds of one goblin and of two. */
const GOBLINS = /(one-goblin|two-goblins)$/;

/**
 * Only watched: what a level makes of the fights with a goblin and with two that have a band on
 * Normal, for each class.
 */
export const levelKinds = (level: LevelName): readonly Kind[] =>
  [...KINDS, ...ROGUE_KINDS, ...ROGUE_FACE, ...HUNTER_FACE].flatMap(({ band, ...kind }) =>
    band && GOBLINS.test(kind.name)
      ? [asked({ ...kind, name: `${level}-${kind.name}`, level }, undefined)]
      : [],
  );

/** The fights of a kind, the bot in the player's place. `ofEach` cuts every part short. */
export async function runKind(
  { parts, as = CLASSES[DEFAULT_CLASS], script, level }: Kind,
  { ofEach = Infinity }: { ofEach?: number } = {},
): Promise<FightRecord[]> {
  const records: FightRecord[] = [];
  for (const { room, timeOut, seeds } of parts) {
    const some = { from: seeds.from, to: Math.min(seeds.to, seeds.from + ofEach - 1) };
    const taken = withClass(room, as);
    if (!script) {
      const bot = withBot(taken, as.personality);
      records.push(...(await runBatch(bot, some, { timeOut, level })));
      continue;
    }
    // A script has him as a player, and may give him to the bot, which has to be its own.
    demandBot(taken, as.personality);
    records.push(...(await runBatch(taken, some, { timeOut, script, level })));
  }
  return records;
}
