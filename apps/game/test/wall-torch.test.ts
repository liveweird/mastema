import { describe, expect, it } from 'vitest';

import { entry, PIECES, ROOMS, BURNABLES } from '../src/content';
import { wallBehind } from '../src/scene/wall';
import { boxesOf } from '../src/world/pieces';
import { raised } from './rooms';

const walled = Object.values(ROOMS).flatMap((room) =>
  room.lights
    .filter(({ mount }) => mount === 'wall')
    .map(({ position }) => [room.id, position, boxesOf(room, PIECES, BURNABLES)] as const),
);

describe('a wall torch', () => {
  it.each(['duel', 'practice'])('is in the %s room', (room) => {
    expect(walled.map(([id]) => id)).toContain(room);
  });

  // The arm that holds it is drawn from the wall: farther than this it would hang in the air.
  it.each(walled)('hangs within half a metre of a wall in %s, at %j', (_id, flame, boxes) => {
    const wall = wallBehind(boxes, flame);

    expect(wall).toBeDefined();
    expect(Math.hypot((wall?.x ?? 99) - flame.x, (wall?.z ?? 99) - flame.z)).toBeLessThanOrEqual(
      0.5,
    );
  });

  it.each([6, -3])('finds the same wall in a room moved %i m up', (by) => {
    for (const [id, flame, boxes] of walled) {
      const moved = boxesOf(raised(entry(ROOMS, id), by), PIECES, BURNABLES);
      const wall = wallBehind(moved, { ...flame, y: flame.y + by });

      expect(wall?.x).toBeCloseTo(wallBehind(boxes, flame)?.x ?? NaN);
      expect(wall?.z).toBeCloseTo(wallBehind(boxes, flame)?.z ?? NaN);
    }
  });

  it('hangs on the wall of a piece as on a wall of the room', () => {
    const room = {
      ...entry(ROOMS, 'torch-room'),
      boxes: [],
      pieces: [{ piece: 'wall-a', position: { x: 0, y: 0, z: 0 }, turn: 0 as const }],
    };

    expect(wallBehind(boxesOf(room, PIECES, BURNABLES), { x: 0.3, y: 2.2, z: 0.9 })).toMatchObject({
      x: 0.3,
      z: 0.5,
    });
  });

  it('hangs on no floor', () => {
    const floor = {
      stone: 'floor',
      centre: { x: 0, y: 2, z: 0 },
      size: { x: 4, y: 1, z: 4 },
    } as const;

    expect(wallBehind([floor], { x: 0, y: 2.2, z: 0 })).toBeUndefined();
  });

  it('finds no wall where there is none', () => {
    expect(
      wallBehind(boxesOf(entry(ROOMS, 'duel'), PIECES, BURNABLES), { x: 0, y: 9, z: 0 }),
    ).toBeUndefined();
  });
});
