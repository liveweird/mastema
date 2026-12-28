// The rule of the lights within sight, against rooms made for it. tests/dungeons.test.ts asks it of
// the dungeons.
import type { Room, RoomLight } from '@mastema/contracts';
import type { Point } from '@mastema/sim';
import { describe, expect, it } from 'vitest';

import { floorShown, SCREEN_UP } from '../src/render/camera';
import { crowded, sights } from './light-rules';

const at = (x: number, y: number, z: number): Point => ({ x, y, z });

const light = (position: Point, source = 'torch', lit = true): RoomLight => ({
  source,
  position,
  lit,
  mount: 'stand',
  towards: null,
  carriedBy: null,
});

/** A room of nothing but its lights: what the rule reads of it. */
const roomOf = (lights: RoomLight[]): Room => ({
  id: 'lights',
  atmosphere: 'plain',
  boxes: [],
  pieces: [],
  lights,
  spawns: [],
  areas: [],
  doorways: [],
  exits: [],
  treasures: [],
  finds: [],
});

const eight = (apart: number, source = 'torch', lit = true): RoomLight[] =>
  Array.from({ length: 8 }, (_, i) => light(at(i * apart, 1.7, 0), source, lit));

const HERE = at(0, 0, 0);

const crowdedIn = (room: Room, marks: readonly Point[]): string[] =>
  crowded(room, sights(room, marks));

describe('the lit lights that cast within sight of a place', () => {
  it('name the place where there are more than 7', () => {
    const [first] = crowdedIn(roomOf(eight(0.5)), [HERE]);

    expect(first).toBe('mark 0 sees lights 0, 1, 2, 3, 4, 5, 6, 7');
  });

  it('pass where the same eight stand 40 m apart', () => {
    expect(crowdedIn(roomOf(eight(40)), [HERE])).toEqual([]);
  });

  it('pass where they are 7', () => {
    expect(crowdedIn(roomOf(eight(0.5).slice(1)), [HERE])).toEqual([]);
  });

  it('are neither the unlit nor those that cast no shadow', () => {
    expect(crowdedIn(roomOf(eight(0.5, 'torch', false)), [HERE])).toEqual([]);
    expect(crowdedIn(roomOf(eight(0.5, 'fungus')), [HERE])).toEqual([]);
  });

  it('are counted from every light too', () => {
    expect(crowdedIn(roomOf(eight(0.5)), [])).toEqual([]);
    expect(crowdedIn(roomOf(eight(0.5)), [at(200, 0, 0)])).toContain(
      'light 3 at 0 m sees lights 0, 1, 2, 3, 4, 5, 6, 7',
    );
  });
});

describe('a light within sight of a place', () => {
  /** How far up the screen the picture shows a floor at the height of the player. */
  const [, , top] = floorShown(16 / 9, 0);
  const shown = (top?.x ?? 0) * SCREEN_UP.x + (top?.z ?? 0) * SCREEN_UP.z;
  /** A torch reaches 10 m and the camera looks 2.5 m ahead at the most. */
  const furthest = shown + 10 + 2.5;
  const upTheScreen = (far: number): RoomLight =>
    light(at(far * SCREEN_UP.x, 1.7, far * SCREEN_UP.z));
  const seen = (room: Room, marks: readonly Point[]): readonly number[] | undefined =>
    sights(room, marks).find(({ name }) => name === 'mark 0')?.casters;

  it('is one whose reach comes to the floor shown, the camera looking ahead as far as it does', () => {
    expect(seen(roomOf([upTheScreen(furthest - 0.1)]), [HERE])).toEqual([0]);
    expect(seen(roomOf([upTheScreen(furthest + 0.1)]), [HERE])).toEqual([]);
  });

  // Who stands by a light stands under its flame.
  it('is asked from every floor that lies under it, and from none over it', () => {
    const named = sights(roomOf([light(at(0, 1.7, 0))]), [HERE, at(9, 3, 9), at(9, -3, 9)])
      .map(({ name }) => name)
      .filter((name) => name.startsWith('light'));

    expect(named).toEqual(['light 0 at 0 m', 'light 0 at -3 m']);
  });

  // The picture shows a floor below further up the screen.
  it('may be further off where the room has a floor below', () => {
    const room = roomOf([upTheScreen(furthest + 3)]);

    expect(seen(room, [HERE])).toEqual([]);
    expect(seen(room, [HERE, at(100, -3, 100)])).toEqual([0]);
  });
});
