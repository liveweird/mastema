// The named shots (`shot=<name>`): a room, a seed, what the player is told to do and the tick whose
// picture is held. They are data, which the game, the tests and `make gallery` read. So this file
// imports no content, for the browser tests import it.
import type { Command, Point, Setup } from '@mastema/sim';

import type { Duel } from '../duel';
import { type Switch, SWITCHES } from './picture';

/** A point of the world at which the gallery reads the brightness and the hue of the picture. */
export interface Place extends Point {
  readonly name: string;
}

/** Where a shot is taken: in a room of content/rooms/, or in the dungeon of a seed. */
export type ShotPlace =
  | { readonly room: string; readonly dungeon?: never }
  | { readonly dungeon: number; readonly room?: never };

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
  /** Show the bars and the skills, which a shot otherwise hides. */
  readonly hud?: boolean;
  /** The effects of the picture to leave out. */
  readonly off?: readonly Switch[];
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

/** One straight line of a way: how he goes, and where to. */
type Leg = readonly [pace: keyof typeof METRES_PER_TICK, x: number, z: number];

/**
 * What the Warrior is told to go from `from` along the legs, stand at the end of the last, and look
 * at `aim`. It gives the tick on which he stands there, too.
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
const DUNGEON_START = [16, 42] as const;
/** From there to the foot of the first stair, which climbs towards −z. */
const TO_THE_STAIR: readonly Leg[] = [
  ['walk', 16.2, 41],
  ['walk', 18, 39],
];
/** Half way up it. */
const DUNGEON_STAIR = way(DUNGEON_START, [...TO_THE_STAIR, ['walk', 18, 32]], [18, 26]);
/** Up into the chapel at its head, before the dais. */
const TO_THE_CHAPEL: readonly Leg[] = [...TO_THE_STAIR, ['walk', 18, 24.5], ['walk', 16.8, 21]];
const DUNGEON_CHAPEL = way(DUNGEON_START, TO_THE_CHAPEL, [11, 20]);
/** On through a passage into the nave, between its rows of piers. */
const DUNGEON_NAVE = way(
  DUNGEON_START,
  [...TO_THE_CHAPEL, ['walk', 18, 16], ['walk', 18, 8], ['walk', 14, 8.55], ['walk', 9.5, 8.55]],
  [2, 8],
);
/** The mark `start` of the dungeon of seed 26, whose entrance has an ossuary beside it. */
const BY_THE_OSSUARY = [-20, 28] as const;
/** From there to its door, on the entrance's side towards −x, where the camera sees it. */
const DUNGEON_DOOR = way(
  BY_THE_OSSUARY,
  [
    ['walk', -21.5, 26.8],
    ['walk', -22.4, 26],
  ],
  [-23.9, 26],
);

/** A dungeon from its seed (docs/milestones/m4.md, slice 14). */
const DUNGEON: Readonly<Record<string, Shot>> = {
  'dungeon-start': {
    dungeon: 1,
    seed: 1,
    script: [],
    tick: 30,
    places: [{ name: 'the Warrior', x: 16, y: 1, z: 42 }, at('floor by his torch', 15, 0, 43.4)],
  },
  'dungeon-stair': {
    dungeon: 1,
    seed: 1,
    script: DUNGEON_STAIR.script,
    tick: DUNGEON_STAIR.there + 30,
    places: [{ name: 'the Warrior', x: 18, y: 2.6, z: 32 }, at('the landing above', 18, 3, 27)],
  },
  'dungeon-chapel': {
    dungeon: 1,
    seed: 1,
    script: DUNGEON_CHAPEL.script,
    tick: DUNGEON_CHAPEL.there + 30,
    places: [
      { name: 'the Warrior', x: 16.8, y: 4, z: 21 },
      at('the floor of the dais', 11, 3.75, 19),
      at('the tomb on it', 9.55, 4.6, 20),
    ],
  },
  'dungeon-nave': {
    dungeon: 1,
    seed: 1,
    script: DUNGEON_NAVE.script,
    tick: DUNGEON_NAVE.there + 30,
    places: [
      { name: 'the Warrior', x: 9.5, y: 4, z: 8.55 },
      at('a pier of the far row', 4, 4.5, 5.5),
      at('floor down the middle', 5, 3, 8),
    ],
  },
  'dungeon-door': {
    dungeon: 26,
    seed: 1,
    script: DUNGEON_DOOR.script,
    tick: DUNGEON_DOOR.there + 30,
    places: [
      { name: 'the Warrior', x: -22.4, y: 1, z: 26 },
      { name: 'the door', x: -23.9, y: 1.5, z: 26 },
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

/** A shot of the room of the doors, where the Warrior starts with the door in his hand. */
const atTheDoor = (script: Shot['script'], tick: number): Shot => ({
  room: 'doors',
  seed: 1,
  script,
  tick,
  // His bars. The line of F stays empty while the game is paused, as a shot is.
  hud: true,
  places: [floor('floor beside him', 1.4, -1.8), { name: 'the doorway', x: 0.3, y: 1.5, z: -3.5 }],
});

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
  // The room of the doors, with the door shut in the player's hand, and then open and at rest.
  'doors-shut': atTheDoor([], 30),
  'doors-open': atTheDoor([{ at: 0, command: { kind: 'interact', character: WARRIOR } }], 60),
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
export const heedless = (setup: Setup): Setup => ({
  ...setup,
  characters: setup.characters.map((spawn) => ({
    ...spawn,
    character: { ...spawn.character, sight: { ...spawn.character.sight, flame: 0 } },
  })),
});

/**
 * What runs one tick of a shot: it gives the duel what the script says for this tick, then steps.
 * Run it until `shot.tick` (`stepTo` in `loop.ts`).
 */
export function scripted(duel: Pick<Duel, 'sim' | 'play' | 'tick'>, { script }: Shot): () => void {
  let next = 0;
  return () => {
    for (let line = script[next]; line && line.at <= duel.sim.tick; line = script[++next]) {
      duel.play([line.command]);
    }
    duel.tick();
  };
}
