// The finds of a room as they are drawn: the piece of its item where each lies, gone once it is
// taken. As a reliquary (`treasures.ts`) it is drawn and no more: it is not among the boxes of its
// room, so nothing is in its way, it casts no shadow, and it never fades for hiding somebody.
// One that somebody holds is drawn as a loose arrow is (`render/arrows.ts`), where it has come to
// lie: that may be in another room than its holder's, so it is no thing of the room (`withoutDrops`)
// but a loose thing, which is cut where it lies (`render/loose.ts`).
import type { RoomFind, RoomPiece } from '@mastema/contracts';
import { CLEARANCE, fits, liesAt, seesPlace, type Sim } from '@mastema/sim';

import { entry, ITEMS } from '../content';
import type { Duel } from '../duel';
import type { Loose } from '../render/loose';
import type { Rise } from './drawn-stone';
import type { DrawnPiece } from './pieces';

/** The pieces to be drawn for the finds of a room, in their order. */
export const findStandings = (finds: readonly RoomFind[]): RoomPiece[] =>
  finds.map(({ item, position }) => ({ piece: entry(ITEMS, item).piece, position, turn: 0 }));

/**
 * The pieces of a room that are things of it, for the cut and the fade: all but those of the finds
 * that somebody holds. The pieces of the finds are the last, in their order.
 */
export function withoutDrops<T>(pieces: readonly T[], finds: readonly RoomFind[]): T[] {
  const before = pieces.length - finds.length;
  return pieces.filter((_, i) => (finds[i - before]?.heldBy ?? null) === null);
}

export interface FindView {
  /** Brings what is drawn up to the simulated finds. It allocates nothing. */
  readonly follow: () => void;
  /** Whether each is drawn, in the order of the finds. */
  readonly shown: () => readonly boolean[];
  /** Those that somebody holds, as loose things. */
  readonly loose: readonly Loose[];
}

/** The box about a flask that lies. */
const LYING_FIND = { x: 0.3, y: 0.3, z: 0.3 };

/**
 * Draws these finds with these pieces, one for each in the order of `findStandings`. A piece that is
 * not enabled is left out of the frame, whatever share of it is to be drawn. A find that somebody
 * holds is drawn only where the player's character sees the place; without a player, or once he is
 * dead, wherever it lies. A weapon that does not fit the player is not drawn: for him it is no find.
 * One that lies in stone that is only drawn is drawn on top of it.
 */
export function createFindView(
  duel: Pick<Duel, 'sim'>,
  player: number | undefined,
  finds: readonly RoomFind[],
  pieces: readonly Pick<DrawnPiece, 'place' | 'setOpacity'>[],
  rise: Rise,
): FindView {
  // Scratch, for this runs on every frame: where one lies, and the point that the eyes are asked of.
  const at = { x: 0, y: 0, z: 0 };
  const over = { x: 0, y: 0, z: 0 };
  /** Whether the player is shown what lies `at`: just over it, as the hand asks. */
  const shows = (sim: Sim): boolean => {
    if (player === undefined || sim.characters[player]?.dead === true) return true;
    over.x = at.x;
    over.y = at.y + CLEARANCE;
    over.z = at.z;
    return seesPlace(sim, player, over);
  };
  /** Whether it is one for the player: with no player there is nobody to leave it out for. */
  const isForHim = (sim: Sim, item: string): boolean =>
    player === undefined || fits(sim, player, item);
  return {
    follow: () => {
      const { sim } = duel;
      for (let i = 0; i < pieces.length; i++) {
        const piece = pieces[i];
        if (!piece) continue;
        const find = finds[i];
        if (!find) continue;
        const dropped = find.heldBy !== null;
        const drawn = isForHim(sim, find.item) && liesAt(sim, i, at) && (!dropped || shows(sim));
        piece.place.enabled = drawn;
        if (drawn && dropped) piece.place.setLocalPosition(at.x, at.y + rise(at, 0), at.z);
      }
    },
    shown: () => pieces.map(({ place }) => place.enabled),
    loose: pieces.flatMap(({ setOpacity }, i): Loose[] => {
      if ((finds[i]?.heldBy ?? null) === null) return [];
      const where: Loose['where'] = (sim, under) => (liesAt(sim, i, under) ? 'lies' : 'gone');
      return [{ size: LYING_FIND, where, setOpacity }];
    }),
  };
}
