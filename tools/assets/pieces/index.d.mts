export interface Mesh {
  readonly triangles: number;
}
export interface PieceBox {
  readonly min: readonly [number, number, number];
  readonly max: readonly [number, number, number];
}
export interface Piece {
  readonly id: string;
  readonly fades: boolean;
  readonly build: (mesh: Mesh) => PieceBox[];
}
export const PIECES: readonly Piece[];
export function buildPiece(piece: Piece): { mesh: Mesh; boxes: PieceBox[] };
