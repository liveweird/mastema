// The building of the grids against the measure in the real rooms, the measuring dungeon and places
// put together from the templates (test/reference/floor-grids.ts of the simulation). It is here, and
// not under packages/sim, because a package may not read content/.
import type { Room, RoomBox, RoomLight, RoomPiece } from '@mastema/contracts';
import type { Body, Point } from '@mastema/sim';
import { expect, it } from 'vitest';

import { CHARACTERS, entry, PIECES, ROOMS, TEMPLATES } from '../apps/game/src/content';
import { setupOf } from '../apps/game/src/duel';
import { boxesOf } from '../apps/game/src/world/pieces';
import { measuringDungeon } from '../apps/game/test/tiles';
import { firesOf } from '../packages/sim/src/fires';
import { createRng } from '../packages/sim/src/rng';
import { heldGrids } from '../packages/sim/test/reference/compare-grids';

const BODIES: readonly Body[] = Object.values(CHARACTERS);
const WARRIOR: Body = entry(CHARACTERS, 'warrior');

const held = (room: Room, bodies: readonly Body[]) =>
  heldGrids(boxesOf(room, PIECES), bodies, firesOf(setupOf(room, 1).lights));

it.each(Object.keys(ROOMS))('in %s the grids are built as the measure builds them', (id) => {
  held(entry(ROOMS, id), BODIES);
});

it('in the measuring dungeon the grids are built as the measure builds them', () => {
  held(measuringDungeon(), [entry(CHARACTERS, 'goblin-skirmisher'), WARRIOR]);
});

/** The side of a cell of a template, and the height of a storey, in metres. */
const CELL = 4;
const STOREY = 3;

/**
 * Templates put side by side on the lattice, each on a storey of its own choosing: what a dungeon is
 * made of, with stairs, pits between and edges. No way need lead anywhere.
 */
function puzzle(seed: number): Room {
  const rng = createRng(seed);
  const templates = Object.values(TEMPLATES);
  const boxes: RoomBox[] = [];
  const pieces: RoomPiece[] = [];
  const lights: RoomLight[] = [];
  for (let row = 0; row < 3; row += 1) {
    let cell = 0;
    for (let column = 0; column < 3; column += 1) {
      const template = templates[Math.floor(rng.next() * templates.length)];
      if (!template) continue;
      const storey = Math.floor(rng.next() * 3);
      const by = { x: cell * CELL, y: storey * STOREY, z: row * 3 * CELL };
      const moved = ({ x, y, z }: Point): Point => ({
        x: x + by.x,
        y: y + by.y,
        z: z + by.z,
      });
      for (const box of template.boxes) boxes.push({ ...box, centre: moved(box.centre) });
      for (const piece of template.pieces) {
        pieces.push({ ...piece, position: moved(piece.position) });
      }
      for (const light of template.lights) {
        lights.push({
          ...light,
          position: moved(light.position),
          towards: light.towards && moved(light.towards),
        });
      }
      cell += template.cells.x;
    }
  }
  return { id: 'puzzle', atmosphere: 'plain', boxes, pieces, lights, spawns: [] };
}

it.each([1, 2, 3, 4, 5, 6])(
  'in templates put side by side the grids are built as the measure builds them (%i)',
  (seed) => {
    const built = held(puzzle(seed), [WARRIOR]);

    expect(built.extra).toBeGreaterThan(1000);
    expect(built.links).toBeGreaterThan(10_000);
  },
);
