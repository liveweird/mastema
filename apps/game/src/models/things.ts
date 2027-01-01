// What the room of the model browser holds to show a thing: the thing in the list that the game
// draws it from (scene/room.ts), the stone that it needs about it, and how large all of that is. No
// engine, so that tests run it in Node.
import type { Room, RoomBox, RoomDoorway, RoomLight, RoomPiece } from '@mastema/contracts';
import type { Point } from '@mastema/sim';

import { BURNABLES, entry, LIGHT_SOURCES, PIECES, ROOMS } from '../content';
import { boxesOfPiece } from '../world/pieces';
import type { Thing } from './catalogue';
import { type Bounds, boundsOf, pieceBounds } from './sizes';

/** The place in the list of the room's lights of the first that a thing brings with it. */
export const OWN_LIGHT = entry(ROOMS, 'models').lights.length;

export interface ThingStage extends Pick<
  Room,
  'pieces' | 'finds' | 'treasures' | 'burnables' | 'webs' | 'doorways' | 'areas'
> {
  /** Stone beside the room's floor. */
  readonly boxes: readonly RoomBox[];
  /** Lights of the thing itself, after those of the room. */
  readonly lights: readonly RoomLight[];
  /** The box about what there is to see of the thing, over the floor. */
  readonly bounds: Bounds;
  /** Whether stone stands behind it on two sides, so that the lights have to stand before both. */
  readonly corner: boolean;
}

const ORIGIN: Point = { x: 0, y: 0, z: 0 };

const EMPTY: Omit<ThingStage, 'bounds'> = {
  pieces: [],
  finds: [],
  treasures: [],
  burnables: [],
  webs: [],
  doorways: [],
  areas: [],
  boxes: [],
  lights: [],
  corner: false,
};

const stone = (
  kind: RoomBox['stone'],
  x: readonly [number, number],
  y: readonly [number, number],
  z: readonly [number, number],
): RoomBox => {
  const middle = ([from, to]: readonly [number, number]): number => (from + to) / 2;
  const length = ([from, to]: readonly [number, number]): number => to - from;
  return {
    stone: kind,
    centre: { x: middle(x), y: middle(y), z: middle(z) },
    size: { x: length(x), y: length(y), z: length(z) },
  };
};

/** How high a wall of bare stone stands, and how far it reaches into the floor. */
const WALL: readonly [number, number] = [-0.3, 3];
/** And one of a broken pier. */
const PIER: readonly [number, number] = [-0.3, 2.38];

/** How a piece stands that does not simply stand on the floor at 0. */
const SET: Readonly<
  Record<
    string,
    {
      readonly height?: number;
      readonly turn?: RoomPiece['turn'];
      readonly boxes?: readonly RoomBox[];
      readonly corner?: boolean;
    }
  >
> = {
  // Its foot on the floor, the stair coming up towards the camera's far side.
  'stair-down': { height: 2.87, turn: 180 },
  // Along the rim of a floor that is higher than the room's.
  'floor-edge': { height: 0.39, boxes: [stone('floor', [-1, 1], [-0.05, 0.39], [-1.3, 0])] },
  // These lie on a floor, which would hide what of them is under their foot.
  'floor-slab-a': { height: 0.04 },
  'floor-slab-b': { height: 0.04 },
  'floor-slab-c': { height: 0.04 },
  'kaykit-floor': { height: 0.1 },
  // A torch for a wall.
  'kaykit-torch': { height: 1.5, boxes: [stone('wall', [-1.2, 1.2], WALL, [-0.3, 0])] },
  // Its legs lie along x and along z, 0.45 m before its middle.
  'cobweb-corner': {
    boxes: [
      stone('wall', [-0.75, 1.3], WALL, [-0.75, -0.45]),
      stone('wall', [-0.75, -0.45], WALL, [-0.75, 1.3]),
    ],
    corner: true,
  },
  // It runs along z: a wall at one end of it, and at the other as much of a pier as holds it.
  'cobweb-span': {
    boxes: [
      stone('wall', [-0.75, 0.75], WALL, [-1.35, -1.025]),
      stone('wall', [-0.22, 0.23], PIER, [1.025, 1.47]),
    ],
  },
  'cobweb-piers': {
    boxes: [
      stone('wall', [-0.37, 0.62], PIER, [-2.72, -2.28]),
      stone('wall', [-0.37, 0.09], PIER, [2.28, 2.72]),
    ],
  },
};

/** The doorway of the stage, across x, and the wall on either side of it. */
const DOORWAY = { centre: { x: 0, y: 1.35, z: 0 }, size: { x: 2.1, y: 3.3, z: 0.3 } };

/**
 * Where the light of a door that burns stands on the stage: over it and a little before it, for no
 * light of a room stands in a doorway.
 */
const DOOR_LAMP = { x: 0, y: 3.4, z: 0.4 };

function doorway(door: RoomDoorway['door']): ThingStage {
  const area = (z: number) => ({ centre: { x: 0, y: 1.5, z }, size: { x: 8, y: 5, z: 4 } });
  return {
    ...EMPTY,
    doorways: [{ ...DOORWAY, between: [0, 1], door }],
    areas: [area(2), area(-2)],
    boxes: [
      stone('wall', [-2.2, -1], WALL, [-0.15, 0.15]),
      stone('wall', [1, 2.2], WALL, [-0.15, 0.15]),
    ],
    bounds: { min: { x: -1.05, y: 0, z: -0.15 }, max: { x: 1.05, y: 3, z: 0.15 } },
  };
}

const standing = (piece: string): RoomPiece => ({ piece, position: ORIGIN, turn: 0 });

/** A light of the thing's own, which is out. */
const dark = (source: string, position: Point, mount: RoomLight['mount']): RoomLight => ({
  source,
  position,
  lit: false,
  mount,
  towards: null,
  carriedBy: null,
});

/** How high the flames of what burns reach over its top, in metres. */
const FLAMES = 0.9;

function burnable(kind: string): ThingStage {
  const { piece, light } = entry(BURNABLES, kind);
  const { min, max } = pieceBounds(standing(piece));
  const top = Math.max(
    ...boxesOfPiece(standing(piece), PIECES).map(({ centre, size }) => centre.y + size.y / 2),
  );
  return {
    ...EMPTY,
    burnables: [{ kind, position: ORIGIN, turn: 0 }],
    // Where the flame of the game's light would be: models/stage.ts gives it that of a fire.
    lights: [dark('lamp', { x: 0, y: top + light.above, z: 0 }, 'none')],
    bounds: { min: { ...min, y: 0 }, max: { ...max, y: max.y + FLAMES } },
  };
}

/** How far under the floor the flask lies that brings a pool, so that only the pool is seen. */
const SUNK = 5;

/** A pool as the picture is told of it (states.ts), with the light of its fire over it. */
function pool(item: string, kind: string): ThingStage {
  const { light } = entry(BURNABLES, kind);
  const wide = entry(LIGHT_SOURCES, light.source).burns?.radius ?? 0;
  return {
    ...EMPTY,
    finds: [{ item, position: { x: 0, y: -SUNK, z: 0 }, heldBy: null }],
    lights: [dark('lamp', { x: 0, y: light.above, z: 0 }, 'none')],
    bounds: { min: { x: -wide, y: 0, z: -wide }, max: { x: wide, y: light.above, z: wide } },
  };
}

/** A web over a treasure, a brazier or a torch on a wall, with what is under it. */
function webOver(over: 'treasure' | 'brazier' | 'torch'): ThingStage {
  if (over === 'treasure') {
    return {
      ...EMPTY,
      treasures: [{ position: ORIGIN, worth: 1 }],
      webs: [{ over: 'treasure', thing: 0 }],
      bounds: boundsOf([pieceBounds(standing('web-chest')), pieceBounds(standing('reliquary'))]),
    };
  }
  if (over === 'brazier') {
    return {
      ...EMPTY,
      pieces: [standing('brazier')],
      lights: [dark('brazier', { x: 0, y: 1.7, z: 0 }, 'none')],
      webs: [{ over: 'light', thing: OWN_LIGHT }],
      bounds: boundsOf([pieceBounds(standing('web-brazier')), pieceBounds(standing('brazier'))]),
    };
  }
  return {
    ...EMPTY,
    boxes: [stone('wall', [-1.2, 1.2], WALL, [-0.3, 0])],
    lights: [dark('torch', { x: 0, y: 1.7, z: 0.25 }, 'wall')],
    webs: [{ over: 'light', thing: OWN_LIGHT }],
    // The web, which hangs before the torch, and the torch behind it.
    bounds: { min: { x: -0.51, y: 0.94, z: 0 }, max: { x: 0.51, y: 2.16, z: 0.42 } },
  };
}

function piecesStage(piece: string): ThingStage {
  const { height = 0, turn = 0, boxes = [], corner = false } = SET[piece] ?? {};
  const placed: RoomPiece = { piece, position: { x: 0, y: height, z: 0 }, turn };
  const { min, max } = pieceBounds(placed);
  return {
    ...EMPTY,
    pieces: [placed],
    boxes,
    corner,
    // What is sunk into the floor is not seen.
    bounds: { min: { ...min, y: Math.max(0, min.y) }, max },
  };
}

export function thingStage({ piece, stand }: Thing): ThingStage {
  switch (stand.as) {
    case 'piece':
      return piecesStage(piece);
    case 'find':
      return {
        ...EMPTY,
        finds: [{ item: stand.item, position: ORIGIN, heldBy: null }],
        bounds: pieceBounds(standing(piece)),
      };
    case 'treasure':
      return {
        ...EMPTY,
        treasures: [{ position: ORIGIN, worth: 1 }],
        bounds: pieceBounds(standing(piece)),
      };
    case 'burnable':
      return burnable(stand.burnable);
    case 'pool':
      return pool(stand.item, stand.burnable);
    case 'door':
      // With a light above the door: no light of a room may stand in a doorway, where the flame of
      // the game's is.
      return { ...doorway('shut'), lights: [dark('lamp', DOOR_LAMP, 'none')] };
    case 'web':
      return doorway('web');
    case 'web-over':
      return webOver(stand.over);
  }
}
