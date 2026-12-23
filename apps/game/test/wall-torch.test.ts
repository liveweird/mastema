import { describe, expect, it } from 'vitest';

import { entry, ROOMS } from '../src/content';
import { wallBehind } from '../src/scene/wall';

const walled = Object.values(ROOMS).flatMap((room) =>
  room.lights
    .filter(({ mount }) => mount === 'wall')
    .map(({ position }) => [room.id, position, room.boxes] as const),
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

  it('finds no wall where there is none', () => {
    expect(wallBehind(entry(ROOMS, 'duel').boxes, { x: 0, y: 9, z: 0 })).toBeUndefined();
  });
});
