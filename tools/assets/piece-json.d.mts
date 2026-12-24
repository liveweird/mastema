import type { PieceBox } from './pieces/index.mjs';

export function pieceJson(
  folder: string,
  piece: { readonly id: string; readonly fades: boolean },
  boxes: readonly PieceBox[],
): Buffer;
