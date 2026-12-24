import type { RoomBox } from '@mastema/contracts';
import type { Point } from '@mastema/sim';
import { describe, expect, it } from 'vitest';

import { entry, LIGHT_SOURCES, PIECES, ROOMS } from '../src/content';
import { boxesOf } from '../src/world/pieces';
import { type LightLook, lookOf } from '../src/scene/light-looks';

const lights = Object.values(ROOMS).flatMap((room) =>
  room.lights.map((light) => ({
    room: room.id,
    light,
    source: entry(LIGHT_SOURCES, light.source),
    look: lookOf(light, entry(LIGHT_SOURCES, light.source), boxesOf(room, PIECES)),
  })),
);

function lookAt(source: string): { look: LightLook; position: Point } {
  const found = lights.find(({ room, light }) => room === 'light-kinds' && light.source === source);
  if (!found) throw new Error(`light-kinds has no ${source}`);
  return { look: found.look, position: found.light.position };
}

/** The tallest that a flame is drawn, as a share of its plain height. */
const LEAP = 1.6;

describe('what each light is drawn as', () => {
  it.each(lights)(
    'has flames exactly when it burns: $light.source in $room',
    ({ source, look }) => {
      expect(look.tongues.length > 0).toBe(source.drawnAs === 'flame');
    },
  );

  it.each(lights)('keeps its light within its flame: $light.source in $room', ({ look }) => {
    for (const { at, height } of look.tongues.slice(0, 1)) {
      expect(Math.abs(at.y)).toBeLessThan(height / 2);
      expect([at.x, at.z]).toEqual([0, 0]);
    }
  });

  it.each(['brazier', 'pyre'])('holds the flames of a %s up from the floor', (kind) => {
    const { look, position } = lookAt(kind);
    const foot = Math.min(...look.pieces.map(({ at }) => at.y)) + position.y;
    const feet = look.tongues.map(({ at, height }) => position.y + at.y - height / 2);

    expect(foot).toBeGreaterThan(0);
    expect(foot).toBeLessThan(0.5);
    for (const height of feet) expect(height).toBeGreaterThan(0.2);
  });

  it('burns higher the more there is to burn', () => {
    const height = (kind: string): number =>
      Math.max(...lookAt(kind).look.tongues.map((tongue) => tongue.height));

    expect(height('brazier')).toBeGreaterThan(height('torch'));
    expect(height('pyre')).toBeGreaterThan(height('brazier'));
    // Even when it leaps, it stays about as high as the walls.
    expect(height('pyre') * LEAP).toBeLessThan(2.5);
  });

  it('is light alone for a shaft', () => {
    expect(lookAt('shaft').look).toEqual({ yaw: 0, pieces: [], tongues: [] });
  });

  it.each(['fungus', 'rune'])('glows by itself and stands on the floor: %s', (kind) => {
    const { look, position } = lookAt(kind);

    expect(look.pieces.some(({ glow }) => glow > 0)).toBe(true);
    // Something that does not glow reaches the floor.
    expect(
      look.pieces.some(({ glow, at, size }) => glow === 0 && position.y + at.y - size.y / 2 < 0.02),
    ).toBe(true);
  });

  it('refuses a fire it has no look for', () => {
    const { light, source } = lights[0] ?? {};
    if (!light || !source) throw new Error('There is no light');

    expect(() => lookOf({ ...light, mount: 'none' }, { ...source, id: 'bonfire' }, [])).toThrow(
      'bonfire',
    );
  });

  it('gives a torch in the hand its stick, and no stand', () => {
    const torch = lights.find(({ light }) => light.source === 'torch');
    if (!torch) throw new Error('There is no torch');
    const { pieces } = lookOf({ ...torch.light, mount: 'hand' }, torch.source, []);

    expect(pieces.length).toBe(2);
    expect(Math.min(...pieces.map(({ at }) => at.y))).toBeGreaterThan(-0.5);
  });

  /** Where the foot of each flame is above the floor. */
  const feetOf = ({ look, height }: { look: LightLook; height: number }): number[] =>
    look.tongues.map((tongue) => height + tongue.at.y - tongue.height / 2);
  /** A light of the light-kinds room, moved, over these boxes. */
  const moved = (source: string, to: Partial<Point>, boxes: readonly RoomBox[]) => {
    const light = entry(ROOMS, 'light-kinds').lights.find((one) => one.source === source);
    if (!light) throw new Error(`light-kinds has no ${source}`);
    const position = { ...light.position, ...to };
    const look = lookOf({ ...light, position }, entry(LIGHT_SOURCES, source), boxes);
    return { look, height: position.y, light };
  };

  it.each(['brazier', 'pyre'])(
    'burns taller, from the same coals, when a %s is lit higher',
    (kind) => {
      const low = moved(kind, {}, []);
      const high = moved(kind, { y: low.height + 0.5 }, []);

      for (const [i, foot] of feetOf(high).entries())
        expect(foot).toBeCloseTo(feetOf(low)[i] ?? NaN);
      const tallest = ({ look }: typeof low) =>
        Math.max(...look.tongues.map(({ height }) => height));
      expect(tallest(high) - tallest(low)).toBeCloseTo(0.5);
    },
  );

  /** A box from the floor up to `top`, around a point. */
  const boxAt = (x: number, z: number, top: number, wide: number): RoomBox => ({
    stone: 'none',
    centre: { x, y: top / 2 - 0.05, z },
    size: { x: wide, y: top + 0.1, z: wide },
  });

  it.each(['brazier', 'pyre'])('seats a %s on top of the piece that holds it', (kind) => {
    const top = 0.7;
    const held = moved(kind, { x: 0, y: 1.6, z: 0 }, [boxAt(0, 0, top, 1)]);

    expect(held.look.pieces.length).toBeGreaterThan(0);
    for (const { at, size } of held.look.pieces) {
      // The embers lie in the top of the holder, and rise out of it.
      expect(Math.abs(held.height + at.y - top)).toBeLessThanOrEqual(0.1);
      expect(held.height + at.y + size.y / 2).toBeGreaterThan(top + 0.05);
    }
    for (const foot of feetOf(held)) {
      expect(foot).toBeGreaterThan(top - 0.1);
      expect(foot).toBeLessThan(top + 0.1);
    }
  });

  it.each(['brazier', 'pyre'])('refuses a %s that is lit too low', (kind) => {
    const { height } = moved(kind, {}, []);

    expect(() => moved(kind, { y: height - 0.05 }, [])).toThrow('or higher');
    expect(() => moved(kind, { x: 0, y: 0.8, z: 0 }, [boxAt(0, 0, 0.7, 1)])).toThrow('or higher');
  });

  /** Where each lowest part of a look is, in the room. A part that hangs has something below it. */
  const footings = ({ light: { position }, look: { yaw, pieces } }: (typeof lights)[number]) => {
    const radians = (yaw * Math.PI) / 180;
    const [cos, sin] = [Math.cos(radians), Math.sin(radians)];
    const feet = pieces.map(({ at, size, turn }) => ({
      x: position.x + at.x * cos + at.z * sin,
      y: position.y + at.y - (turn.x === 90 ? size.x : size.y) / 2,
      z: position.z - at.x * sin + at.z * cos,
    }));
    const lowest = Math.min(...feet.map(({ y }) => y));
    return feet.filter(({ y }) => y < lowest + 0.02);
  };

  // Boxes alone are solid. A stair, say, is only drawn, and nothing can stand on it.
  it.each(
    lights.filter(
      ({ light: { mount }, look }) =>
        mount !== 'wall' && mount !== 'hand' && look.pieces.length > 0,
    ),
  )('stands on something solid: $light.source at $light.position in $room', (one) => {
    const boxes = boxesOf(entry(ROOMS, one.room), PIECES);
    for (const { x, y, z } of footings(one)) {
      const under = boxes.filter(
        ({ centre, size }) =>
          Math.abs(x - centre.x) <= size.x / 2 && Math.abs(z - centre.z) <= size.z / 2,
      );
      const tops = under.map(({ centre, size }) => centre.y + size.y / 2);
      // Embers lie up to 0.3 m deep in what holds them.
      const near = tops.filter((top) => y > top - 0.35 && y < top + 0.05);
      expect(near.length, [x, y, z].join()).toBeGreaterThan(0);
    }
  });

  it.each([
    ['brazier', 0.35],
    ['pyre', 0.5],
  ])('keeps a %s within the piece that holds it', (kind, half) => {
    const { look } = moved(kind, { x: 0, y: 1.6, z: 0 }, [boxAt(0, 0, 0.7, 2 * half)]);

    for (const { at, size } of look.pieces) {
      expect(Math.abs(at.x) + size.x / 2).toBeLessThan(half);
      expect(Math.abs(at.z) + size.z / 2).toBeLessThan(half);
    }
    for (const { at, width } of look.tongues) {
      expect(Math.abs(at.x) + width / 2).toBeLessThan(half);
      expect(Math.abs(at.z) + width / 2).toBeLessThan(half);
    }
  });

  it('leaves the bowl of a brazier to a piece that stands under it', () => {
    const at = { x: 0, y: 1.5, z: 0 };
    const iron = (boxes: readonly RoomBox[]) =>
      moved('brazier', at, boxes).look.pieces.filter(({ stuff }) => stuff === 'iron').length;

    expect(iron([])).toBeGreaterThan(3);
    expect(iron([boxAt(0, 0, 1.1, 0.8)])).toBe(0);
  });

  it('grows fungus on the sill under its light, and none beyond the edge', () => {
    const at = { x: 0, y: 1, z: 0 };
    const sill = boxAt(0, -0.5, 0.8, 1);
    const { look } = moved('fungus', at, [sill]);
    const foot = Math.min(...look.pieces.map((piece) => at.y + piece.at.y - piece.size.y / 2));

    expect(foot).toBeCloseTo(0.8);
    expect(look.pieces.length).toBeGreaterThan(3);
    for (const piece of look.pieces) expect(piece.at.z).toBeLessThanOrEqual(0);
  });

  it('lays a rune flat when its light is close to the floor', () => {
    const { look, height } = moved('rune', { y: 0.15 }, []);

    for (const { at, size } of look.pieces) {
      expect(height + at.y).toBeGreaterThan(0);
      expect(height + at.y).toBeLessThan(0.1);
      expect(size.y).toBeLessThan(0.05);
    }
  });

  it('turns a rune on a wall away from it, and sets it into the wall', () => {
    const { light } = moved('rune', {}, []);
    const wall = boxAt(-0.6, 0, 4, 1);
    const look = lookOf(
      { ...light, mount: 'wall', position: { x: 0, y: 3, z: 0 } },
      entry(LIGHT_SOURCES, 'rune'),
      [wall],
    );

    // The front, +z, turned to +x. The wall ends 0.1 m behind the light.
    expect(look.yaw).toBeCloseTo(90);
    const backs = look.pieces.map(({ at, size }) => at.z - size.z / 2);
    expect(Math.min(...backs)).toBeLessThan(-0.1);
    expect(Math.max(...look.pieces.map(({ at }) => at.z))).toBeGreaterThan(-0.1);
  });
});
