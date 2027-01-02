// Every piece of our own, and how it is built. What of it is solid, and whether it may fade, is
// content: content/pieces/.

import { CRATES } from './crate.mjs';
import { DOORS } from './doors.mjs';
import { EXIT } from './exit.mjs';
import { FURNITURE } from './furniture.mjs';
import { GROUND } from './ground.mjs';
import { Mesh } from './mesh.mjs';
import { MINE } from './mine.mjs';
import { PIERS } from './piers.mjs';
import { REMAINS } from './remains.mjs';
import { ROCK } from './rock.mjs';
import { STOREY } from './storey.mjs';
import { WALLS } from './walls.mjs';
import { WEBS } from './webs.mjs';

export const PIECES = [
  ...WALLS,
  ...PIERS,
  ...GROUND,
  ...FURNITURE,
  ...DOORS,
  ...STOREY,
  ...EXIT,
  ...WEBS,
  ...CRATES,
  ...REMAINS,
  ...ROCK,
  ...MINE,
];

/** A piece's triangles, by material. */
export function buildPiece({ build }) {
  const mesh = new Mesh();
  build(mesh);
  return mesh;
}
