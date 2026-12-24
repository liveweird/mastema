// Every piece of our own, and how it is built. What of it is solid, and whether it may fade, is
// content: content/pieces/.

import { FURNITURE } from './furniture.mjs';
import { GROUND } from './ground.mjs';
import { Mesh } from './mesh.mjs';
import { PIERS } from './piers.mjs';
import { WALLS } from './walls.mjs';

export const PIECES = [...WALLS, ...PIERS, ...GROUND, ...FURNITURE];

/** A piece's triangles, by material. */
export function buildPiece({ build }) {
  const mesh = new Mesh();
  build(mesh);
  return mesh;
}
