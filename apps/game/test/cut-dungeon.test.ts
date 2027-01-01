// What the cut leaves standing of a whole dungeon (render/cut.ts, ADR 0012).
import { FakeWorld } from '@mastema/sim/testing';
import { describe, expect, it } from 'vitest';

import { BURNABLES, entry, FEEL, PIECES } from '../src/content';
import { createDuel } from '../src/duel';
import { dungeonOf } from '../src/dungeon';
import { createCut, createPlacing, type Thing } from '../src/render/cut';
import { boxesOf, burnablePiecesOf, worldBoxesOf } from '../src/world/pieces';

const NUMBERS = entry(FEEL, 'standard').view;
const PLAYER = 0;
/**
 * Its start has a chapel up a storey that is cut, and a room beyond it: the shot `dungeon-edges`.
 */
const SEED = 57;

/**
 * The dungeon of a seed with the player at its start, and every box and piece of it as a thing. What
 * has no box of its own, as a floor edge, is taken for a small one at its place: what is drawn of it
 * needs its model.
 */
function atTheStart(seed: number) {
  const { room } = dungeonOf(seed);
  const solid = boxesOf(room, PIECES, BURNABLES);
  const place = createPlacing(room.areas, solid);
  const standing = [
    ...room.boxes.filter(({ stone }) => stone !== 'none').map((box) => [box]),
    ...[...room.pieces, ...burnablePiecesOf(room, BURNABLES)].map((piece) => {
      const boxes = boxesOf({ ...room, boxes: [], pieces: [piece], burnables: [] }, PIECES);
      const small = { centre: piece.position, size: { x: 0.1, y: 0.1, z: 0.1 } };
      return boxes.length > 0 ? boxes : [small];
    }),
  ];
  const things: Thing[] = [
    ...standing.map((boxes) => ({ boxes, door: false })),
    ...room.doorways
      .filter(({ door }) => door !== 'none')
      .map((doorway) => ({ boxes: [doorway], door: true })),
  ].map((part) => ({ ...part, ...place(part.boxes), setOpacity: () => undefined }));
  const { sim } = createDuel({
    room,
    seed: 1,
    world: new FakeWorld(worldBoxesOf(room, PIECES, BURNABLES)),
  });
  const him = sim.characters[PLAYER];
  if (!him) throw new Error('The dungeon has the player');
  return { room, things, sim, him };
}

/**
 * What stands above him and is drawn whole in a room that a doorway joins to one whose things above
 * him are cut: a lit edge that hangs in the dark beside a cut upper room. With `farOn`, what is in a
 * far room is not drawn.
 */
function hanging(farOn: boolean): number {
  const { room, things, sim, him } = atTheStart(SEED);
  const cut = createCut(things, room.areas, room.doorways, NUMBERS);
  const { position, stats } = him;
  const shares = cut(position, {
    tick: 30,
    eyes: { ...position, y: position.y + stats.eyeHeight },
    sim,
    people: [{ ...position, y: position.y + stats.height / 2 }],
    count: 1,
  });
  const above = things.map(({ floor }) => floor >= position.y + NUMBERS.cut.above);
  const cutAreas = new Set(
    things.flatMap(({ area }, i) => (above[i] === true && shares[i] === 0 ? [area] : [])),
  );
  const beside = new Set(
    room.doorways.flatMap(({ between: [one, other] }) => [
      ...(cutAreas.has(one) ? [other] : []),
      ...(cutAreas.has(other) ? [one] : []),
    ]),
  );
  return things.filter(
    ({ area }, i) =>
      above[i] === true && beside.has(area) && shares[i] === 1 && !(farOn && cut.far[i] === 1),
  ).length;
}

describe('beside an upper room that is cut', () => {
  // The cut alone lets them stand: the far rooms are what take them.
  it('hangs nothing once the far rooms are left out', () => {
    expect(hanging(false)).toBeGreaterThan(0);
    expect(hanging(true)).toBe(0);
  });
});
