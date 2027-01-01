// The room of fire with flasks lying at the Warrior's feet, and with nobody else in it.
import type { Room } from '@mastema/contracts';

import { entry, ROOMS } from '../src/content';

const OIL = 'oil-flask';

/** With so many flasks, and with his torch `lit` or out. */
export function withFlasks(count: number, { lit = false }: { lit?: boolean } = {}): Room {
  const room = entry(ROOMS, 'fire');
  const [warrior] = room.spawns;
  if (!warrior) throw new Error('The room has no spawn');
  const finds = Array.from({ length: count }, () => ({
    item: OIL,
    position: { ...warrior.position },
    heldBy: null,
  }));
  return {
    ...room,
    spawns: [warrior],
    finds,
    lights: room.lights.map((light, i) => (i === 0 ? { ...light, lit } : light)),
  };
}
