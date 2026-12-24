export interface Mesh {
  readonly triangles: number;
}
export interface Piece {
  readonly id: string;
  readonly build: (mesh: Mesh) => void;
}
export const PIECES: readonly Piece[];
export function buildPiece(piece: Piece): Mesh;
