// The things of a room that burn, as they are drawn: each is a piece of the room from the load on,
// and its fire is drawn as a door's is (thing-fire.ts).
import type { Feel, Room, RoomBox } from '@mastema/contracts';
import { type BurnableState, burnableOf } from '@mastema/sim';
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
import { createThingFire } from './thing-fire';

/** How high over its top the embers of one that smoulders rise, in metres. */
const SMOULDERS_TO = 0.5;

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

/** Loads and draws the pieces of the things that burn, one for each in their order. */
export async function buildBurnablePieces(
  app: pc.AppBase,
  assets: Assets,
  room: Pick<Room, 'burnables'>,
  skipping: Skipping,
): Promise<DrawnPiece[]> {
  const standings = burnablePiecesOf(room, BURNABLES);
  const pieces = await buildPieces(app, assets, { pieces: standings }, skipping);
  markToBurn(app.graphicsDevice, pieces);
  return pieces;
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
  pieces: readonly DrawnPiece[],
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
    const drawn = { burns, share: 1 };
    walls.push({
      boxes: own,
      mayHide: false,
      setOpacity: (share) => {
        drawn.share = share;
        piece.setOpacity(share);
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
      }
    },
    drawn: (thing) => (all[thing]?.share ?? 0) > 0,
    shown: () => all.map(({ burns }) => burns.shown()),
  };
}
