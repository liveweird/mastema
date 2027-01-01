// The doors as they are drawn: two leaves that slide into the walls beside their doorway, and the
// shadow proxy of its box while it is shut and does not burn. A door that burns is drawn with the
// fire of a thing (thing-fire.ts), and one that is burnt keeps a stump at each jamb. The picture
// draws a door as it is, not as the player's character last saw it (docs/design/look.md).
import type { Feel, RoomBox, RoomDoorway, RoomPiece } from '@mastema/contracts';
import {
  type Box,
  burnableOf,
  type BurnableState,
  doorOf,
  type DoorState,
  secondsToTicks,
} from '@mastema/sim';
import type * as pc from 'playcanvas';

import type { Assets } from '../assets';
import { BURNABLES, CONTENT, entry, FEEL, PIECES } from '../content';
import type { ShownDoor } from '../debug/reports';
import type { Duel } from '../duel';
import type { FlameView } from '../render/flame-view';
import type { SpeckView } from '../render/speck-view';
import { type Fadeable, standsBefore } from '../render/wall-fade';
import { markToBurn } from './burnables';
import { fireOnDoor } from './light-looks';
import { buildPieces, type DrawnPiece, type Skipping } from './pieces';
import type { Reads } from './reads';
import { createProxy, proxyMaterial } from './shadow-proxies';
import { createThingFire, type ThingFire } from './thing-fire';

/** One leaf as it is drawn. */
export interface Leaf {
  readonly place: pc.Entity;
  /** How much of it is drawn, from 0 (nothing) to 1 (all). */
  readonly setOpacity: (share: number) => void;
}

/** A leaf of a door, which chars. */
export interface DoorLeaf extends Leaf {
  /** What is drawn of it. Without it nothing chars, as in a test that has no models. */
  readonly parts?: DrawnPiece['parts'];
}

export interface DoorView {
  /** Brings the doors up to the simulated ones, `part` of the way through the last tick. */
  readonly follow: (part: number) => void;
  /** Each door, which may fade as a wall does, and is read from before it. */
  readonly walls: readonly Fadeable[];
  /** Each door as it was last drawn, in the order of the doorways. */
  readonly shown: () => readonly ShownDoor[];
  /** The most tongues of flame and the most embers that the fires of the doors ever add. */
  readonly most: number;
  readonly specks: number;
  /** Chars the doors and adds the flames and embers of those that burn, as `add` of burnables.ts. */
  readonly add: (
    flames: FlameView | null,
    specks: SpeckView | null,
    tick: number,
    part: number,
  ) => void;
  /** Whether anything is drawn of the door that is the thing in this place: not while it is cut. */
  readonly drawnThing: (thing: number) => boolean;
}

/** What the fire of a door is drawn with, beside its leaves. */
export interface DoorFire {
  /** Read where they are used: the debug panel changes them while the game runs. */
  readonly numbers: Feel['burnable'];
  /** The stone of the room, under which its embers end. */
  readonly boxes?: readonly RoomBox[];
  /** What says how a door and its fire are (reads.ts). */
  readonly reads?: Reads;
  /** Whether a patch spreads: the switch `char`. */
  readonly spreads?: () => boolean;
}

const LEAF = 'door-leaf';
/** How far the leaves of a burnt door are drawn back: what is left of them are its stumps. */
const BURNT_TO = 0.85;
/** Where the embers of a door that smoulders rise, from where its patch begins, in metres. */
const SMOULDERS = { radius: 0.25, from: -0.2, to: 0.7 } as const;
/** The first of the numbers by which its tongues waver, far past those of the things of a room. */
const TONGUES_FROM = 1000;
/**
 * How far a leaf is drawn below its place, in metres. The head of its outer plank is as high as the
 * wall beside it: in one plane with the wall's top, the two would shimmer.
 */
const SUNK = 0.005;
/**
 * How far the core of a door's shadow reaches from the middle of its thickness, in metres: less
 * than a plank of a leaf, so that the face towards a light stays lit.
 */
const CORE = 0.01;

/** A web is no door to the picture: it has no leaves (webs.ts). */
const hasDoor = ({ door }: RoomDoorway): boolean => door !== 'none' && door !== 'web';

/** The long axis of the box of a doorway. */
export const alongOf = ({ size }: Box): 'x' | 'z' => (size.x < size.z ? 'z' : 'x');

/**
 * How one of the two that fill a doorway from its ends is turned, in degrees, so that the +x end of
 * its model looks to the middle. `side` is the end that it is at: -1 or 1.
 */
export function turnTowardsMiddle(along: 'x' | 'z', side: number): number {
  // The engine turns the other way round: at -90, what pointed along +x points along +z.
  return (along === 'x' ? 0 : -90) + (side < 0 ? 0 : 180);
}

/**
 * The shadow proxy of what fills the box of a doorway: a core in its middle, or light from behind
 * would come round what is drawn there.
 */
export function doorwayProxy(
  device: pc.GraphicsDevice,
  material: pc.Material,
  box: Box,
): pc.Entity {
  const across = alongOf(box) === 'x' ? 'z' : 'x';
  const inset = { x: CORE, y: CORE, z: CORE, [across]: box.size[across] / 2 - CORE };
  return createProxy(device, material, { ...box, filled: true }, inset);
}

/** What fills a doorway as a thing that fades as a wall does, and is read from before it. */
export function doorwayFadeable(box: Box, pair: readonly Leaf[]): Fadeable {
  return {
    boxes: [box],
    before: (him) => standsBefore(box, him, entry(CONTENT.combat, 'rules').hand.reach),
    setOpacity: (share) => {
      for (const leaf of pair) leaf.setOpacity(share);
    },
  };
}

/** The leaves to be drawn: two for each doorway with a door, in the order of the doorways. */
export const leafStandings = (doorways: readonly RoomDoorway[]): RoomPiece[] =>
  doorways
    .filter(hasDoor)
    .flatMap(({ centre }) => [0, 1].map(() => ({ piece: LEAF, position: centre, turn: 0 })));

/** A leaf of one door, with all that does not change while it slides. */
interface Hung {
  readonly leaf: Leaf;
  /** Towards which end of the doorway it slides: -1 or 1. */
  readonly side: number;
}

interface Door {
  /** Its place among the doorways. */
  readonly doorway: number;
  /** The long axis of its box. */
  readonly along: 'x' | 'z';
  /** The middle of the doorway along that axis. */
  readonly middle: number;
  /** How long its box is, and so how long both leaves are together. */
  readonly length: number;
  readonly leaves: readonly Hung[];
  readonly proxy: pc.Entity;
  /** Its place among the things that burn, or -1, and its fire. */
  readonly thing: number;
  readonly fire: ThingFire | null;
  /** How far its leaves are drawn back, from 0 (shut) to 1 (open), as last drawn. */
  share: number;
  shut: boolean;
  /** Whether it casts a shadow, as last drawn. */
  casts: boolean;
  /** How much of it is drawn: less while it hides somebody, and nothing while it is cut. */
  drawn: number;
}

/**
 * Puts a leaf at its end of the doorway, stretched from the measures of the model to half the box:
 * in a dungeon that is 1 to 1. The ring of the model is at its +x end, which looks to the middle.
 */
function hang(leaf: Leaf, box: Box, along: 'x' | 'z', side: number): Hung {
  const model = entry(PIECES, LEAF).boxes[0];
  if (!model) throw new Error(`The piece '${LEAF}' has no box`);
  const height = box.size.y / model.size.y;
  const { place } = leaf;
  place.setLocalEulerAngles(0, turnTowardsMiddle(along, side), 0);
  place.setLocalScale(box.size[along] / 2 / model.size.x, height, 1);
  place.setLocalPosition(box.centre.x, box.centre.y - model.centre.y * height - SUNK, box.centre.z);
  return { leaf, side };
}

/** Slides the leaves of a door to `share` of the way open. Open and at rest they are not drawn. */
function slide({ along, middle, length, leaves }: Door, share: number, drawn: boolean): void {
  for (let i = 0; i < leaves.length; i++) {
    const hung = leaves[i];
    if (!hung) continue;
    const { place } = hung.leaf;
    place.enabled = drawn;
    const at = place.getLocalPosition();
    // A quarter of the doorway from its middle when shut, and its own length further when open.
    const to = middle + hung.side * length * (0.25 + share / 2);
    place.setLocalPosition(along === 'x' ? to : at.x, at.y, along === 'z' ? to : at.z);
  }
}

/** Room for the simulation to write into. */
const emptyDoor = (): DoorState => ({
  shut: false,
  since: 0,
  web: false,
  burned: false,
  thing: -1,
});

const emptyFire = (): BurnableState => ({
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
});

/** The fire of a door with these leaves in this box, which is the thing in this place. */
function fireOfDoor(
  sim: Duel['sim'],
  box: Box,
  leaves: readonly DoorLeaf[],
  thing: number,
  first: number,
  { numbers, boxes = [], reads = {} }: DoorFire,
): ThingFire | null {
  const state = emptyFire();
  if (!(reads.burnableOf ?? burnableOf)(sim, thing, state)) return null;
  const model = entry(PIECES, LEAF).boxes[0];
  if (!model) throw new Error(`The piece '${LEAF}' has no box`);
  // A leaf stands on the floor, and its model's foot is sunk into it.
  const floor = box.centre.y - model.centre.y * (box.size.y / model.size.y);
  const flame = { ...state.flame };
  return createThingFire(
    sim,
    {
      thing,
      first,
      parts: leaves.flatMap(({ parts = [] }) => parts),
      boxes: [box],
      source: entry(BURNABLES, state.kind).light.source,
      flame,
      fire: fireOnDoor(box, flame, floor, boxes),
      smoulder: SMOULDERS,
      atPatch: true,
    },
    numbers,
  );
}

/** Whether anything is to be told of the fire of a door: it warms, burns or has burnt. */
const hasBurnt = ({ stage, charred, glow }: ReturnType<ThingFire['shown']>): boolean =>
  stage !== 'whole' || charred > 0 || glow > 0;

/**
 * Draws the doors of these doorways with these leaves, two for each door in the order of
 * `leafStandings`. Call it after the layers of the shadow proxies are there. `numbers` are read
 * where they are used: the debug panel changes them while the game runs.
 */
export function createDoorView(
  app: pc.AppBase,
  duel: Pick<Duel, 'sim'>,
  doorways: readonly RoomDoorway[],
  leaves: readonly DoorLeaf[],
  numbers: Feel['door'],
  fire: DoorFire = { numbers: entry(FEEL, 'standard').burnable },
): DoorView {
  const material = proxyMaterial();
  const doors: Door[] = [];
  const walls: Fadeable[] = [];
  const readDoor = fire.reads?.doorOf ?? doorOf;
  const readFire = fire.reads?.burnableOf ?? burnableOf;
  const state = emptyDoor();
  const burns = emptyFire();
  let tongues = TONGUES_FROM;
  doorways.forEach((box, doorway) => {
    if (!hasDoor(box)) return;
    const along = alongOf(box);
    const pair = leaves.slice(doors.length * 2, doors.length * 2 + 2);
    const proxy = doorwayProxy(app.graphicsDevice, material, box);
    app.root.addChild(proxy);
    const thing = readDoor(duel.sim, doorway, state) ? state.thing : -1;
    const its = thing < 0 ? null : fireOfDoor(duel.sim, box, pair, thing, tongues, fire);
    tongues += its?.most ?? 0;
    const door: Door = {
      doorway,
      along,
      middle: box.centre[along],
      length: box.size[along],
      leaves: pair.map((leaf, i) => hang(leaf, box, along, i === 0 ? -1 : 1)),
      proxy,
      thing,
      fire: its,
      // Nothing is as it is drawn yet.
      share: Number.NaN,
      shut: true,
      casts: true,
      drawn: 1,
    };
    doors.push(door);
    const wall = doorwayFadeable(box, pair);
    walls.push({
      ...wall,
      setOpacity: (share) => {
        door.drawn = share;
        wall.setOpacity(share);
      },
    });
  });

  return {
    follow: (part) => {
      const { sim } = duel;
      const ticks = Math.max(1, secondsToTicks(numbers.slide));
      for (let i = 0; i < doors.length; i++) {
        const door = doors[i];
        if (!door || !readDoor(sim, door.doorway, state)) continue;
        // A door that has stood since the start changed long before it, so it is at rest.
        const slid = Math.min(1, Math.max(0, (sim.tick - 1 + part - state.since) / ticks));
        const open = state.burned ? Math.min(BURNT_TO, slid) : slid;
        const share = state.shut ? 1 - slid : open;
        door.shut = state.shut;
        // The shadow goes by the truth at once, as the light level does.
        const burning = readFire(sim, door.thing, burns) && burns.stage === 'burning';
        const casts = state.shut && !burning;
        if (door.casts !== casts) {
          door.casts = casts;
          door.proxy.enabled = casts;
        }
        if (share === door.share) continue;
        door.share = share;
        // Only a shut door can be at 1: it is about to slide out of the walls.
        slide(door, share, state.shut || share < 1);
      }
    },
    walls,
    most: tongues - TONGUES_FROM,
    specks: doors.reduce((sum, { fire: its }) => sum + (its?.specks ?? 0), 0),
    add: (flames, specks, tick, part) => {
      const { sim } = duel;
      const spreads = fire.spreads?.() ?? true;
      for (let i = 0; i < doors.length; i++) {
        const door = doors[i];
        if (!door?.fire || !readFire(sim, door.thing, burns)) continue;
        // No embers rise in the empty way of one that was opened while it was warm.
        const rising = door.shut ? specks : null;
        door.fire.add(sim, burns, flames, rising, tick, part, door.drawn, spreads);
      }
    },
    drawnThing: (thing) => {
      for (let i = 0; i < doors.length; i++) {
        const door = doors[i];
        if (door?.thing === thing) return door.drawn > 0;
      }
      return false;
    },
    shown: () =>
      doors.map(({ shut, share, fire: its }) => {
        const burnt = its?.shown();
        return burnt && hasBurnt(burnt) ? { shut, share, fire: burnt } : { shut, share };
      }),
  };
}

/** Loads the leaves of the doors of these doorways, and draws the doors. */
export async function buildDoors(
  app: pc.AppBase,
  assets: Assets,
  duel: Pick<Duel, 'sim'>,
  doorways: readonly RoomDoorway[],
  numbers: Feel['door'],
  skipping: Skipping,
  fire: DoorFire,
): Promise<DoorView> {
  const leaves = await buildPieces(app, assets, { pieces: leafStandings(doorways) }, skipping);
  // Their materials are the doors' own.
  markToBurn(app.graphicsDevice, leaves);
  return createDoorView(app, duel, doorways, leaves, numbers, fire);
}
