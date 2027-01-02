import type { Room, RoomBox } from '@mastema/contracts';
import type { Point } from '@mastema/sim';
import { describe, expect, it } from 'vitest';

import { entry, LIGHT_SOURCES, PIECES, ROOMS, BURNABLES } from '../src/content';
import { boxesOf } from '../src/world/pieces';
import { capGeometry } from '../src/scene/cap';
import { type LightLook, lookOf, LYING, SPARE_FIRE } from '../src/scene/light-looks';
import { raised } from './rooms';

const lights = Object.values(ROOMS).flatMap((room) =>
  room.lights.map((light) => ({
    room: room.id,
    light,
    source: entry(LIGHT_SOURCES, light.source),
    look: lookOf(light, entry(LIGHT_SOURCES, light.source), boxesOf(room, PIECES, BURNABLES)),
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
      expect(look.embers !== null).toBe(source.drawnAs === 'flame');
    },
  );

  it.each(lights)('keeps its light within its flame: $light.source in $room', ({ look }) => {
    for (const { at, height } of look.tongues.slice(0, 1)) {
      expect(Math.abs(at.y)).toBeLessThan(height / 2);
      expect([at.x, at.z]).toEqual([0, 0]);
    }
  });

  it('draws a spare fire with the flames of a brazier, nothing that holds them, and lower embers', () => {
    const { look } = lookAt('brazier');

    expect(SPARE_FIRE.tongues).toEqual(look.tongues);
    expect(SPARE_FIRE.pieces).toEqual([]);
    expect(SPARE_FIRE.embers?.count).toBe(look.embers?.count);
    expect(SPARE_FIRE.embers?.space.to).toBeLessThan(look.embers?.space.to ?? 0);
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

  it('is light alone for a shaft, which lands on the floor that it aims at', () => {
    expect(rounded(lookAt('shaft').look)).toEqual({
      yaw: 0,
      pieces: [],
      tongues: [],
      embers: null,
      pivot: null,
      lands: { x: 0.2, y: -6.5, z: 0.2 },
    });
  });

  // One of the catacomb aims at a thing, and its beam goes on to the floor all the same.
  it('lands on a floor of its room wherever a shaft falls, and nothing else lands', () => {
    for (const { light, look } of lights) {
      if (light.source === 'shaft')
        expect(light.position.y + (look.lands?.y ?? 0)).toBeCloseTo(0, 9);
      else expect(look.lands).toBeNull();
    }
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
  /** A floor at height 0, wide enough for all of the light-kinds room. */
  const FLOOR: RoomBox = {
    stone: 'floor',
    centre: { x: 0, y: -0.15, z: 0 },
    size: { x: 40, y: 0.3, z: 40 },
  };
  /** A light of the light-kinds room, moved, over that floor and these boxes. */
  const moved = (source: string, to: Partial<Point>, boxes: readonly RoomBox[]) => {
    const light = entry(ROOMS, 'light-kinds').lights.find((one) => one.source === source);
    if (!light) throw new Error(`light-kinds has no ${source}`);
    const position = { ...light.position, ...to };
    const look = lookOf({ ...light, position }, entry(LIGHT_SOURCES, source), [FLOOR, ...boxes]);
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
    for (const { at } of held.look.pieces) {
      // The coals lie in the top of the holder.
      expect(Math.abs(held.height + at.y - top)).toBeLessThanOrEqual(0.1);
    }
    // They rise out of it as a heap.
    const highest = Math.max(...held.look.pieces.map(({ at, size }) => at.y + size.y / 2));
    expect(held.height + highest).toBeGreaterThan(top + 0.05);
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

  it('hangs a lantern on a chain that reaches what is straight over it', () => {
    const position = { x: 0, y: 1.9, z: 0 };
    const beam: RoomBox = {
      stone: 'none',
      centre: { x: 0, y: 2.5, z: 0 },
      size: { x: 3, y: 0.26, z: 0.3 },
    };
    const own = entry(ROOMS, 'mine').lights.find(({ source }) => source === 'lantern');
    if (!own) throw new Error('The mine has no lantern');
    const hung = (boxes: readonly RoomBox[]) =>
      lookOf({ ...own, position }, entry(LIGHT_SOURCES, 'lantern'), boxes);
    const tops = hung([beam]).pieces.map(({ at, size }) => position.y + at.y + size.y / 2);

    expect(Math.max(...tops)).toBeCloseTo(beam.centre.y - beam.size.y / 2);
    expect(() => hung([])).toThrow('something to hang from');
  });

  it('says of the lantern alone that it hangs, so that it fades with what holds it', () => {
    const hanging = new Set(lights.filter(({ look }) => look.hung).map(({ source }) => source.id));

    expect([...hanging]).toEqual(['lantern']);
  });

  // Boxes alone are solid. A stair, say, is only drawn, and nothing can stand on it. A lantern hangs.
  it.each(
    lights.filter(
      ({ light: { mount }, look, source }) =>
        mount !== 'wall' && mount !== 'hand' && source.id !== 'lantern' && look.pieces.length > 0,
    ),
  )('stands on something solid: $light.source at $light.position in $room', (one) => {
    const boxes = boxesOf(entry(ROOMS, one.room), PIECES, BURNABLES);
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

  /** A dais of 0.75 m on the floor, broad enough to stand on. */
  const DAIS: RoomBox = {
    stone: 'none',
    centre: { x: 0, y: 0.35, z: 0 },
    size: { x: 2, y: 0.8, z: 2 },
  };

  it.each(['brazier', 'pyre'])('stands a whole %s on a raised floor', (kind) => {
    const { height } = moved(kind, {}, []);
    const onFloor = moved(kind, { x: 0, z: 0 }, []).look;
    const onDais = moved(kind, { x: 0, y: height + 0.75, z: 0 }, [DAIS]).look;

    expect(rounded(onDais)).toEqual(rounded(onFloor));
  });

  it('seats a fire on the piece that holds it, on a raised floor as on the floor', () => {
    const onFloor = moved('brazier', { x: 0, y: 1.6, z: 0 }, [boxAt(0, 0, 0.7, 1)]).look;
    const onDais = moved('brazier', { x: 0, y: 2.35, z: 0 }, [DAIS, boxAt(0, 0, 1.45, 1)]).look;

    expect(rounded(onDais)).toEqual(rounded(onFloor));
  });

  // They are drawn over whatever is behind them, so one that rose through a floor would be seen on it.
  it.each([
    ['brazier', 'none', 1.7],
    ['torch', 'wall', 1.9],
  ] as const)('ends the embers of a %s under the floor of a room over it', (source, mount, y) => {
    const { light } = moved('rune', {}, []);
    const wall = boxAt(-0.6, 0, 2.65, 1);
    const above = (x: number): RoomBox => ({
      stone: 'floor',
      centre: { x, y: 2.85, z: 0 },
      size: { x: 4, y: 0.3, z: 4 },
    });
    const topUnder = (...boxes: RoomBox[]): number =>
      y +
      (lookOf({ ...light, mount, position: { x: 0, y, z: 0 } }, entry(LIGHT_SOURCES, source), [
        FLOOR,
        wall,
        ...boxes,
      ]).embers?.space.to ?? NaN);

    expect(topUnder()).toBeGreaterThan(3);
    expect(topUnder(above(0))).toBeCloseTo(2.7);
    // Over a part of where they fly, and beside it.
    expect(topUnder(above(2.1))).toBeCloseTo(2.7);
    expect(topUnder(above(4))).toBe(topUnder());
  });

  it('lays a rune flat by its height over what is under it', () => {
    const onFloor = moved('rune', { x: 0, y: 0.15, z: 0 }, []).look;
    const onDais = moved('rune', { x: 0, y: 0.9, z: 0 }, [DAIS]).look;

    expect(rounded(onDais)).toEqual(rounded(onFloor));
  });

  it.each([
    ['torch', 'stand'],
    ['brazier', 'none'],
    ['pyre', 'none'],
    ['fungus', 'none'],
    ['rune', 'none'],
  ] as const)('refuses a %s with nothing under it', (source, mount) => {
    const { light } = moved('rune', {}, []);
    const lone = { ...light, mount, position: { x: 0, y: 3, z: 0 } };

    expect(() => lookOf(lone, entry(LIGHT_SOURCES, source), [])).toThrow('floor under it');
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

  it('cuts a rune on a wall into a dark stone, which glows only in the lines of the sign', () => {
    const { light } = moved('rune', {}, []);
    const { pieces } = lookOf(
      { ...light, mount: 'wall', position: { x: 0, y: 3, z: 0 } },
      entry(LIGHT_SOURCES, 'rune'),
      [boxAt(-0.6, 0, 4, 1)],
    );
    const [slab, ...sign] = pieces;

    expect(slab).toMatchObject({ stuff: 'slate', glow: 0 });
    // It lies nearly flush with the wall, which ends 0.1 m behind the light.
    expect((slab?.at.z ?? 0) + (slab?.size.z ?? 0) / 2).toBeLessThan(-0.1 + 0.03);
    expect(sign.some(({ glow }) => glow > 0)).toBe(true);
    for (const { glow, size } of sign) if (glow > 0) expect(size.y).toBeLessThan(0.03);
  });

  it.each([
    ['torch', 'charred'],
    ['brazier', 'ash'],
    ['pyre', 'ash'],
  ])('shows a %s that is out as %s', (kind, dead) => {
    const { pieces } = lookAt(kind).look;

    expect(pieces.some(({ out }) => out === dead)).toBe(true);
    // What glows in a fire is dead when it is out.
    for (const { glow, out } of pieces) if (glow > 0) expect(out).toBe(dead);
  });

  it('throws its embers up over the flame, not beside it', () => {
    for (const { look } of lights) {
      const [flame] = look.tongues;
      if (!flame || !look.embers) continue;
      const { radius, from, to } = look.embers.space;
      expect(radius).toBeGreaterThan(flame.width / 2);
      expect(radius).toBeLessThan(2 * flame.height);
      expect(from).toBeLessThan(flame.at.y + flame.height / 2);
      expect(to).toBeGreaterThan(flame.at.y + flame.height / 2);
    }
  });
});

/** A look with its numbers rounded, for a room that is moved adds up to other last bits. */
const rounded = (look: LightLook): unknown =>
  JSON.parse(
    JSON.stringify(look, (_, value: unknown) =>
      typeof value === 'number' ? Math.round(value * 1e6) / 1e6 : value,
    ),
  ) as unknown;

/** The looks of a room's lights, in their order. */
function looksOf(room: Room): unknown[] {
  const boxes = boxesOf(room, PIECES, BURNABLES);
  return room.lights.map((light) =>
    rounded(lookOf(light, entry(LIGHT_SOURCES, light.source), boxes)),
  );
}

describe.each([6, -3])('a room moved %i m up', (by) => {
  it.each(Object.values(ROOMS).map(({ id }) => id))('has the same looks in %s', (id) => {
    const room = entry(ROOMS, id);

    expect(looksOf(raised(room, by))).toEqual(looksOf(room));
  });

  // What the rooms of content may not hold, on the lowest and the highest that it counts.
  it('has the same looks at the height where a rune still stands', () => {
    const kinds = entry(ROOMS, 'light-kinds');
    const low: Room = {
      ...kinds,
      lights: kinds.lights
        .filter(({ source }) => source === 'rune')
        .map((light) => ({ ...light, position: { ...light.position, y: 0.3 } })),
    };

    expect(looksOf(raised(low, by))).toEqual(looksOf(low));
  });
});

describe('the rooms that are moved', () => {
  it('have a light of every mount, and a fire that a piece holds', () => {
    expect(new Set(lights.map(({ light }) => light.mount))).toEqual(
      new Set(['stand', 'wall', 'hand', 'none']),
    );
    // A held fire draws no iron.
    const held = lights.filter(
      ({ light, look }) =>
        light.source === 'brazier' && look.pieces.every(({ stuff }) => stuff !== 'iron'),
    );
    expect(held.length).toBeGreaterThan(0);
  });
});

describe('a torch that was let fall', () => {
  const torch = lights.find(({ light }) => light.source === 'torch');
  if (!torch) throw new Error('There is no torch');
  const { pieces, pivot } = lookOf({ ...torch.light, mount: 'hand' }, torch.source, []);

  /** The lowest point of the torch over the floor, with its light at a height and leaning so far. */
  function lowest(height: number, degrees: number): number {
    const lean = (degrees * Math.PI) / 180;
    return Math.min(
      ...pieces.map(({ at, size }) => {
        const middle = (pivot ?? 0) + Math.cos(lean) * (at.y - (pivot ?? 0));
        return height + middle - (Math.cos(lean) * size.y + Math.sin(lean) * size.x) / 2;
      }),
    );
  }

  it('lies on the floor and does not reach through it', () => {
    // 0.3 m is where the simulation leaves the light of one who has fallen (docs/design/light.md).
    expect(lowest(0.3, LYING)).toBeGreaterThan(-0.02);
    expect(lowest(0.3, LYING)).toBeLessThan(0.05);
  });

  it('is upright in the hand', () => {
    expect(lowest(1.5, 0)).toBeCloseTo(1.5 - 0.47, 9);
  });

  it('does not turn in a holder', () => {
    for (const { light, look } of lights) if (light.mount !== 'hand') expect(look.pivot).toBeNull();
  });
});

describe('the cap of a mushroom', () => {
  const { positions, normals, glows, indices } = capGeometry();

  it('is 1 m wide, round and looks outwards', () => {
    expect(Math.max(...positions)).toBeCloseTo(0.5, 1);
    for (let i = 0; i < glows.length; i++) {
      const [x = 0, , z = 0] = positions.slice(3 * i, 3 * i + 3);
      const [nx = 0, ny = 0, nz = 0] = normals.slice(3 * i, 3 * i + 3);
      expect(Math.hypot(nx, ny, nz)).toBeCloseTo(1, 9);
      // Under the cap the gills face down, and its rim and its top face away from the stalk.
      if (ny >= 0) expect(nx * x + nz * z).toBeGreaterThanOrEqual(-1e-9);
    }
    expect(Math.max(...indices)).toBe(glows.length - 1);
  });

  it('glows from below, so that its top is no flat disc', () => {
    const glowAt = (up: (y: number) => boolean): number[] =>
      glows.filter((_, i) => up(positions[3 * i + 1] ?? 0));

    expect(Math.min(...glowAt((y) => y < 0))).toBeGreaterThan(
      3 * Math.max(...glowAt((y) => y > 0.3)),
    );
  });
});
