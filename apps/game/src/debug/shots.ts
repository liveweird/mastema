// The named shots (`shot=<name>`): a room, a seed, what the player is told to do and the tick whose
// picture is held. They are data, which the game, the tests and `make gallery` read. So this file
// imports no content, for the browser tests import it.
import type { Command, Point } from '@mastema/sim';

import type { Duel } from '../duel';
import { type Switch, SWITCHES } from './picture';

/** A point of the world at which the gallery reads the brightness and the hue of the picture. */
export interface Place extends Point {
  readonly name: string;
}

export interface Shot {
  /** As named in content/rooms/. */
  readonly room: string;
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
const use = (skill: string): Command => ({ kind: 'use', character: WARRIOR, skill });

const floor = (name: string, x: number, z: number): Place => ({ name, x, y: 0, z });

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

export const SHOTS: Readonly<Record<string, Shot>> = {
  'duel-start': DUEL_START,
  'duel-dark-end': {
    room: 'duel',
    seed: 1,
    script: [{ at: 0, command: walk(0, -1) }],
    tick: 90,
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
    tick: 12,
    places: [floor('floor in the marking', -0.2, 0.7), floor('floor beside it', 2.6, 1.4)],
  },
  'practice-smash': {
    room: 'practice',
    seed: 1,
    script: [{ at: 0, command: use('overhead-smash') }],
    tick: 30,
    places: [floor('floor by the dummy', -1, 1.4)],
  },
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
