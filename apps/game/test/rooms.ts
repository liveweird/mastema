// Rooms for tests that move everyone themselves.
import type { Room } from '@mastema/contracts';

/** The room with no brain at work in it: nobody does anything but what the test commands. */
export function withoutBrains(room: Room): Room {
  return {
    ...room,
    spawns: room.spawns.map((spawn) => ({ ...spawn, control: 'player' })),
  };
}
