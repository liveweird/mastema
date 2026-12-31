// The webs over treasures and lights as they are drawn. One over a thing on a floor is a tent that
// lies on its top, one over a torch on a wall lies flat before it. Cut, the tent falls about the
// thing, and the web on a wall is left hanging from its head. Burnt, either blazes and leaves next to
// nothing. They are drawn and no more: no box of the simulation, and no shadow
// (docs/design/look.md, "Webs").
import type { Feel, Room, RoomBox, RoomPiece, RoomWeb } from '@mastema/contracts';
import { FLOOR_WIDTH, groundAt, secondsToTicks, webOf, type WebState } from '@mastema/sim';

import type { ShownWeb } from '../debug/reports';
import type { Duel } from '../duel';
import type { Fadeable } from '../render/wall-fade';
import { type Fire, NEVER } from './blaze';
import type { Leaf } from './doors';
import type { Tongue } from './light-looks';
import { wallBehind } from './wall';

/** The tents over a chest and over a brazier, and the web on a wall. */
const CHEST = 'web-chest';
const BRAZIER = 'web-brazier';
const WALL = 'web-wall';
/** What the models are built for, in metres (tools/assets/pieces/webs.mjs). */
const MODEL = {
  /** How high the rim of the brazier's bowl stands. */
  brazier: 1.12,
  /** How high the web on a wall is. */
  wall: 1.2,
} as const;

/** How one web over a thing is hung. */
interface Hung {
  readonly piece: string;
  /** The middle of its foot. */
  readonly foot: { readonly x: number; readonly y: number; readonly z: number };
  /** How far it reaches across, for its blaze and the cut. */
  readonly width: number;
  readonly height: number;
  /** For one that lies flat on a wall, the way out of the wall; else it is a tent on the floor. */
  readonly wall: { readonly x: number; readonly z: number } | null;
}

/** How far before the torch a web on a wall lies, in metres. */
const BEFORE = 0.14;

/** Where the web over a thing of the room hangs, by the boxes of the room. */
export function hungOf(room: Room, boxes: readonly RoomBox[], { over, thing }: RoomWeb): Hung {
  if (over === 'treasure') {
    const treasure = room.treasures[thing];
    if (!treasure) throw new Error('A web hangs over a treasure that there is not');
    return { piece: CHEST, foot: treasure.position, width: 1.3, height: 0.9, wall: null };
  }
  const light = room.lights[thing];
  if (!light) throw new Error('A web hangs over a light that there is not');
  const { x, y, z } = light.position;
  if (light.mount === 'wall') {
    const behind = wallBehind(boxes, light.position);
    if (!behind) throw new Error('What hangs on a wall needs a wall');
    // Flat on the wall, before the torch: the walls run along x or along z.
    const alongX = Math.abs(z - behind.z) >= Math.abs(x - behind.x);
    const away = alongX ? z - behind.z : x - behind.x;
    const out = Math.abs(away) + BEFORE;
    const wall = alongX ? { x: 0, z: Math.sign(away) } : { x: Math.sign(away), z: 0 };
    const foot = {
      x: alongX ? x : behind.x + wall.x * out,
      y: y - 0.75,
      z: alongX ? behind.z + wall.z * out : z,
    };
    return { piece: WALL, foot, width: 1, height: MODEL.wall, wall };
  }
  const floor = groundAt(boxes, light.position, FLOOR_WIDTH) ?? groundAt(boxes, light.position);
  if (floor === undefined) throw new Error('What stands at a light needs a floor under it');
  // A brazier's flame stands over the rim of its bowl.
  return {
    piece: BRAZIER,
    foot: { x, y: floor, z },
    width: 1.5,
    height: MODEL.brazier,
    wall: null,
  };
}

/** The pieces to be drawn, one for each web over a thing, in the order of the webs. */
export const thingWebStandings = (room: Room, boxes: readonly RoomBox[]): RoomPiece[] =>
  room.webs.map((web) => {
    const { piece, foot } = hungOf(room, boxes, web);
    return { piece, position: foot, turn: 0 };
  });

/**
 * What is left of a web: of its width and of its height. A cut leaves the silk of a tent lying about
 * the thing, and some of a web on a wall hanging from its head; fire leaves next to nothing.
 */
export const LEFT = {
  tent: { cut: { width: 1.08, height: 0.12 }, burned: { width: 0.5, height: 0.03 } },
  wall: { cut: { width: 0.85, height: 0.34 }, burned: { width: 0.45, height: 0.09 } },
} as const;

const mix = (to: number, gone: number): number => 1 + (to - 1) * gone;

/** Puts the piece of a web where it belongs once it is `gone` so far to what is left of it. */
function shrink({ foot, wall }: Hung, { place }: Leaf, gone: number, burned: boolean): void {
  const left = LEFT[wall ? 'wall' : 'tent'][burned ? 'burned' : 'cut'];
  const wide = mix(left.width, gone);
  const high = mix(left.height, gone);
  if (!wall) {
    place.setLocalScale(wide, high, wide);
    place.setLocalPosition(foot.x, foot.y, foot.z);
    return;
  }
  place.setLocalScale(wide, high, 1);
  // The model looks along +z. The engine turns the other way round.
  place.setLocalEulerAngles(0, (Math.atan2(wall.x, wall.z) * 180) / Math.PI, 0);
  // It hangs from its head.
  place.setLocalPosition(foot.x, foot.y + MODEL.wall * (1 - high), foot.z);
}

/** The tongues of the blaze of a web over a thing, from the middle of its foot. */
function tonguesOf({ width, height, wall }: Hung): Tongue[] {
  const tongue = (x: number, up: number, z: number, size: number): Tongue => ({
    at: { x: x * width, y: up * height, z: z * width },
    width: size * width * 0.45,
    height: size * height,
    glow: 6,
  });
  if (wall) {
    // Across the wall, and a little out of it, or the stones hide half of each card.
    return [
      [0, 0.62, 0.8],
      [-0.3, 0.45, 0.6],
      [0.3, 0.5, 0.65],
      [-0.12, 0.85, 0.5],
      [0.16, 0.28, 0.45],
    ].map(([across = 0, up = 0, size = 0]) =>
      wall.z === 0
        ? tongue(0.08 * wall.x, up, across, size)
        : tongue(across, up, 0.08 * wall.z, size),
    );
  }
  return [
    tongue(0.02, 1, 0.02, 0.85),
    tongue(0.36, 0.55, 0.24, 0.75),
    tongue(-0.36, 0.6, 0.24, 0.7),
    tongue(0.24, 0.6, -0.3, 0.65),
    tongue(0, 0.3, 0.45, 0.55),
    tongue(0.45, 0.3, 0, 0.55),
  ];
}

export interface ThingWebView {
  /** Brings the webs up to the simulated ones, `part` of the way through the last tick. */
  readonly follow: (part: number) => void;
  /** Each web, as a thing of the room that the cut takes. */
  readonly walls: readonly Fadeable[];
  /** What fire can take of them (blaze.ts). */
  readonly fires: readonly Fire[];
  /** Each web as it was last drawn, in the order of the webs. */
  readonly shown: () => readonly ShownWeb[];
}

interface Web {
  readonly hung: Hung;
  readonly drawn: Leaf;
  readonly fire: Fire;
  /** How far it has gone, from 0 (whole) to 1 (to what is left), and whether by fire, as drawn. */
  torn: number;
  burned: boolean;
  whole: boolean;
}

/**
 * Draws the webs over things of a room with these pieces, in the order of `thingWebStandings`.
 * `numbers` are read where they are used: the debug panel changes them while the game runs. `read`
 * says how each is.
 */
export function createThingWebView(
  duel: Pick<Duel, 'sim'>,
  room: Room,
  boxes: readonly RoomBox[],
  pieces: readonly Leaf[],
  numbers: Feel['web'],
  read: typeof webOf = webOf,
): ThingWebView {
  const walls: Fadeable[] = [];
  const webs = room.webs.map((placed, i): Web => {
    const hung = hungOf(room, boxes, placed);
    const drawn = pieces[i];
    if (!drawn) throw new Error('A web over a thing is not drawn');
    const fire: Fire = { since: NEVER, drawn: 1, at: hung.foot, tongues: tonguesOf(hung) };
    const { x, y, z } = hung.foot;
    const size = { x: hung.width, y: hung.height, z: hung.width };
    walls.push({
      boxes: [{ centre: { x, y: y + hung.height / 2, z }, size }],
      mayHide: false,
      setOpacity: (share) => {
        fire.drawn = share;
        drawn.setOpacity(share);
      },
    });
    // Nothing is as it is drawn yet.
    return { hung, drawn, fire, torn: Number.NaN, burned: false, whole: true };
  });

  /** Room for the simulation to write into. */
  const state: WebState = { whole: true, burned: false, since: 0 };
  return {
    follow: (part) => {
      const { sim } = duel;
      for (let i = 0; i < webs.length; i++) {
        const web = webs[i];
        if (!web || !read(sim, i, state)) continue;
        const ticks = Math.max(1, secondsToTicks(state.burned ? numbers.burns : numbers.falls));
        // One that went long ago, as in a run that is taken up, is at its end at once.
        const since = (sim.tick - 1 + part - state.since) / ticks;
        const torn = state.whole ? 0 : Math.min(1, Math.max(0, since));
        web.fire.since = state.burned && !state.whole ? state.since : NEVER;
        web.whole = state.whole;
        if (torn === web.torn && state.burned === web.burned) continue;
        web.torn = torn;
        web.burned = state.burned;
        // It gives way at once and settles slowly.
        const gone = 1 - (1 - torn) * (1 - torn);
        shrink(web.hung, web.drawn, gone, state.burned);
      }
    },
    walls,
    fires: webs.map(({ fire }) => fire),
    shown: () => webs.map(({ whole, torn }) => ({ whole, torn: torn || 0 })),
  };
}
