// The finds of a room as they are drawn: the piece of its item where each lies, gone once it is
// taken. As a reliquary (`treasures.ts`) it is drawn and no more: it is not among the boxes of its
// room, so nothing is in its way, it casts no shadow, and it never fades for hiding somebody.
import type { RoomFind, RoomPiece } from '@mastema/contracts';
import { findOf } from '@mastema/sim';
import type * as pc from 'playcanvas';

import { entry, ITEMS } from '../content';
import type { Duel } from '../duel';

/** The pieces to be drawn for the finds of a room, in their order. */
export const findStandings = (finds: readonly RoomFind[]): RoomPiece[] =>
  finds.map(({ item, position }) => ({ piece: entry(ITEMS, item).piece, position, turn: 0 }));

export interface FindView {
  /** Brings what is drawn up to the simulated finds. It allocates nothing. */
  readonly follow: () => void;
  /** Whether each is drawn, in the order of the finds. */
  readonly shown: () => readonly boolean[];
}

/**
 * Draws the finds with these pieces, one for each in the order of `findStandings`. A piece that is
 * not enabled is left out of the frame, whatever share of it is to be drawn.
 */
export function createFindView(
  duel: Pick<Duel, 'sim'>,
  pieces: readonly { readonly place: pc.Entity }[],
): FindView {
  return {
    follow: () => {
      const { sim } = duel;
      for (let i = 0; i < pieces.length; i++) {
        const piece = pieces[i];
        if (piece) piece.place.enabled = findOf(sim, i) === -1;
      }
    },
    shown: () => pieces.map(({ place }) => place.enabled),
  };
}
