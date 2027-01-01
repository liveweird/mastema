// The rules of the lights of a room, against rooms made for them. tests/dungeons.test.ts asks them
// of the dungeons.
import type { Room, RoomBox, RoomLight } from '@mastema/contracts';
import type { Point } from '@mastema/sim';
import { describe, expect, it } from 'vitest';

import { CAMERAS, entry } from '../src/content';
import { floorShown, SCREEN_UP } from '../src/render/camera';
import { crowded, shiningThrough, sights } from './light-rules';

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
  burnables: [],
  webs: [],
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

  it('are not those in a hand, whose shadow goes by how near it is', () => {
    const held = eight(0.5).map((each, i) => (i === 0 ? { ...each, carriedBy: 0 } : each));

    expect(crowdedIn(roomOf(held), [HERE])).toEqual([]);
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
  const { zoom, lookAhead } = entry(CAMERAS, 'standard');
  const [, , top] = floorShown(16 / 9, 0, zoom.farthest);
  const shown = (top?.x ?? 0) * SCREEN_UP.x + (top?.z ?? 0) * SCREEN_UP.z;
  /** A torch reaches 10 m, and the camera looks ahead at the most from as far off as it goes. */
  const furthest = shown + 10 + lookAhead * zoom.farthest;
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

describe('a light without a shadow that a box hides', () => {
  /** A box from one corner to the other. */
  const box = (stone: RoomBox['stone'], from: Point, to: Point): RoomBox => ({
    stone,
    centre: at((from.x + to.x) / 2, (from.y + to.y) / 2, (from.z + to.z) / 2),
    size: at(to.x - from.x, to.y - from.y, to.z - from.z),
  });
  const area = (from: Point, to: Point): Room['areas'][number] => {
    const { centre, size } = box('none', from, to);
    return { centre, size };
  };
  const roomWith = (
    boxes: RoomBox[],
    areas: Room['areas'],
    position: Point,
    source = 'fungus',
  ): Room => ({ ...roomOf([light(position, source)]), boxes, areas });

  const floor = box('floor', at(-4, -0.3, -4), at(4, 0, 4));
  const own = area(at(-4, -0.3, -4), at(4, 2.7, 4));

  it('is named over a floor with an area under it', () => {
    const under = area(at(-4, -3.3, -4), at(4, -0.3, 4));
    const over = at(0, 0.3, 0);

    expect(shiningThrough(roomWith([floor], [own, under], over))).toEqual(['light 0, a fungus']);
    expect(shiningThrough(roomWith([floor], [own], over))).toEqual([]);
    expect(shiningThrough(roomWith([floor], [], over))).toEqual([]);
  });

  // The floor and the wall of a room that ends at x = 0, both 5 cm past it, as a template's are.
  it('is named 1.1 m from a border with an area behind its wall', () => {
    const boxes = [
      box('floor', at(-4, -0.3, -4), at(0.05, 0, 4)),
      box('wall', at(-0.95, 0, -4), at(0.05, 2.65, 4)),
    ];
    const mine = area(at(-4, -0.3, -4), at(0, 2.7, 4));
    const behind = area(at(0, -0.3, -4), at(4, 2.7, 4));
    const place = at(-1.1, 0.3, 0);

    expect(shiningThrough(roomWith(boxes, [mine, behind], place))).toEqual(['light 0, a fungus']);
    expect(shiningThrough(roomWith(boxes, [mine], place))).toEqual([]);
  });

  // In a dungeon a face lies where sums put it: a point on it may miss the box by its last bits.
  it('counts a point on the face of a wall as inside it, wherever the room lies', () => {
    for (const shift of [0, -32, -2]) {
      const boxes = [
        box('floor', at(shift - 0.05, -0.3, -4), at(shift + 8.05, 0, 4)),
        box('wall', at(shift - 0.05, 0, -4), at(shift + 0.95, 2.65, 4)),
      ];

      expect(shiningThrough(roomWith(boxes, [], at(shift + 1.25, 0.3, 0))), String(shift)).toEqual(
        [],
      );
    }
  });

  it('is none that casts a shadow', () => {
    const under = area(at(-4, -3.3, -4), at(4, -0.3, 4));

    expect(shiningThrough(roomWith([floor], [under], at(0, 0.3, 0), 'torch'))).toEqual([]);
  });

  it('is refused where there is no place to look at', () => {
    expect(() => shiningThrough(roomWith([], [], at(0, 0.3, 0)))).toThrow('no floor');
  });
});
