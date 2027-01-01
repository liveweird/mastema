// The named shots (`shot=<name>`): a room, a fight or a dungeon, a seed, what the player is told to
// do and the tick whose picture is held. They are data, which the game, the tests and
// `make gallery` read. So this file imports no content, for the browser tests import it.
import type { Command, Point, Setup } from '@mastema/sim';

import type { Duel } from '../duel';
import type { Placing } from '../render/markings/placing';
import { type Switch, SWITCHES } from './picture';

/** A point of the world at which the gallery reads the brightness and the hue of the picture. */
export interface Place extends Point {
  readonly name: string;
}

/**
 * Where a shot is taken: in a room of content/rooms/, in the room of a fight of content/fights/ with
 * its spawns and their torches, or in the dungeon of a seed.
 */
export type ShotPlace =
  | { readonly room: string; readonly fight?: never; readonly dungeon?: never }
  | { readonly fight: string; readonly room?: never; readonly dungeon?: never }
  | { readonly dungeon: number; readonly room?: never; readonly fight?: never };

export type Shot = ShotPlace & ShotPlayed;

interface ShotPlayed {
  /** The seed of the run. */
  readonly seed: number;
  /**
   * Each command with the number of ticks run before it is given, in the order of those numbers.
   * Only the player of the room can be told anything: a brain would overwrite it.
   */
  readonly script: readonly { readonly at: number; readonly command: Command }[];
  /** The tick whose picture is held. */
  readonly tick: number;
  /**
   * What the player holds a key for in the picture, and the point of the floor that his cursor is on:
   * a shot has no keys.
   */
  readonly placing?: { readonly skill: string; readonly x: number; readonly z: number };
  /** Show the bars and the skills, which a shot otherwise hides. */
  readonly hud?: boolean;
  /** The effects of the picture to leave out. */
  readonly off?: readonly Switch[];
  /** The player's class, as named in classes.ts; left out, the Warrior. */
  readonly playerClass?: string;
  /**
   * Who of the room has no brain at work, by id, as nobody of a dungeon has: his blow would scatter
   * what the script sets alight.
   */
  readonly holds?: readonly number[];
  /** Who of the room stands elsewhere at the start than there, by id, and where he looks, in degrees. */
  readonly stands?: Readonly<
    Record<number, { readonly x: number; readonly z: number; readonly facing: number }>
  >;
  readonly places: readonly Place[];
}

/** The id of the Warrior in the rooms that have him. */
const WARRIOR = 0;

const walk = (x: number, z: number): Command => ({
  kind: 'move',
  character: WARRIOR,
  x,
  z,
  pace: 'walk',
});
/** How far the Warrior gets in a tick, in metres. A test holds it to his numbers in content. */
const METRES_PER_TICK = { sneak: 1.5 / 60, walk: 3.3 / 60 } as const;

/**
 * One straight line of a way: how he goes, and where to. Or a door that he opens before he goes on:
 * where its middle is.
 */
type Leg = readonly [pace: keyof typeof METRES_PER_TICK | 'open', x: number, z: number];

/**
 * After how many ticks of looking at a door he reaches for it, time enough to turn right round, and
 * when it is surely open.
 */
const DOOR_TICKS = { reach: 20, done: 60 } as const;

/**
 * What the Warrior is told to go from `from` along the legs, open the doors among them, stand at
 * the end of the last, and look at `aim`. It gives the tick on which he stands there, too.
 */
function way(
  from: readonly [x: number, z: number],
  legs: readonly Leg[],
  aim: readonly [x: number, z: number],
): { readonly script: Shot['script']; readonly there: number } {
  const script: { at: number; command: Command }[] = [];
  let [x, z] = from;
  let at = 0;
  for (const [pace, toX, toZ] of legs) {
    if (pace === 'open') {
      script.push({ at, command: walk(0, 0) });
      script.push({ at, command: { kind: 'aim', character: WARRIOR, x: toX, z: toZ } });
      script.push({ at: at + DOOR_TICKS.reach, command: { kind: 'interact', character: WARRIOR } });
      at += DOOR_TICKS.done;
      continue;
    }
    script.push({
      at,
      command: { kind: 'move', character: WARRIOR, x: toX - x, z: toZ - z, pace },
    });
    at += Math.round(Math.hypot(toX - x, toZ - z) / METRES_PER_TICK[pace]);
    [x, z] = [toX, toZ];
  }
  script.push({ at, command: walk(0, 0) });
  script.push({ at, command: { kind: 'aim', character: WARRIOR, x: aim[0], z: aim[1] } });
  return { script, there: at };
}

const use = (skill: string): Command => ({ kind: 'use', character: WARRIOR, skill });

const at = (name: string, x: number, y: number, z: number): Place => ({ name, x, y, z });
const floor = (name: string, x: number, z: number): Place => at(name, x, 0, z);

/** The whole duel room at the start, which the shot with every effect off shows again. */
const DUEL_START: Shot = {
  room: 'duel',
  seed: 1,
  script: [],
  tick: 1,
  places: [
    floor('floor at the goblin', -4, -2.6),
    floor('floor at the Warrior', 7, 1),
    floor('far dark corner', 7.5, -5.5),
    // A pier stands between the two, so nothing of him is drawn.
    { name: 'where the unseen goblin stands', x: -4, y: 0.8, z: -3.5 },
    { name: 'the Warrior', x: 7, y: 1, z: 0 },
  ],
};

/** Where the Warrior stands in the catacomb at the start. */
const HIS_PLACE = [8, 0] as const;
/** Between the open tomb and the fallen pier, on his way to the far half of the room. */
const PASSAGE: readonly Leg[] = [
  ['sneak', 7.4, 1],
  ['sneak', -1.2, 1],
];
/** To the middle of the room, from where he sees the goblin at its post. */
const TO_THE_MIDDLE: readonly Leg[] = [
  ['sneak', 7.4, 1],
  ['sneak', 1, 1],
  ['sneak', -1.2, -1],
];
/** Where the goblin stands until it notices somebody. */
const ITS_POST = [-6, -4.5] as const;

/** A shot of the catacomb once he has gone somewhere and stood there for half a second. */
function inCatacomb(
  legs: readonly Leg[],
  aim: readonly [x: number, z: number],
  places: readonly Place[],
  wait = 30,
): Shot {
  const { script, there } = way(HIS_PLACE, legs, aim);
  return { room: 'catacomb', seed: 1, script, tick: there + wait, places };
}

const CATACOMB_START: Shot = {
  room: 'catacomb',
  seed: 1,
  script: [],
  tick: 30,
  places: [
    { name: 'the Warrior', x: 8, y: 1, z: 0 },
    floor('floor by his torch', 7, 1.4),
    floor('floor by the fire basket', 4.2, 3.8),
    floor('floor by the pyre', 7.6, -4.6),
    floor('floor under the shaft', 8, 4),
    { name: 'a whole pier', x: 6.6, y: 1.5, z: -2.5 },
  ],
};

/** He sneaks, for the goblin stands at its post until it hears or sees him. */
const CATACOMB: Readonly<Record<string, Shot>> = {
  'catacomb-start': CATACOMB_START,
  'catacomb-dark-end': inCatacomb(
    [...PASSAGE, ['sneak', -1.6, 3.7], ['sneak', -6.2, 3.9]],
    [-9, 3],
    [
      { name: 'the Warrior', x: -6.2, y: 1, z: 3.9 },
      floor('floor beside him', -6.6, 5.4),
      { name: 'fungus in a niche', x: -10, y: 1, z: 4 },
    ],
  ),
  'catacomb-brazier': inCatacomb(
    [
      ['sneak', 7.4, 1],
      ['sneak', 4.7, 1.1],
      ['sneak', 4.9, 3.6],
    ],
    [4.2, 5],
    [
      { name: 'the Warrior', x: 4.9, y: 1, z: 3.6 },
      { name: 'fire in the basket', x: 4.2, y: 0.8, z: 5 },
      floor('floor by the fire basket', 3.2, 5.4),
    ],
  ),
  'catacomb-shaft': inCatacomb(
    [['sneak', 8.1, 4.5]],
    [5, 5.5],
    [
      { name: 'the Warrior', x: 8.1, y: 1, z: 4.5 },
      floor('floor in the shaft', 7.5, 5.2),
      floor('floor beside the shaft', 6.4, 5),
    ],
  ),
  'catacomb-fungus': inCatacomb(
    [
      ['sneak', 8, -3.9],
      ['sneak', 3.4, -5.2],
    ],
    [3, -7],
    [
      { name: 'the Warrior', x: 3.4, y: 1, z: -5.2 },
      { name: 'fungus in a niche', x: 3, y: 1, z: -7 },
    ],
  ),
  'catacomb-rune': inCatacomb(
    [...PASSAGE, ['sneak', -1.7, 3.4]],
    [-2.9, 4.6],
    [
      { name: 'the Warrior', x: -1.7, y: 1, z: 3.4 },
      { name: 'the sign on the grave', x: -2.9, y: 0.05, z: 4.6 },
    ],
  ),
  'catacomb-pyre': inCatacomb(
    [['sneak', 7.2, -4.6]],
    [8.6, -6.4],
    [
      { name: 'the Warrior', x: 7.2, y: 1, z: -4.6 },
      { name: 'fire on the pyre', x: 8.55, y: 0.9, z: -6.4 },
      floor('floor by the pyre', 7, -6.2),
    ],
  ),
  'catacomb-goblin-lit': inCatacomb(TO_THE_MIDDLE, ITS_POST, [
    { name: 'the goblin', x: -6, y: 0.8, z: -4.5 },
    floor('floor beside the goblin', -5, -4.2),
  ]),
  // The goblin has heard him and comes round a pier, which keeps the light of his torch off it.
  'catacomb-goblin-eyes': {
    ...inCatacomb(
      [...PASSAGE, ['walk', -5.5, 4]],
      [-7, 1],
      [
        { name: 'the Warrior', x: -5.5, y: 1, z: 4 },
        { name: 'the goblin', x: -4.9, y: 0.8, z: 0.9 },
      ],
      72,
    ),
    seed: 2,
  },
  // His last steps are not quiet. Then he turns his back, and the goblin comes.
  'catacomb-heard': inCatacomb(
    [...TO_THE_MIDDLE, ['walk', 0.2, -1]],
    [9, -1],
    [{ name: 'the Warrior', x: 0.2, y: 1, z: -1 }],
    62,
  ),
  'catacomb-behind-wall': inCatacomb(
    [
      ['sneak', 7.9, -3.8],
      ['sneak', 5.2, -3.55],
    ],
    [0, -3.5],
    [
      { name: 'the Warrior', x: 5.2, y: 1, z: -3.55 },
      { name: 'the pier above him', x: 6.6, y: 3, z: -2.5 },
    ],
  ),
  // The goblin has heard him and makes ready to lunge, across the picture.
  'catacomb-marking': {
    ...inCatacomb(
      [
        ['sneak', 8, -3.9],
        ['sneak', 0, -4.4],
        ['walk', -3.2, -5.2],
      ],
      ITS_POST,
      [{ name: 'the Warrior', x: -3.2, y: 1, z: -5.2 }, floor('floor in the marking', -4.6, -4.6)],
      27,
    ),
    seed: 3,
  },
  'catacomb-unlit': inCatacomb(
    [...PASSAGE, ['sneak', -1.6, 3], ['sneak', -3.6, 2.6]],
    [-7, 4.9],
    [
      { name: 'the Warrior', x: -3.6, y: 1, z: 2.6 },
      { name: 'the dead basket', x: -7.4, y: 0.35, z: 4.9 },
      { name: 'the dead torch', x: 0, y: 2, z: -1.6 },
    ],
  ),
  'catacomb-effects-off': { ...CATACOMB_START, off: SWITCHES },
};

/** From where the Warrior starts, at the foot of the stair, to its nineteenth tread. */
const UP_THE_STAIR = way([3.9, -7], [['walk', -2.35, -7]], [-2.35, 0]);

/** Up the stair to the gallery and near its open edge, from where he dodges over it. */
const TO_THE_EDGE = way(
  [3.9, -7],
  [
    ['walk', -5.5, -7],
    ['walk', -5.5, -3.6],
  ],
  [-5.5, 0],
);
/** The tick on which he dodges: half a second after he stands at the edge. */
const OVER_AT = TO_THE_EDGE.there + 30;
const OVER_THE_EDGE: Shot['script'] = [
  ...TO_THE_EDGE.script,
  { at: OVER_AT, command: walk(0, 1) },
  { at: OVER_AT, command: { kind: 'dodge', character: WARRIOR } },
  { at: OVER_AT + 1, command: walk(0, 0) },
];

/** A shot of him on his way down from the gallery, or once he is there. */
const offTheGallery = (ticks: number, y: number, z: number): Shot => ({
  room: 'heights',
  seed: 1,
  script: OVER_THE_EDGE,
  tick: OVER_AT + ticks,
  places: [
    { name: 'the Warrior', x: -5.5, y, z },
    { name: 'the gallery floor', x: -5.5, y: 3, z: -4.5 },
    floor('floor below the gallery', -3, -2),
  ],
});

/** The mark `start` of the dungeon of seed 1. A test holds it to what the generator makes. */
const DUNGEON_START = [35.75, -9] as const;
/** From there to the foot of the first stair, which climbs towards −x. */
const TO_THE_STAIR: readonly Leg[] = [['walk', 35, -10]];
/** Half way up it. */
const DUNGEON_STAIR = way(DUNGEON_START, [...TO_THE_STAIR, ['walk', 28, -10]], [22, -10]);
/** Up it, through the door at its head, into the gallery hall. */
const UPSTAIRS: readonly Leg[] = [
  ...TO_THE_STAIR,
  ['walk', 22.9, -10],
  ['open', 22.1, -10],
  ['walk', 20.6, -10],
];
/** On under the gallery of that hall. */
const DUNGEON_UNDER_GALLERY = way(
  DUNGEON_START,
  [...UPSTAIRS, ['walk', 16.4, -11.6], ['walk', 12, -14]],
  [12, -8],
);
/** Or through two passages and a hall into the room of the pit, a little before its rim. */
const TO_THE_PIT: readonly Leg[] = [
  ...UPSTAIRS,
  ['walk', 19.4, -7.9],
  ['walk', 19.4, -6.1],
  ['walk', 19.8, -4.8],
  ['open', 20, -3.9],
  ['walk', 20.4, -2.6],
  ['walk', 23.6, -1.4],
  // A web.
  ['open', 24, 0.1],
  ['walk', 23.6, 3.2],
  ['open', 24, 4.1],
  ['walk', 23.6, 5.4],
  ['walk', 22, 5.6],
];
const DUNGEON_RIM = way(DUNGEON_START, TO_THE_PIT, [22, 10]);
/** From the rim to the head of the pit's stair, down it and into the middle of the pit. */
const DUNGEON_PIT = way(
  DUNGEON_START,
  [
    ...TO_THE_PIT,
    ['walk', 19.9, 5.6],
    ['walk', 17.9, 6.9],
    ['walk', 17.9, 11.1],
    ['walk', 24.9, 10.9],
    ['walk', 24.9, 10.4],
    ['walk', 22, 9],
  ],
  [22, 12],
);
/** Or from the rim through a passage into the nave. */
const TO_THE_NAVE: readonly Leg[] = [
  ...TO_THE_PIT,
  ['walk', 20, 6],
  ['walk', 15, 5.75],
  ['open', 14.1, 6],
  ['walk', 12.6, 5.6],
  ['walk', 11.4, 2.4],
  ['walk', 11, 2.42],
  ['open', 10.1, 2],
  ['walk', 5.1, 2.6],
];
/** Between its rows of piers. */
const DUNGEON_NAVE = way(DUNGEON_START, [...TO_THE_NAVE, ['walk', 0, 2]], [-6, 2]);
/**
 * Or on from the nave into the hall of the brute, past where it stands and up the stair behind it,
 * into the last hall and to the mark `exit`, before the grate over the well.
 */
const DUNGEON_EXIT = way(
  DUNGEON_START,
  [
    ...TO_THE_NAVE,
    ['walk', -5, 2.4],
    ['open', -5.9, 2],
    ['walk', -7.4, 2.4],
    ['walk', -7.5, 3.2],
    ['open', -8, 4.1],
    ['walk', -7.6, 4.6],
    ['walk', -9.4, 6.4],
    ['walk', -12.9, 6.4],
    ['walk', -14.6, 5.8],
    ['walk', -17, 5.8],
    ['open', -17.9, 6],
    ['walk', -29, 5.7],
    ['open', -29.9, 6],
    ['walk', -31.4, 5.65],
    ['walk', -38.5, 3.75],
  ],
  [-38.5, 0],
);
/** The mark `start` of the dungeon of seed 47, which has a chapel at the head of its first stair. */
const BEFORE_THE_CHAPEL = [13.75, 25] as const;
/** Up it into the chapel, before the dais. */
const DUNGEON_CHAPEL = way(
  BEFORE_THE_CHAPEL,
  [
    ['walk', 16.1, 25.1],
    ['walk', 17.6, 23.6],
    ['walk', 17.6, 11],
    ['open', 18, 10.1],
    ['walk', 17.6, 8.6],
    ['walk', 14, 8],
  ],
  [10.75, 4],
);
/** The mark `start` of the dungeon of seed 25, whose first hall is a nave with a pyre. */
const BEFORE_THE_PYRE = [-26.25, 5] as const;
/** Along the corridor and through the door of the nave, to where the piers let him see it burn. */
const DUNGEON_PYRE = way(
  BEFORE_THE_PYRE,
  [
    ['walk', -23.4, 4.6],
    ['walk', -22.4, 3.4],
    ['walk', -22.4, -5],
    ['open', -22, -5.9],
    ['walk', -22.4, -7.4],
    ['walk', -22, -8.4],
  ],
  [-20, -10.7],
);
/** The mark `start` of the dungeon of seed 12, whose entrance has an ossuary beside it. */
const BY_THE_OSSUARY = [-24.25, 17] as const;
/** From there to its door, on the entrance's side towards −x, where the camera sees it. */
const DUNGEON_DOOR = way(BY_THE_OSSUARY, [['walk', -24.4, 16]], [-25.9, 16]);

/** Or through that door into the ossuary, to the reliquary on its mark `treasure`. */
const DUNGEON_TREASURE = way(
  BY_THE_OSSUARY,
  [
    ['walk', -24.4, 16],
    ['open', -25.9, 16],
    ['walk', -27.2, 15.7],
    ['walk', -29.8, 11.5],
    ['walk', -30, 9.4],
  ],
  [-30, 8.5],
);

/** Or past the reliquary to the flask on its mark `find`, and beside it, so that nothing hides it. */
const DUNGEON_FIND = way(
  BY_THE_OSSUARY,
  [
    ['walk', -24.4, 16],
    ['open', -25.9, 16],
    ['walk', -27.2, 15.7],
    ['walk', -29.8, 11.5],
    ['walk', -30, 9.4],
    ['walk', -31.1, 9.1],
  ],
  [-32, 9.5],
);

/** The mark `start` of the dungeon of seed 207, with a goblin that holds a potion behind one door. */
const BEFORE_THE_HOLDER = [-14.25, -25] as const;
/** Through that door and up to the goblin. */
const DUNGEON_DROP = way(
  BEFORE_THE_HOLDER,
  [
    ['walk', -11.4, -25.4],
    ['walk', -10.4, -26.6],
    ['open', -10, -27.9],
    ['walk', -10, -29.4],
    ['walk', -10, -31.7],
  ],
  [-10, -33],
);
/** There he fells it, steps to the side, so that he hides nothing of it, and looks back at it. */
const FELLING: Shot['script'] = [
  { at: DUNGEON_DROP.there + 30, command: use('cleave') },
  { at: DUNGEON_DROP.there + 130, command: use('overhead-smash') },
  { at: DUNGEON_DROP.there + 260, command: walk(-1, -0.2) },
  { at: DUNGEON_DROP.there + 278, command: walk(0, 0) },
  { at: DUNGEON_DROP.there + 278, command: { kind: 'aim', character: WARRIOR, x: -10, z: -33 } },
];

/**
 * In the nave of the dungeon of seed 322, a barrel and a crate stand by the wall towards −x. He is
 * put 1.2 m from the barrel, facing it.
 */
const BY_THE_PILE = { 0: { x: 20.7, z: 14.15, facing: 180 } } as const;
/** He sets the barrel alight by hand, and steps back from it. The crate catches by its heat. */
const PILE_ALIGHT: Shot['script'] = [
  { at: 0, command: { kind: 'aim', character: WARRIOR, x: 19.5, z: 14.15 } },
  { at: 20, command: { kind: 'interact', character: WARRIOR } },
  { at: 100, command: walk(1, 0.3) },
  { at: 125, command: walk(0, 0) },
  { at: 125, command: { kind: 'aim', character: WARRIOR, x: 19.5, z: 14.5 } },
];
const PILE_PLACES: readonly Place[] = [
  at('the barrel', 19.5, 1, 14.15),
  at('the crate', 19.5, 0.7, 14.95),
];

/**
 * In the nave of the dungeon of seed 153 all its webs overhead hang. He is put between the two rows
 * of piers.
 */
const UNDER_THE_WEBS = { 0: { x: 14.5, z: 15.5, facing: 235 } } as const;

/** A dungeon from its seed (docs/milestones/m4.md, slice 14). */
const DUNGEON: Readonly<Record<string, Shot>> = {
  'dungeon-start': {
    dungeon: 1,
    seed: 1,
    script: [],
    tick: 30,
    places: [
      { name: 'the Warrior', x: 35.75, y: 1, z: -9 },
      at('floor by his torch', 36.75, 0, -7.6),
    ],
  },
  // A chapel up a storey is cut, and the edges of the rooms beyond it would hang in the dark.
  'dungeon-edges': {
    dungeon: 57,
    seed: 1,
    script: [],
    tick: 30,
    places: [{ name: 'the Warrior', x: -28.25, y: 4, z: -7 }],
  },
  'dungeon-stair': {
    dungeon: 1,
    seed: 1,
    script: DUNGEON_STAIR.script,
    tick: DUNGEON_STAIR.there + 30,
    places: [{ name: 'the Warrior', x: 28, y: 2.4, z: -10 }, at('the landing above', 22, 3, -10)],
  },
  'dungeon-under-gallery': {
    dungeon: 1,
    seed: 1,
    script: DUNGEON_UNDER_GALLERY.script,
    tick: DUNGEON_UNDER_GALLERY.there + 30,
    places: [{ name: 'the Warrior', x: 12, y: 4, z: -14 }, at('the floor of the hall', 12, 3, -10)],
  },
  'dungeon-rim': {
    dungeon: 1,
    seed: 1,
    script: DUNGEON_RIM.script,
    tick: DUNGEON_RIM.there + 30,
    places: [{ name: 'the Warrior', x: 22, y: 4, z: 5.6 }, at('the floor of the pit', 22, 0, 9)],
  },
  'dungeon-pit': {
    dungeon: 1,
    seed: 1,
    script: DUNGEON_PIT.script,
    tick: DUNGEON_PIT.there + 30,
    places: [{ name: 'the Warrior', x: 22, y: 1, z: 9 }, at('the floor of the pit', 20.5, 0, 9)],
  },
  'dungeon-pile': {
    dungeon: 322,
    seed: 1,
    script: [],
    tick: 30,
    stands: BY_THE_PILE,
    places: [{ name: 'the Warrior', x: 20.7, y: 1, z: 14.15 }, ...PILE_PLACES],
  },
  'dungeon-pile-burning': {
    dungeon: 322,
    seed: 1,
    script: PILE_ALIGHT,
    // By now the crate has caught, and both burn for seconds more.
    tick: 330,
    stands: BY_THE_PILE,
    places: [...PILE_PLACES, at('floor beside the pile', 20.6, 0, 15.2)],
  },
  'dungeon-chapel': {
    dungeon: 47,
    seed: 1,
    script: DUNGEON_CHAPEL.script,
    tick: DUNGEON_CHAPEL.there + 30,
    places: [
      { name: 'the Warrior', x: 14, y: 4, z: 8 },
      at('the floor of the dais', 11, 3.75, 5),
      at('the side of the dais', 11, 3.4, 5.97),
    ],
  },
  'dungeon-webs': {
    dungeon: 153,
    seed: 1,
    script: [],
    tick: 30,
    stands: UNDER_THE_WEBS,
    places: [
      { name: 'the Warrior', x: 14.5, y: 1, z: 15.5 },
      at('the web between the piers', 11.9, 2.25, 15.7),
      at('the web from a pier to the wall', 12, 2.4, 12),
    ],
  },
  'dungeon-pyre': {
    dungeon: 25,
    seed: 1,
    script: DUNGEON_PYRE.script,
    tick: DUNGEON_PYRE.there + 30,
    places: [
      { name: 'the Warrior', x: -22, y: 10, z: -8.4 },
      at('the pyre', -20, 9.5, -10.7),
      at('floor beside the pyre', -21.6, 9, -10.7),
    ],
  },
  'dungeon-nave': {
    dungeon: 1,
    seed: 1,
    script: DUNGEON_NAVE.script,
    tick: DUNGEON_NAVE.there + 30,
    places: [
      { name: 'the Warrior', x: 0, y: 4, z: 2 },
      at('a pier of the far row', -2, 4.5, -0.5),
      at('floor down the middle', -3, 3, 2),
    ],
  },
  'dungeon-exit': {
    dungeon: 1,
    seed: 1,
    script: DUNGEON_EXIT.script,
    tick: DUNGEON_EXIT.there + 30,
    // For the bar of his leaving and the end screen, which a browser test brings about from here.
    hud: true,
    places: [
      { name: 'the Warrior', x: -38.5, y: 7, z: 3.75 },
      at('the floor before the grate', -38.5, 6, 3.3),
    ],
  },
  'dungeon-door': {
    dungeon: 12,
    seed: 1,
    script: DUNGEON_DOOR.script,
    tick: DUNGEON_DOOR.there + 30,
    places: [
      { name: 'the Warrior', x: -24.4, y: 1, z: 16 },
      { name: 'the door', x: -25.9, y: 1.5, z: 16 },
    ],
  },
  'dungeon-treasure': {
    dungeon: 12,
    seed: 1,
    script: DUNGEON_TREASURE.script,
    tick: DUNGEON_TREASURE.there + 30,
    places: [
      { name: 'the Warrior', x: -30, y: 1, z: 9.4 },
      { name: 'the reliquary', x: -30, y: 0.4, z: 8.5 },
    ],
  },
  'dungeon-find': {
    dungeon: 12,
    seed: 1,
    script: DUNGEON_FIND.script,
    tick: DUNGEON_FIND.there + 30,
    places: [
      { name: 'the Warrior', x: -31.1, y: 1, z: 9.1 },
      { name: 'the flask', x: -32, y: 0.15, z: 9.5 },
    ],
  },
  'dungeon-drop': {
    dungeon: 207,
    seed: 1,
    script: [...DUNGEON_DROP.script, ...FELLING],
    tick: DUNGEON_DROP.there + 340,
    places: [
      { name: 'the Warrior', x: -11, y: 4, z: -31.9 },
      { name: 'the drop', x: -10, y: 3.15, z: -32.3 },
    ],
  },
};

/** Where the Warrior starts in the room of the cut, in its hall. */
const CUT_START = [-4.5, -2] as const;
/** From there to under the gallery of the hall. */
const UNDER_THE_GALLERY = way(CUT_START, [['walk', -10.4, -3]], [-12, -3]);

/** What the camera leaves out (slice 19a of docs/milestones/m4-rooms.md, ADR 0012). */
const CUT: Readonly<Record<string, Shot>> = {
  // From the hall: its gallery is whole, and what is across the wall towards the camera is not.
  'cut-hall': {
    room: 'cut',
    seed: 1,
    script: [],
    tick: 30,
    places: [
      { name: 'the Warrior', x: -4.5, y: 1, z: -2 },
      at('the gallery of the hall', -10, 3, -1),
      at('the floor past the wall', 2, 0, -2),
    ],
  },
  // Under the gallery: it is cut, and its walls and its torch with it.
  'cut-under': {
    room: 'cut',
    seed: 1,
    script: UNDER_THE_GALLERY.script,
    tick: UNDER_THE_GALLERY.there + 30,
    places: [{ name: 'the Warrior', x: -10.4, y: 1, z: -3 }, floor('floor beside him', -7, -2)],
  },
};

/**
 * A shot of the room of the doors, where the Warrior starts with the door in his hand, or of the room
 * of the web, which is the same with a web in the door's place.
 */
const atTheDoor = (script: Shot['script'], tick: number, room = 'doors'): Shot => ({
  room,
  seed: 1,
  script,
  tick,
  // His bars. The line of F stays empty while the game is paused, as a shot is.
  hud: true,
  places: [floor('floor beside him', 1.4, -1.8), { name: 'the doorway', x: 0.3, y: 1.5, z: -3.5 }],
});

/**
 * With the guard key held he sets the door alight with the torch in his hand, and then lets the key
 * go. It catches on tick 61.
 */
const DOOR_ALIGHT: Shot['script'] = [
  { at: 0, command: { kind: 'aim', character: WARRIOR, x: 0.1, z: -3 } },
  { at: 0, command: { kind: 'guard', character: WARRIOR, up: true } },
  { at: 1, command: { kind: 'interact', character: WARRIOR } },
  { at: 70, command: { kind: 'guard', character: WARRIOR, up: false } },
];

/** Where the Warrior starts in the room of the web. */
const WEB_START = [1.4, -3] as const;
/** To the reliquary in that room, with the torch in his hand. */
const TO_THE_RELIQUARY = way(WEB_START, [['walk', 2.4, -3]], [3.2, -3.8]);

const interact: Command = { kind: 'interact', character: WARRIOR };

/** In the room of fire he lights his torch at the one on the wall before him, and goes. */
const FIRE_START = [3, -4.3] as const;
const TORCH_LIT_IN = 120;
/**
 * To the two barrels, to the one alone, and back to where all three are in the picture; or straight
 * there, while all are whole.
 */
const TO_THE_SECOND = way(FIRE_START, [['walk', 1, 1]], [1, 2]);
const TO_THE_FIRST = way([1, 1], [['walk', -1, 1]], [-1, 2]);
const TO_THE_LONE = way([-1, 1], [['walk', -2.95, -2.45]], [-4, -2.5]);
const TO_VIEW = way([-2.95, -2.45], [['walk', -1.4, -0.9]], [-1, 2]);
const FROM_THE_START = way(FIRE_START, [['walk', -1.4, -0.9]], [-1, 2]);
/** How long his hand works at a barrel, and some more. */
const SET = 75;
const leg = (from: number, { script }: { readonly script: Shot['script'] }): Shot['script'] =>
  script.map(({ at, command }) => ({ at: from + at, command }));
const SECOND_AT = TORCH_LIT_IN + TO_THE_SECOND.there + 10;
const FIRST_AT = SECOND_AT + SET + TO_THE_FIRST.there + 10;
const LONE_AT = FIRST_AT + SET + TO_THE_LONE.there + 10;

/** All three burn and he stands back from them. */
const LIT_BY = LONE_AT + SET + TO_VIEW.there + 30;
/** And long enough for the last of them to be burnt. */
const BURNT_IN = 720;
/** Back to what is left of the barrel that stood alone. */
const TO_THE_HEAP = way([-1.4, -0.9], [['walk', -3.4, -3.3]], [-4, -2.5]);
/** Where he aims to throw his torch into the pile of crates and barrels. */
const AT_THE_PILE: Command = { kind: 'aim', character: WARRIOR, x: 4, z: 0.7 };
const toss: Command = { kind: 'throw', character: WARRIOR };
const throwAtPile: Shot['script'] = [
  { at: 5, command: interact },
  { at: TORCH_LIT_IN, command: AT_THE_PILE },
  { at: TORCH_LIT_IN, command: toss },
];
/** With one barrel alight, back out of the 2 m that a blow takes, still facing it. */
const OUT_OF_REACH = way([1, 1], [['walk', 1, -0.3]], [1, 2]);
const STRUCK_AT = SECOND_AT + SET + OUT_OF_REACH.there + 30;
const scatterOne: Shot['script'] = [
  { at: 5, command: interact },
  ...leg(TORCH_LIT_IN, TO_THE_SECOND),
  { at: SECOND_AT, command: interact },
  ...leg(SECOND_AT + SET, OUT_OF_REACH),
  { at: STRUCK_AT, command: use('cleave') },
];
const setThree: Shot['script'] = [
  { at: 5, command: interact },
  ...leg(TORCH_LIT_IN, TO_THE_SECOND),
  { at: SECOND_AT, command: interact },
  ...leg(SECOND_AT + SET, TO_THE_FIRST),
  { at: FIRST_AT, command: interact },
  ...leg(FIRST_AT + SET, TO_THE_LONE),
  { at: LONE_AT, command: interact },
  ...leg(LONE_AT + SET, TO_VIEW),
];
const backToTheHeap: Shot['script'] = [...setThree, ...leg(LIT_BY + BURNT_IN, TO_THE_HEAP)];
/** Where the torch on the wall of the room of fire hangs. */
const AT_THE_WALL_TORCH: Command = { kind: 'aim', character: WARRIOR, x: 3, z: -5.5 };
/** The Hunter lets his dark torch fall, and with a free hand lights an arrow at the one on the wall. */
const lightAnArrow: Shot['script'] = [
  { at: 5, command: { kind: 'drop', character: WARRIOR } },
  { at: 70, command: AT_THE_WALL_TORCH },
  { at: 70, command: interact },
];
/** By then it is lit. */
const ARROW_LIT = 120;
/** Out from under the torch, its flame at his hand, and towards the camera. */
const AWAY_LIT = way(FIRE_START, [['walk', 1.4, -1.6]], [1.4, 4]);
/** Across the hall, to where the crate that stands alone is beside him on the screen. */
const TO_THE_CRATE = way(FIRE_START, [['walk', 2.2, 4.4]], [4.6, 4.5]);
const ARROW_LOOSED = ARROW_LIT + TO_THE_CRATE.there + 15;

/** And then his torch into the pile: three fires, for the two share a light. */
const setThreeFires: Shot['script'] = [
  ...setThree,
  { at: LIT_BY, command: AT_THE_PILE },
  { at: LIT_BY, command: toss },
];

/** The two flasks lie between the start and the middle of the room, 1 m apart. */
const TO_THE_FLASK = way(FIRE_START, [['walk', 1.1, -3.6]], [0.6, -3.6]);
/** From there a few steps on, towards the open floor. */
const ON_FROM_THE_FLASK = way([1.1, -3.6], [['walk', 1.2, -2]], [2.6, -0.4]);
/** Where he throws the oil to. */
const OPEN_FLOOR = { x: 2.5, z: -0.5 };
const AT_THE_OPEN_FLOOR: Command = { kind: 'aim', character: WARRIOR, ...OPEN_FLOOR };
/** Takes a flask, walks on and throws it, from `from`: it lands 42 ticks after `at`. */
const takeAndThrow = (from: number): { readonly script: Shot['script']; readonly at: number } => {
  const taken = from + TO_THE_FLASK.there + 10;
  const at = taken + SET + ON_FROM_THE_FLASK.there + 30;
  return {
    script: [
      ...leg(from, TO_THE_FLASK),
      { at: taken, command: interact },
      ...leg(taken + SET, ON_FROM_THE_FLASK),
      { at, command: AT_THE_OPEN_FLOOR },
      { at, command: use('oil-flask') },
    ],
    at,
  };
};
/** With a flask in his hand and his torch lit, before he lets go of the key. */
const OIL_AIMED: Shot['script'] = [
  { at: 5, command: interact },
  ...takeAndThrow(TORCH_LIT_IN).script.filter(({ command }) => command.kind !== 'use'),
];
/** With his torch lit the oil burns as it lands. */
const OIL_LIT = takeAndThrow(TORCH_LIT_IN);
const burnOil: Shot['script'] = [{ at: 5, command: interact }, ...OIL_LIT.script];
/** With it dark it lies. He goes back for the light of the torch on the wall, and comes again. */
const OIL_DARK = takeAndThrow(5);
const BACK_TO_LIGHT = way([1.2, -2], [['walk', 3, -4.3]], [3, -5.5]);
const AGAIN = way([3, -4.3], [['walk', 1.5, -1.7]], [2.6, -0.4]);
const RELIT_AT = OIL_DARK.at + 60 + BACK_TO_LIGHT.there + 10;
const leaveOil: Shot['script'] = [
  ...OIL_DARK.script,
  ...leg(OIL_DARK.at + 60, BACK_TO_LIGHT),
  { at: RELIT_AT, command: interact },
  ...leg(RELIT_AT + TORCH_LIT_IN, AGAIN),
];

/** Where he aims to take the second of the two flasks, and to throw each: both lie before the pile. */
const AT_THE_OTHER_FLASK: Command = { kind: 'aim', character: WARRIOR, x: 0.6, z: -4.6 };
const BEFORE_THE_PILE: readonly [Command, Command] = [
  { kind: 'aim', character: WARRIOR, x: 3.4, z: 0 },
  { kind: 'aim', character: WARRIOR, x: 2, z: 0.4 },
];
const TAKEN_AT = TORCH_LIT_IN + TO_THE_FLASK.there + 10;
const BOTH_AT = TAKEN_AT + 2 * SET + ON_FROM_THE_FLASK.there + 30;
/** With his torch lit he takes both flasks, throws them, and then his torch into the pile. */
const burnBothAndThePile: Shot['script'] = [
  { at: 5, command: interact },
  ...leg(TORCH_LIT_IN, TO_THE_FLASK),
  { at: TAKEN_AT, command: interact },
  { at: TAKEN_AT + SET, command: AT_THE_OTHER_FLASK },
  { at: TAKEN_AT + SET, command: interact },
  ...leg(TAKEN_AT + 2 * SET, ON_FROM_THE_FLASK),
  { at: BOTH_AT, command: BEFORE_THE_PILE[0] },
  { at: BOTH_AT, command: use('oil-flask') },
  { at: BOTH_AT + 60, command: BEFORE_THE_PILE[1] },
  { at: BOTH_AT + 60, command: use('oil-flask') },
  { at: BOTH_AT + 120, command: AT_THE_PILE },
  { at: BOTH_AT + 120, command: toss },
];

function inFire(tick: number, script: Shot['script'] = setThree): Shot {
  return { room: 'fire', seed: 1, script, tick, places: [] };
}

/**
 * A shot in which the barrel alone burns: the goblin beside it is held, or his stab would scatter it.
 */
const besideTheLone = (tick: number, script?: Shot['script']): Shot => ({
  ...inFire(tick, script),
  holds: [1],
});

/** The second goblin beside the pile, with its back to it: what it does every 2 s takes it away. */
const AT_ITS_BACK = { 2: { x: 3.36, z: 1.1, facing: 180 } } as const;

/**
 * To the pile that he has set alight, into the flames for as long as it takes to catch, and out of
 * them.
 */
const INTO_FLAMES = way(
  FIRE_START,
  [
    ['walk', 2.6, -0.4],
    ['walk', 3.4, 1.1],
  ],
  [4.2, 1.2],
);
const PILE_LIT = TORCH_LIT_IN + 60;
const OUT_AT = PILE_LIT + INTO_FLAMES.there + 45;
const OUT_OF_FLAMES = way([3.4, 1.1], [['walk', 1.2, -1.6]], [-1, -2.6]);
const intoFlames: Shot['script'] = [
  ...throwAtPile,
  ...leg(PILE_LIT, INTO_FLAMES),
  ...leg(OUT_AT, OUT_OF_FLAMES),
];

/**
 * The barrel of the pile catches by the heat of the crate that the torch sets alight, 3 s after it.
 * The Rogue puts it out when it has burnt for 2 s, while that crate burns on beside it.
 */
const SNUFF_AT = TORCH_LIT_IN + 42 + 180 + 120;
const snuffThePile: Shot['script'] = [
  ...throwAtPile,
  { at: SNUFF_AT, command: { kind: 'aim', character: WARRIOR, x: 5.2, z: 1.9 } },
  { at: SNUFF_AT, command: use('snuff') },
];

/** To the near end of the row of crates, round the barrel that stands alone, and back to see it. */
const TO_THE_ROW = way(
  FIRE_START,
  [
    ['walk', -2.6, -1.1],
    ['walk', -5.3, -1.3],
  ],
  [-6.2, -1.25],
);
const FROM_THE_ROW = way([-5.3, -1.3], [['walk', -3.6, 0.8]], [-6.2, 1]);
const ROW_AT = TORCH_LIT_IN + TO_THE_ROW.there + 10;
/** The tick on which the first of the row catches. */
const ROW_CAUGHT = ROW_AT + 61;
const lightRow: Shot['script'] = [
  { at: 5, command: interact },
  ...leg(TORCH_LIT_IN, TO_THE_ROW),
  { at: ROW_AT, command: interact },
  ...leg(ROW_AT + SET, FROM_THE_ROW),
];

/** A tick on which the reliquary's web is alight: burning takes 0.3 s, and the blaze 0.6 s. */
const burnIt: Shot['script'] = [
  ...TO_THE_RELIQUARY.script,
  { at: TO_THE_RELIQUARY.there + 5, command: interact },
];

/** To the brazier, and back to the reliquary from there. */
const TO_THE_BRAZIER = way(WEB_START, [['walk', 4.2, -2.4]], [5.2, -2.2]);
const BACK = way([4.2, -2.4], [['walk', 2.4, -3]], [3.2, -3.8]);
const BARED_BY = TO_THE_BRAZIER.there + 40 + BACK.there + 80;
const burnAndCut: Shot['script'] = [
  ...TO_THE_BRAZIER.script,
  { at: TO_THE_BRAZIER.there + 10, command: interact },
  ...BACK.script.map(({ at, command }) => ({ at: TO_THE_BRAZIER.there + 40 + at, command })),
  {
    at: TO_THE_BRAZIER.there + 40 + BACK.there + 10,
    command: { kind: 'drop', character: WARRIOR },
  },
  { at: TO_THE_BRAZIER.there + 40 + BACK.there + 12, command: interact },
];

/** A shot of the room of the web at the things that have one over them. */
const atTheThings = (script: Shot['script'], tick: number): Shot => ({
  room: 'web',
  seed: 1,
  script,
  tick,
  places: [
    floor('floor by the reliquary', 2.6, -2.6),
    { name: 'the reliquary', x: 3.2, y: 0.5, z: -3.8 },
  ],
});

/** One line of the script of a shot of the Hunter: the way he walks, or the skill that he uses. */
type Told = readonly [at: number, 'move', x: number, z: number] | readonly [number, 'use', string];

/**
 * A shot of the Hunter before the dummy of the practice room, with his bars. `x` is where he stands
 * on its tick.
 */
const ofTheHunter = (told: readonly Told[], tick: number, x: number): Shot => ({
  room: 'practice',
  seed: 1,
  playerClass: 'hunter',
  script: told.map((line) => ({
    at: line[0],
    command: line[1] === 'use' ? use(line[2]) : walk(line[2], line[3]),
  })),
  tick,
  hud: true,
  places: [{ name: 'the Hunter', x, y: 1, z: 0 }, floor('floor beside him', 1.8, 1.8)],
});

/** The goblin of `torch-one-goblin` in the open before the Warrior, who looks at him. */
const BEARER: Shot = {
  fight: 'torch-one-goblin',
  seed: 1,
  script: [{ at: 0, command: { kind: 'aim', character: WARRIOR, x: 4.6, z: -0.6 } }],
  tick: 30,
  places: [floor('floor beside him', 4.6, 0.6), { name: 'the Warrior', x: 7, y: 1, z: 0 }],
};

export const SHOTS: Readonly<Record<string, Shot>> = {
  ...DUNGEON,
  // The pieces of a storey beside a wall of 4 m, by which the height of the new walls is judged.
  storey: {
    room: 'storey',
    seed: 1,
    script: [],
    tick: 30,
    places: [
      { name: 'the Warrior', x: 0, y: 1, z: 0 },
      at('head of a wall of a storey', 0, 2.65, -4),
      at('head of the wall of 4 m', 4, 4.05, -4),
      at('head of a low wall', 0, 1, 4),
      at('head of the stair', -3.9, 3, 2.2),
      floor('floor beside the loculus', -2, -3),
    ],
  },
  ...CUT,
  'duel-start': DUEL_START,
  // A goblin with his lit torch and his buckler on his back, side on, and just after he has seen the
  // Warrior and let the torch fall. In the first he has no brain at work, or he would let it go at
  // once; in the second he looks far enough towards the Warrior to see him.
  'bearer-torch': { ...BEARER, holds: [1], stands: { 1: { x: 4.6, z: -0.6, facing: 140 } } },
  'bearer-let-fall': {
    ...BEARER,
    script: [{ at: 0, command: { kind: 'aim', character: WARRIOR, x: 4.9, z: 1.56 } }],
    tick: 58,
    stands: { 1: { x: 4.9, z: 1.56, facing: 5 } },
    places: [floor('floor by the torch', 5.4, 1.6), { name: 'the Warrior', x: 7, y: 1, z: 0 }],
  },
  'duel-dark-end': {
    room: 'duel',
    seed: 1,
    script: [{ at: 0, command: walk(0, -1) }],
    tick: 82,
    places: [floor('floor beside him', 5.2, -4.5), { name: 'the Warrior', x: 7, y: 1, z: -4.5 }],
  },
  'duel-effects-off': { ...DUEL_START, off: SWITCHES },
  'practice-lit': {
    room: 'practice',
    seed: 1,
    script: [],
    tick: 30,
    places: [
      { name: 'the goblin', x: -1, y: 0.8, z: 0 },
      floor('floor beside the goblin', -1, 1.2),
      floor('floor by the torch', 0, -2.5),
    ],
  },
  // The Cleave is given at once and held 6 ticks before it can no longer be taken back.
  'practice-marking': {
    room: 'practice',
    seed: 1,
    script: [{ at: 0, command: use('cleave') }],
    tick: 10,
    places: [floor('floor in the marking', -0.2, 0.7), floor('floor beside it', 2.6, 1.4)],
  },
  'practice-smash': {
    room: 'practice',
    seed: 1,
    script: [{ at: 0, command: use('overhead-smash') }],
    tick: 30,
    places: [floor('floor by the dummy', -1, 1.4)],
  },
  ...CATACOMB,
  // The stair to the gallery, with him on it.
  'heights-stair': {
    room: 'heights',
    seed: 1,
    script: UP_THE_STAIR.script,
    tick: UP_THE_STAIR.there + 30,
    places: [
      { name: 'the Warrior', x: -2.35, y: 3.375, z: -7 },
      { name: 'the gallery floor', x: -5.5, y: 3, z: -4.5 },
      floor('floor below the gallery', -3, -3.5),
      floor('floor by the foot of the stair', 3.6, -4.5),
    ],
  },
  // In the air, 25 ticks into a dodge off the gallery, and on the floor below it.
  'heights-fall': offTheGallery(25, 3, -2.58),
  'heights-landed': offTheGallery(50, 0.9, -2.58),
  // The Rogue, lit, as his sand leaves his hand.
  'rogue-sand': {
    room: 'practice',
    seed: 1,
    playerClass: 'rogue',
    script: [{ at: 0, command: use('throw-sand') }],
    tick: 14,
    hud: true,
    places: [{ name: 'the Rogue', x: 1, y: 1, z: 0 }, floor('floor in the marking', -0.3, 0)],
  },
  // The Hunter, a step back from the dummy: at full draw, as he reloads his crossbow, and as he
  // kicks it.
  'hunter-draw': ofTheHunter(
    [
      [0, 'move', 1, 0],
      [20, 'move', 0, 0],
      [21, 'use', 'aimed-shot'],
    ],
    70,
    2.1,
  ),
  'hunter-reload': ofTheHunter([[0, 'use', 'crippling-bolt']], 90, 1),
  'hunter-kick': ofTheHunter(
    [
      [0, 'move', -1, 0],
      [12, 'move', 0, 0],
      [14, 'use', 'kick'],
    ],
    27,
    0.3,
  ),
  // The room of the doors, with the door shut in the player's hand, and then open and at rest.
  'doors-shut': atTheDoor([], 30),
  'doors-open': atTheDoor([{ at: 0, command: { kind: 'interact', character: WARRIOR } }], 60),
  // A door that has just caught, one that burns, and one that has burnt through: its stumps at the
  // jambs, and the way open. No room warms a door, so none shows one that only smoulders.
  'doors-catching': atTheDoor(DOOR_ALIGHT, 75),
  'doors-burning': atTheDoor(DOOR_ALIGHT, 180),
  'doors-burnt': atTheDoor(DOOR_ALIGHT, 990),
  // The room of the web, with the web whole in his hand, and then cut and in tatters. He lets his
  // torch fall to cut it, or he would burn it, and aims at it, or he would take the torch up again.
  'web-whole': atTheDoor([], 30, 'web'),
  'web-cut': atTheDoor(
    [
      { at: 0, command: { kind: 'aim', character: WARRIOR, x: 0.1, z: -3 } },
      { at: 0, command: { kind: 'drop', character: WARRIOR } },
      { at: 0, command: { kind: 'interact', character: WARRIOR } },
    ],
    60,
    'web',
  ),
  // And those over things, which he sees by his torch: before the reliquary, between the wall torch
  // and the brazier.
  'web-over-things': atTheThings(TO_THE_RELIQUARY.script, TO_THE_RELIQUARY.there + 30),
  // He sets the reliquary's alight, and it blazes.
  'web-burning': atTheThings(burnIt, TO_THE_RELIQUARY.there + 30),
  // The brazier's burnt, and then, without the torch, the reliquary's cut: what each leaves.
  'web-bared': atTheThings(burnAndCut, BARED_BY),
  // The room of the barrels: with his torch lit and all of them whole, three alight, and burnt.
  'fire-whole': {
    ...inFire(TORCH_LIT_IN + FROM_THE_START.there + 30),
    script: [{ at: 5, command: interact }, ...leg(TORCH_LIT_IN, FROM_THE_START)],
  },
  'fire-burning': besideTheLone(LIT_BY),
  // The Hunter with his arrow lit: its flame at his hand, and the seconds of it over his bars.
  'fire-arrow-lit': {
    ...inFire(ARROW_LIT + AWAY_LIT.there + 30, [...lightAnArrow, ...leg(ARROW_LIT, AWAY_LIT)]),
    playerClass: 'hunter',
    hud: true,
  },
  // A second after it has struck: it burns in the side of the crate, which has caught.
  'fire-arrow-struck': {
    ...inFire(ARROW_LOOSED + 100, [
      ...lightAnArrow,
      ...leg(ARROW_LIT, TO_THE_CRATE),
      { at: ARROW_LOOSED, command: use('quick-shot') },
    ]),
    playerClass: 'hunter',
  },
  'fire-charred': besideTheLone(LIT_BY + BURNT_IN),
  // Beside the heap that is left of the barrel that stood alone, his torch in his hand.
  'fire-remains': besideTheLone(LIT_BY + BURNT_IN + TO_THE_HEAP.there + 30, backToTheHeap),
  // The row, three of it burnt or burning and the next one smouldering.
  'fire-row': inFire(ROW_CAUGHT + 450, lightRow),
  // His torch in the pile, and the fire gone on from what it lit.
  'fire-pile': inFire(TORCH_LIT_IN + 42 + 240, throwAtPile),
  // Three fires at once: the one alone, the two 2 m apart and the pile.
  'fire-three': besideTheLone(LIT_BY + 42 + 190, setThreeFires),
  // The Rogue has put out the barrel of the pile: it stands half charred beside a crate in flames.
  'fire-snuffed': { ...inFire(SNUFF_AT + 60, snuffThePile), playerClass: 'rogue' },
  // A goblin that caught at the pile and lunges away from it, and the Warrior who has walked in.
  'burning-goblin': { ...inFire(320, throwAtPile), stands: AT_ITS_BACK },
  'burning-warrior': { ...inFire(OUT_AT + OUT_OF_FLAMES.there + 30, intoFlames), hud: true },
  // A Cleave into a burning barrel: its flames are gone, it is black and its embers fly.
  'fire-scattered': inFire(STRUCK_AT + 42, scatterOne),
  // A flask of oil: dark on the floor in the light of his torch, in flames, and the scorch mark.
  'oil-dark': inFire(RELIT_AT + TORCH_LIT_IN + AGAIN.there + 30, leaveOil),
  'oil-flying': inFire(OIL_LIT.at + 20, burnOil),
  // The circle on the floor where the flask would come down, while its key is held.
  'oil-aim': {
    ...inFire(OIL_LIT.at + 20, OIL_AIMED),
    placing: { skill: 'oil-flask', ...OPEN_FLOOR },
  },
  'oil-burning': inFire(OIL_LIT.at + 42 + 100, burnOil),
  'oil-burnt': inFire(OIL_LIT.at + 42 + 480, burnOil),
  // Two pools and the pile alight at once.
  'oil-pile': inFire(BOTH_AT + 240, burnBothAndThePile),
  bay: {
    room: 'bay',
    seed: 1,
    script: [],
    tick: 120,
    places: [
      { name: 'wall by the torch of our pieces', x: -3.1, y: 1, z: -1.45 },
      floor('floor by our torch', -3.1, 0.2),
      floor('floor by the other torch', 6.4, 0.4),
      floor('dark floor in front', 2, 7),
    ],
  },
  // One picture of all six kinds: the flames at the back, the shaft, the fungus and the rune ahead.
  'light-kinds': {
    room: 'light-kinds',
    seed: 1,
    script: [],
    tick: 120,
    places: [
      floor('torch', -4.2, -3.4),
      floor('brazier', 0.6, -3.4),
      floor('pyre', 5.4, -3.4),
      // At the far edge of the pool: the wall in front hides its middle.
      floor('shaft', -5.2, 2.4),
      floor('fungus', 0, 2.9),
      floor('rune', 4.8, 2.9),
    ],
  },
};

/**
 * The same fight, in which nobody notices a flame. The scenes of the shots need a goblin that has not
 * seen the Warrior's torch from afar.
 */
const heedless = (setup: Setup): Setup => ({
  ...setup,
  characters: setup.characters.map((spawn) => ({
    ...spawn,
    character: { ...spawn.character, sight: { ...spawn.character.sight, flame: 0 } },
  })),
});

/** The same fight, in which some stand elsewhere, on the floor that they stood on. */
const placed = (setup: Setup, stands: NonNullable<Shot['stands']>): Setup => ({
  ...setup,
  characters: setup.characters.map((spawn, id) => {
    const there = stands[id];
    if (!there) return spawn;
    const { x, z, facing } = there;
    return { ...spawn, position: { x, y: spawn.position.y, z }, facing };
  }),
});

/** What the markings of a shot are told is held, and where: nothing, for all but a few. */
export function placingOf({ placing }: Shot): Placing {
  return {
    skill: () => placing?.skill ?? null,
    at: (_from, out) => {
      if (!placing) return false;
      out.x = placing.x;
      out.z = placing.z;
      return true;
    },
  };
}

/**
 * How the run of a shot is set up, so that nothing disturbs the script: nobody notices a flame. In a
 * dungeon those who stand in it have no brain at work either, for the Warrior is walked past their
 * posts, and a shot there is of a place.
 */
export const setupOfShot =
  ({ dungeon, stands = {}, holds = [] }: Shot) =>
  (setup: Setup): Setup => {
    const quiet = placed(heedless(setup), stands);
    return {
      ...quiet,
      characters: quiet.characters.map((spawn, id) =>
        dungeon !== undefined || holds.includes(id) ? { ...spawn, control: 'player' } : spawn,
      ),
    };
  };

/**
 * What runs one tick of a shot: it gives the duel what the script says for this tick, then steps.
 * Run it until `shot.tick` (`stepTo` in `loop.ts`). After a restart it begins again.
 */
export function scripted(duel: Pick<Duel, 'sim' | 'play' | 'tick'>, { script }: Shot): () => void {
  let next = 0;
  return () => {
    if (duel.sim.tick === 0) next = 0;
    for (let line = script[next]; line && line.at <= duel.sim.tick; line = script[++next]) {
      duel.play([line.command]);
    }
    duel.tick();
  };
}
