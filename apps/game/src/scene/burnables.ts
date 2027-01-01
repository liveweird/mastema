// The things of a room that burn, as they are drawn: each is a piece of the room from the load on,
// and its fire is drawn as a door's is (thing-fire.ts). One that leaves remains has those too, built
// with it and switched off until it is burnt, and a shadow of its own, which goes with it.
import type { Feel, Room, RoomBox } from '@mastema/contracts';
import { type Box, type BurnableState, burnableOf } from '@mastema/sim';
import type * as pc from 'playcanvas';

import { BURNABLES, entry, PIECES } from '../content';
import type { ShownBurnable } from '../debug/reports';
import type { Duel } from '../duel';
import type { Assets } from '../assets';
import { markToChar } from '../render/char-patch';
import { markAsFigure } from '../render/fire-mark';
import type { FlameView } from '../render/flame-view';
import type { SpeckView } from '../render/speck-view';
import type { Fadeable } from '../render/wall-fade';
import { boxesOfPiece, burnablePiecesOf } from '../world/pieces';
import { fireOn } from './light-looks';
import { buildPieces, type DrawnPiece, type Skipping } from './pieces';
import { createShadowMesh, proxyMaterial } from './shadow-proxies';
import { createThingFire } from './thing-fire';

/** How high the heap of remains is drawn, in metres (tools/assets/pieces/remains.mjs). */
const HEAP_HIGH = 0.12;
/** How high over its top the embers of one that smoulders rise, in metres. */
const SMOULDERS_TO = 0.5;

/** A thing that burns as it is built: its piece, and what takes its place once it is burnt. */
export interface DrawnThing extends DrawnPiece {
  /** Its remains, drawn once it is burnt, and nothing for one that leaves none. */
  readonly left?: Pick<DrawnPiece, 'place' | 'setOpacity'> | undefined;
  /** What casts its shadow while it stands, where the room's own shadows leave it out. */
  readonly casts?: Pick<pc.Entity, 'enabled'> | undefined;
}

export interface BurnableView {
  /** Each thing, as a thing of the room that the cut takes. */
  readonly walls: readonly Fadeable[];
  /** The most tongues of flame and the most embers that it ever adds. */
  readonly most: number;
  readonly specks: number;
  /**
   * Chars them, and adds the flames and embers of those that burn to these views, `part` of the
   * way through this tick. A view that is `null` is switched off. It allocates nothing.
   */
  readonly add: (
    flames: FlameView | null,
    specks: SpeckView | null,
    tick: number,
    part: number,
  ) => void;
  /** Each as it was last drawn, in their order. */
  readonly shown: () => readonly ShownBurnable[];
  /** Whether anything of the thing in this place is drawn: not while all of it is cut. */
  readonly drawn: (thing: number) => boolean;
}

/**
 * Marks the materials of pieces that can burn, which are their own, as a figure's are: in a pale
 * room what glows there would turn pink. And each can char from one side.
 */
export function markToBurn(device: pc.GraphicsDevice, pieces: readonly DrawnPiece[]): void {
  const surfaces = new Set(pieces.flatMap(({ parts }) => parts.map(({ surface }) => surface)));
  for (const { whole, dithered } of surfaces) {
    for (const material of [whole, dithered]) {
      markAsFigure(device, material);
      markToChar(device, material);
    }
  }
}

/**
 * Loads and draws the pieces of the things that burn, one for each in their order, with their remains
 * and the shadows of those that leave some. Call it after the layers of the shadow proxies are there.
 */
export async function buildBurnablePieces(
  app: pc.AppBase,
  assets: Assets,
  room: Pick<Room, 'burnables'>,
  skipping: Skipping,
): Promise<DrawnThing[]> {
  const standings = burnablePiecesOf(room, BURNABLES);
  const pieces = await buildPieces(app, assets, { pieces: standings }, skipping);
  markToBurn(app.graphicsDevice, pieces);
  const remains = room.burnables.map(({ kind }) => entry(BURNABLES, kind).remains);
  const leaving = standings.flatMap((standing, thing) => {
    const piece = remains[thing];
    return piece ? [{ ...standing, piece }] : [];
  });
  const built = await buildPieces(app, assets, { pieces: leaving }, skipping);
  for (const { place } of built) place.enabled = false;
  const heaps = built.values();
  const material = proxyMaterial();
  return pieces.map((piece, thing) => {
    if (!remains[thing]) return piece;
    const boxes = boxesOfPiece(piece.standing, PIECES);
    const casts = createShadowMesh(app.graphicsDevice, material, boxes);
    app.root.addChild(casts);
    return { ...piece, left: heaps.next().value, casts };
  });
}

/**
 * Draws the things that burn with these pieces, one for each in their order. `numbers` are read
 * where they are used: the debug panel changes them while the game runs. `read` says how each is,
 * and `spreads` whether a patch does: the switch `char`.
 */
export function createBurnableView(
  duel: Pick<Duel, 'sim'>,
  room: Room,
  boxes: readonly RoomBox[],
  pieces: readonly DrawnThing[],
  numbers: Feel['burnable'],
  read: typeof burnableOf = burnableOf,
  spreads: () => boolean = () => true,
): BurnableView {
  const walls: Fadeable[] = [];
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
  let tongues = 0;
  const all = burnablePiecesOf(room, BURNABLES).map((standing, thing) => {
    const piece = pieces[thing];
    if (!piece || !read(duel.sim, thing, state)) {
      throw new Error(`The thing ${String(thing)} that burns is not there to be drawn`);
    }
    const { light, scatter } = entry(BURNABLES, state.kind);
    const flame = { ...state.flame };
    const fire = fireOn(light.above, flame, boxes);
    const own = boxesOfPiece(standing, PIECES);
    const burns = createThingFire(
      duel.sim,
      {
        thing,
        first: tongues,
        parts: piece.parts,
        boxes: own,
        source: light.source,
        flame,
        fire,
        // From its top, a little way up: its flame is `above` over that.
        smoulder: {
          radius: fire.embers.space.radius,
          from: -light.above,
          to: SMOULDERS_TO - light.above,
        },
        scatters: scatter?.radius,
      },
      numbers,
    );
    tongues += burns.most;
    /** What the cut takes it to fill: its own boxes, and once it has fallen apart its low heap. */
    const fills: Box[] = [...own];
    const heap = {
      centre: { ...standing.position, y: standing.position.y + HEAP_HIGH / 2 },
      size: {
        x: Math.max(...own.map(({ size }) => size.x)),
        y: HEAP_HIGH,
        z: Math.max(...own.map(({ size }) => size.z)),
      },
    };
    const drawn = { burns, piece, share: 1, stands: true, fills, own, heap };
    walls.push({
      boxes: fills,
      mayHide: false,
      setOpacity: (share) => {
        drawn.share = share;
        piece.setOpacity(share);
        piece.left?.setOpacity(share);
      },
    });
    return drawn;
  });

  return {
    walls,
    most: tongues,
    specks: all.reduce((sum, { burns }) => sum + burns.specks, 0),
    add: (flames, specks, tick, part) => {
      const { sim } = duel;
      for (let thing = 0; thing < all.length; thing++) {
        const drawn = all[thing];
        if (!drawn || !read(sim, thing, state)) continue;
        drawn.burns.add(sim, state, flames, specks, tick, part, drawn.share, spreads());
        const { piece } = drawn;
        const stands = state.stage !== 'burnt' || !piece.left;
        if (stands === drawn.stands) continue;
        drawn.stands = stands;
        drawn.fills.length = 0;
        if (stands) drawn.fills.push(...drawn.own);
        else drawn.fills.push(drawn.heap);
        piece.place.enabled = stands;
        if (piece.left) piece.left.place.enabled = !stands;
        if (piece.casts) piece.casts.enabled = stands;
      }
    },
    drawn: (thing) => (all[thing]?.share ?? 0) > 0,
    shown: () => all.map(({ burns }) => burns.shown()),
  };
}
