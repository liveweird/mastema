// The stone that is drawn and is not solid: a reliquary, the stair behind the way out and the heap
// that a thing leaves which has burnt out. Nothing in the simulation knows of it, so what comes to
// rest there, as a torch, an arrow or a flask may, would be hidden inside. The picture has it on top instead; where it is stays the simulation's. No engine
// here, so that tests run it in Node.
import type { Room, RoomPiece } from '@mastema/contracts';
import {
  burnableOf,
  type BurnableState,
  type Point,
  type SimLight,
  treasureOf,
} from '@mastema/sim';

import { BURNABLES, COMBAT_RULES, entry } from '../content';
import type { Duel } from '../duel';
import { thrownOf } from '../flight';
import { treasureStandings } from './treasures';

/** How high the stone of a piece stands over a place of it, from its floor; 0 where it has none. */
type Shape = (x: number, z: number) => number;

/**
 * The pieces with such stone, each in its own axes and in metres, as their models have it
 * (`tools/assets/pieces/`). `tests/pieces-fit.test.ts` holds them to the models.
 */
export const DRAWN_STONE: Readonly<Record<string, Shape>> = {
  // Its step, and so near the ridge of the roof: the rim round the casket is narrower than a torch.
  reliquary: (x, z) => (Math.abs(x) <= 0.38 && Math.abs(z) <= 0.26 ? 0.68 : 0),
  // Nine steps of 0.2 m that go up towards -z, each 0.25 m higher, from 0.14 m behind the grate.
  'well-grate': (x, z) => {
    const step = Math.ceil((-0.14 - z) / 0.2);
    return Math.abs(x) <= 0.72 && step >= 1 && step <= 9 ? step * 0.25 : 0;
  },
  // The boards that lie across one another in its middle.
  'charred-heap': (x, z) => (x * x + z * z <= 0.24 * 0.24 ? 0.08 : 0),
};

/** A quarter turn, by the cosine and the sine of it. */
const TURNS = { 0: [1, 0], 90: [0, 1], 180: [-1, 0], 270: [0, -1] } as const;

/** Heights that differ by less than this are one: a thing on a floor is not below it. */
const SLACK = 0.001;

/**
 * How much higher than it is a thing at `at` is drawn, which reaches `under` metres below that point.
 */
export type Rise = (at: Point, under: number) => number;

/** How far under its light the underside of a torch lies, in metres: the rules have it so high. */
export const TORCH_LIES = entry(COMBAT_RULES, 'rules').torch.lies;

/** How much higher the flame of a light is drawn: only a torch that lies can be in such stone. */
export const flameRise = (rise: Rise, light: SimLight): number =>
  light.carriedBy === null && thrownOf(light) === null ? rise(light.position, TORCH_LIES) : 0;

function riseOver({ piece, position, turn }: RoomPiece, at: Point, under: number): number {
  // Below the floor of the piece is another storey.
  if (at.y < position.y - SLACK) return 0;
  const [cos, sin] = TURNS[turn];
  const x = at.x - position.x;
  const z = at.z - position.z;
  const height = DRAWN_STONE[piece]?.(x * cos + z * sin, z * cos - x * sin) ?? 0;
  if (height === 0) return 0;
  const rise = position.y + height - (at.y - under);
  return rise > SLACK ? rise : 0;
}

/** Each thing that leaves such stone, with its place among the things that burn. */
function heapsOf({
  burnables,
}: Pick<Room, 'burnables'>): readonly (RoomPiece & { thing: number })[] {
  return burnables.flatMap(({ kind, position, turn }, thing) => {
    const piece = entry(BURNABLES, kind).remains;
    return piece !== null && piece in DRAWN_STONE ? [{ piece, position, turn, thing }] : [];
  });
}

/** The stone of a room that is only drawn. What it returns allocates nothing. */
export function createRise(
  { pieces, treasures, burnables }: Pick<Room, 'pieces' | 'treasures' | 'burnables'>,
  duel: Pick<Duel, 'sim'>,
): Rise {
  const standing = pieces.filter(({ piece }) => piece in DRAWN_STONE);
  const reliquaries = treasureStandings(treasures);
  const heaps = heapsOf({ burnables });
  const state: BurnableState = {
    kind: '',
    flame: { x: 0, y: 0, z: 0 },
    stage: 'whole',
    since: 0,
    fuel: 0,
    burned: 0,
    light: -1,
    scattered: false,
    warmth: 0,
    from: null,
  };
  return (at, under) => {
    let rise = 0;
    for (let i = 0; i < standing.length; i++) {
      const one = standing[i];
      if (one) rise = Math.max(rise, riseOver(one, at, under));
    }
    for (let i = 0; i < reliquaries.length; i++) {
      const one = reliquaries[i];
      // One that is taken is gone, and what lay in it lies on the floor.
      if (one && treasureOf(duel.sim, i) === -1) rise = Math.max(rise, riseOver(one, at, under));
    }
    for (let i = 0; i < heaps.length; i++) {
      const one = heaps[i];
      // One that has not burnt out is a thing and no heap.
      if (one && burnableOf(duel.sim, one.thing, state)?.stage === 'burnt') {
        rise = Math.max(rise, riseOver(one, at, under));
      }
    }
    return rise;
  };
}
