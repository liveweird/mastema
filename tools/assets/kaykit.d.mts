import type { PieceBox } from './pieces/index.mjs';

export const PROPS: readonly {
  readonly id: string;
  readonly fades: boolean;
  readonly boxes: readonly PieceBox[];
}[];
