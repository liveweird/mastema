export interface Mesh {
  readonly triangles: number;
  /** The vertices of each material, by its id. */
  readonly parts: ReadonlyMap<
    string,
    {
      readonly positions: readonly (readonly [number, number, number])[];
      /** Three places among the positions for each triangle. */
      readonly indices: readonly number[];
    }
  >;
}
export interface Piece {
  readonly id: string;
  readonly build: (mesh: Mesh) => void;
}
export const PIECES: readonly Piece[];
export function buildPiece(piece: Piece): Mesh;
