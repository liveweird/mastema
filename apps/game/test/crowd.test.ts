// The figures that the benchmark puts into a fight (`crowd=`), so that it can be timed with more
// than content/fights holds.
import { FakeWorld } from '@mastema/sim/testing';
import { describe, expect, it } from 'vitest';

import { BURNABLES, CHARACTERS, entry, FIGHTS, PIECES, ROOMS } from '../src/content';
import { crowdOf } from '../src/debug/crowd';
import { createFight, roomOf } from '../src/duel';
import { boxesOf } from '../src/world/pieces';

const EIGHT = 8;

const roomOfFight = (id: string) => roomOf(entry(FIGHTS, id));
const crowded = (id: string, figures: number) => {
  const room = roomOfFight(id);
  return crowdOf(room, figures, boxesOf(room, PIECES, BURNABLES));
};

describe('a crowd', () => {
  it('fills a fight up with its enemies, each in turn', () => {
    const fight = roomOfFight('skirmisher-and-archer');
    const room = crowded('skirmisher-and-archer', EIGHT);
    const [, first, second] = fight.spawns;

    expect(room.spawns).toHaveLength(EIGHT);
    expect(room.spawns.slice(0, 3)).toEqual(fight.spawns);
    const added = room.spawns.slice(3);
    expect(added.map(({ character }) => character)).toEqual(
      [first, second, first, second, first].map((spawn) => spawn?.character),
    );
    for (const { control, personality, character } of added) {
      expect(control).toBe('brain');
      expect(personality).toBe(character);
    }
  });

  it('changes nothing else of the room', () => {
    const room = crowded('three-skirmishers', EIGHT);

    expect({ ...room, spawns: [] }).toEqual({ ...roomOfFight('three-skirmishers'), spawns: [] });
  });

  // Sixty spread over their room, up to its walls and piers.
  it.each([
    ...Object.keys(FIGHTS).map((id) => [id, EIGHT] as const),
    ['three-skirmishers', 60] as const,
  ])('starts the figures of %s, %i of them, clear of walls and of each other', (id, figures) => {
    const room = crowded(id, figures);
    const boxes = boxesOf(room, PIECES, BURNABLES);

    expect(room.spawns.length).toBeGreaterThanOrEqual(figures);
    // It throws when a body would start in a box or in another.
    expect(() => createFight(room, 1, new FakeWorld(boxes))).not.toThrow();
    const added = room.spawns.slice(roomOfFight(id).spawns.length);
    for (const spawn of added) {
      const { x, y, z } = spawn.position;
      for (const other of room.spawns) {
        if (other === spawn) continue;
        const apart = Math.hypot(other.position.x - x, other.position.z - z);
        expect(apart).toBeGreaterThanOrEqual(1);
      }
      // No box that rises from the floor reaches into its body.
      const { radius } = entry(CHARACTERS, spawn.character);
      for (const { centre, size } of boxes) {
        if (centre.y + size.y / 2 <= y + 0.01) continue;
        const gap = Math.hypot(
          Math.max(0, Math.abs(x - centre.x) - size.x / 2),
          Math.max(0, Math.abs(z - centre.z) - size.z / 2),
        );
        expect(gap).toBeGreaterThanOrEqual(radius);
      }
      // A floor lies under it, with its top where it stands.
      const floor = boxes.some(
        ({ centre, size }) =>
          Math.abs(centre.y + size.y / 2 - y) < 0.01 &&
          Math.abs(x - centre.x) <= size.x / 2 &&
          Math.abs(z - centre.z) <= size.z / 2,
      );
      expect(floor).toBe(true);
    }
  });

  it('leaves a fight that already has so many as it is', () => {
    const room = crowded('three-skirmishers', 2);

    expect(room.spawns).toEqual(roomOfFight('three-skirmishers').spawns);
  });

  it('says so when the room cannot hold that many', () => {
    expect(() => crowded('three-skirmishers', 500)).toThrow(/no room for 500 figures/);
  });

  it('adds nothing where there is nobody to copy', () => {
    const room = entry(ROOMS, 'torch-room');
    const alone = { ...room, spawns: room.spawns.filter(({ control }) => control === 'player') };

    expect(crowdOf(alone, EIGHT, boxesOf(alone, PIECES, BURNABLES)).spawns).toEqual(alone.spawns);
  });
});
