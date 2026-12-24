// Every piece of our own: how it is built and the boxes that belong to it. `fades` says whether
// the picture may fade it when it hides somebody.

import { FURNITURE } from './furniture.mjs';
import { GROUND } from './ground.mjs';
import { Mesh } from './mesh.mjs';
import { PIERS } from './piers.mjs';
import { WALLS } from './walls.mjs';

export const PIECES = [...WALLS, ...PIERS, ...GROUND, ...FURNITURE];

/** A piece's triangles by material, and its boxes as `{ min, max }`. */
export function buildPiece({ build }) {
  const mesh = new Mesh();
  const boxes = build(mesh);
  return { mesh, boxes };
}
