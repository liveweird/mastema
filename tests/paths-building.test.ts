// The building of the grids against the measure in the real rooms, the measuring dungeon and
// generated dungeons (test/reference/floor-grids.ts of the simulation). It is here, and
// not under packages/sim, because a package may not read content/.
import type { Room } from '@mastema/contracts';
import { generate } from '@mastema/dungeon-gen';
import type { Body } from '@mastema/sim';
import { expect, it } from 'vitest';

import {
  CHARACTERS,
  DUNGEONS,
  entry,
  PIECES,
  ROOMS,
  TEMPLATES,
  BURNABLES,
} from '../apps/game/src/content';
import { setupOf } from '../apps/game/src/duel';
import { boxesOf } from '../apps/game/src/world/pieces';
import { measuringDungeon } from '../apps/game/test/tiles';
import { firesOf } from '../packages/sim/src/fires';
import { heldGrids } from '../packages/sim/test/reference/compare-grids';

const BODIES: readonly Body[] = Object.values(CHARACTERS);
const WARRIOR: Body = entry(CHARACTERS, 'warrior');

const held = (room: Room, bodies: readonly Body[]) =>
  heldGrids(boxesOf(room, PIECES, BURNABLES), bodies, firesOf(setupOf(room, 1).lights));

it.each(Object.keys(ROOMS))('in %s the grids are built as the measure builds them', (id) => {
  held(entry(ROOMS, id), BODIES);
});

it('in the measuring dungeon the grids are built as the measure builds them', () => {
  held(measuringDungeon(), [entry(CHARACTERS, 'goblin-skirmisher'), WARRIOR]);
});

const KIND = entry(DUNGEONS, 'catacombs');

const heldIn = (seed: number, bodies: readonly Body[]) =>
  held(generate(seed, KIND, Object.values(TEMPLATES)).room, bodies);

it.each([0, 1, 2, 3, 4, 5, 6, 7, 8, 9])(
  'in the dungeon of seed %i the grid of the Warrior is built as the measure builds it',
  (seed) => {
    const built = heldIn(seed, [WARRIOR]);

    expect(built.extra).toBeGreaterThan(1000);
    expect(built.links).toBeGreaterThan(10_000);
  },
);

it('in the dungeon of seed 10 the grids of all radii are built as the measure builds them', () => {
  heldIn(10, Object.values(CHARACTERS));
});
