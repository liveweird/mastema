// The treasure of a room as it is drawn: a reliquary where each stands, gone once it is taken. It is
// drawn and counted and no more: it is not among the boxes of its room, so nothing is in its way, it
// casts no shadow, and it never fades for hiding somebody. The cut takes it as any thing
// (`render/cut.ts`).
import type { RoomPiece, RoomTreasure } from '@mastema/contracts';
import { treasureOf } from '@mastema/sim';
import type * as pc from 'playcanvas';

import type { Duel } from '../duel';

const PIECE = 'reliquary';

/** The pieces to be drawn for the treasures of a room, in their order. */
export const treasureStandings = (treasures: readonly RoomTreasure[]): RoomPiece[] =>
  treasures.map(({ position }) => ({ piece: PIECE, position, turn: 0 }));

export interface TreasureView {
  /** Brings what is drawn up to the simulated treasure. It allocates nothing. */
  readonly follow: () => void;
  /** Whether each is drawn, in the order of the treasures. */
  readonly shown: () => readonly boolean[];
}

/**
 * Draws the treasures with these pieces, one for each in the order of `treasureStandings`. A piece
 * that is not enabled is left out of the frame, whatever share of it is to be drawn.
 */
export function createTreasureView(
  duel: Pick<Duel, 'sim'>,
  pieces: readonly { readonly place: pc.Entity }[],
): TreasureView {
  return {
    follow: () => {
      const { sim } = duel;
      for (let i = 0; i < pieces.length; i++) {
        const piece = pieces[i];
        if (piece) piece.place.enabled = treasureOf(sim, i) === -1;
      }
    },
    shown: () => pieces.map(({ place }) => place.enabled),
  };
}
