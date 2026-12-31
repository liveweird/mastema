import type { RoomArea } from '@mastema/contracts';
import type { Box, Point } from '@mastema/sim';
import * as pc from 'playcanvas';
import { describe, expect, it } from 'vitest';

import { BURNABLES, entry, PIECES, ROOMS } from '../src/content';
import { dungeonOf } from '../src/dungeon';
import {
  addShadowProxies,
  castingBoxes,
  createProxy,
  LIT_LAYERS,
  mergedGeometry,
  PROXIES,
  proxyGeometry,
  proxyMaterial,
} from '../src/scene/shadow-proxies';
import { boxesOf, type SolidBox } from '../src/world/pieces';
import { headlessApp } from './headless';

/** The volume that triangles enclose: less than nothing where they look inwards. */
function volume({ positions, indices }: { positions: ArrayLike<number>; indices: number[] }) {
  const at = (corner = 0): [number, number, number] => [
    positions[corner * 3] ?? NaN,
    positions[corner * 3 + 1] ?? NaN,
    positions[corner * 3 + 2] ?? NaN,
  ];
  let sum = 0;
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = [at(indices[i]), at(indices[i + 1]), at(indices[i + 2])];
    sum +=
      a[0] * (b[1] * c[2] - b[2] * c[1]) +
      a[1] * (b[2] * c[0] - b[0] * c[2]) +
      a[2] * (b[0] * c[1] - b[1] * c[0]);
  }
  return sum / 6;
}

/** A box that a model draws. */
const hidden = (x: number, y: number, z: number, size: Point = { x: 1, y: 1, z: 1 }): SolidBox => ({
  stone: 'none',
  centre: { x, y, z },
  size,
});

/** A room with a light that takes shadows from every layer, and the proxies of these boxes. */
function proxiesOf(boxes: readonly SolidBox[], areas: readonly RoomArea[] = []) {
  const app = headlessApp();
  const merge = addShadowProxies(app, boxes, areas);
  app.root.addComponent('light', { type: 'omni', layers: LIT_LAYERS });
  return { app, merge };
}

/** The bounds of each mesh that casts from the layer of the proxies: what the engine culls by. */
function meshes(app: pc.AppBase): Box[] {
  const casters = app.scene.layers.getLayerById(PROXIES)?.shadowCasters ?? [];
  return casters.map(({ aabb: { center, halfExtents } }) => ({
    centre: { x: center.x, y: center.y, z: center.z },
    size: { x: halfExtents.x * 2, y: halfExtents.y * 2, z: halfExtents.z * 2 },
  }));
}

/** A box as six numbers. */
const numbersOf = ({ centre, size }: Box): number[] => [
  centre.x,
  centre.y,
  centre.z,
  size.x,
  size.y,
  size.z,
];

/**
 * Those of `boxes` that have no box of their own among `others`, to the millimetre: the engine
 * rounds. Each of the others stands for one box only.
 */
function missingFrom(others: readonly Box[], boxes: readonly Box[]): Box[] {
  const left = others.map(numbersOf);
  return boxes.filter((box) => {
    const wanted = numbersOf(box);
    const at = left.findIndex((one) =>
      one.every((n, i) => Math.abs(n - (wanted[i] ?? NaN)) < 1e-3),
    );
    if (at >= 0) left.splice(at, 1);
    return at < 0;
  });
}

/** Holds that these are the same boxes, in any order. */
function expectBoxes(found: readonly Box[], expected: readonly Box[]): void {
  expect(found).toHaveLength(expected.length);
  expect(missingFrom(found, expected)).toEqual([]);
}

/** The box that holds all of these. */
function around(...boxes: readonly Box[]): Box {
  const along = (axis: 'x' | 'y' | 'z') => {
    const low = Math.min(...boxes.map(({ centre, size }) => centre[axis] - size[axis] / 2));
    const high = Math.max(...boxes.map(({ centre, size }) => centre[axis] + size[axis] / 2));
    return { centre: (low + high) / 2, size: high - low };
  };
  const [x, y, z] = [along('x'), along('y'), along('z')];
  return {
    centre: { x: x.centre, y: y.centre, z: z.centre },
    size: { x: x.size, y: y.size, z: z.size },
  };
}

describe('the proxy of a box', () => {
  it('that its model does not fill is the box, whose faces look outwards', () => {
    const barrel: Point = { x: 1.8, y: 2, z: 1.8 };

    expect(volume(proxyGeometry(barrel, false))).toBeCloseTo(1.8 * 2 * 1.8, 9);
  });

  it('that its model fills has a core 15 cm inside it, whose faces look inwards', () => {
    const wall: Point = { x: 2, y: 4, z: 1 };

    expect(volume(proxyGeometry(wall, true))).toBeCloseTo(2 * 4 * 1 - 1.7 * 3.7 * 0.7, 9);
  });

  it('can have a core of its own depth along each axis', () => {
    const door: Point = { x: 0.3, y: 3.3, z: 2.1 };
    const inset = { x: 0.14, y: 0.01, z: 0.01 };

    expect(volume(proxyGeometry(door, true, inset))).toBeCloseTo(
      0.3 * 3.3 * 2.1 - 0.02 * 3.28 * 2.08,
      9,
    );
  });

  it('reaches as far as the box and no further', () => {
    const { positions } = proxyGeometry({ x: 2, y: 4, z: 1 }, true);
    const reach = (axis: number): number =>
      Math.max(...positions.filter((_, i) => i % 3 === axis).map(Math.abs));

    expect([reach(0), reach(1), reach(2)]).toEqual([1, 2, 0.5]);
  });
});

describe('the shadow mesh of several boxes', () => {
  // Decimals that 32 bits do not hold, so that the order of the rounding shows.
  const BOXES: readonly SolidBox[] = [
    { ...hidden(37.7, 0.15, -8.1, { x: 0.3, y: 4.3, z: 2.1 }), filled: true },
    hidden(-28.35, 6.2, 5.65, { x: 4.1, y: 0.35, z: 4.1 }),
  ];

  it('has each corner where the graphics card puts that of the box alone, to the last bit', () => {
    const app = headlessApp();
    const material = proxyMaterial();
    /** Each corner of a proxy and the place it stands at, as the engine holds the two. */
    const parts = BOXES.flatMap((box) => {
      const proxy = createProxy(app.graphicsDevice, material, box);
      app.root.addChild(proxy);
      const held: number[] = [];
      proxy.render?.meshInstances[0]?.mesh?.getPositions(held);
      const { data } = proxy.getWorldTransform();
      return held.map((corner, i) => [corner, data[12 + (i % 3)] ?? NaN] as const);
    });
    // The graphics card adds the two, and rounds once.
    const there = parts.map(([corner, place]) => Math.fround(corner + place));

    const { positions } = mergedGeometry(BOXES);

    expect([...positions]).toEqual(there);
    // The sample tells: added up before the engine rounds them, some corners come out otherwise.
    const early = BOXES.flatMap(({ centre, size, filled = false }) =>
      proxyGeometry(size, filled).positions.map((corner, i) =>
        Math.fround(corner + ([centre.x, centre.y, centre.z][i % 3] ?? NaN)),
      ),
    );
    expect(early).not.toEqual(there);
  });

  it('encloses what the proxies of its boxes enclose, and says where each begins', () => {
    const merged = mergedGeometry(BOXES);
    const alone = BOXES.map(({ size, filled = false }) => volume(proxyGeometry(size, filled)));

    expect(volume(merged)).toBeCloseTo((alone[0] ?? NaN) + (alone[1] ?? NaN), 3);
    // Outer corners and a core, then outer corners alone.
    expect(merged.starts).toEqual([0, 16]);
    expect(merged.positions).toHaveLength((16 + 8) * 3);
  });
});

/** Two areas side by side, each 6 m wide and 4 m high and deep. */
const AREAS: readonly RoomArea[] = [
  { centre: { x: 3, y: 2, z: 2 }, size: { x: 6, y: 4, z: 4 } },
  { centre: { x: 9, y: 2, z: 2 }, size: { x: 6, y: 4, z: 4 } },
];

describe('the proxies of a room', () => {
  it('cast from one mesh for each area, which reaches as far as its boxes', () => {
    const [first, second, third] = [hidden(1, 1, 1), hidden(5, 2, 3), hidden(7, 1, 1)];

    const { app } = proxiesOf([first, third, second], AREAS);

    // In one square of 8 m, yet of two areas.
    expectBoxes(meshes(app), [around(first, second), third]);
  });

  it('go by their square of 8 m in no area, and in a room without areas', () => {
    const here = [hidden(1, 9, 1), hidden(7, 9, 7)];
    const beyond = [hidden(9, 9, 1)];
    const before = [hidden(-1, 9, 1)];
    const aside = [hidden(1, 9, -1)];
    const all = [...here, ...beyond, ...before, ...aside];
    const expected = [here, beyond, before, aside].map((group) => around(...group));

    expectBoxes(meshes(proxiesOf(all).app), expected);
    // Over both areas, so in neither.
    expectBoxes(meshes(proxiesOf(all, AREAS).app), expected);
  });

  it('are of the boxes that a model draws: one of stone casts by itself', () => {
    const stone: SolidBox = { ...hidden(3, 1, 1), stone: 'wall' };

    const { app } = proxiesOf([hidden(1, 1, 1), stone]);

    expectBoxes(meshes(app), [hidden(1, 1, 1)]);
    expectBoxes(castingBoxes(app), [hidden(1, 1, 1)]);
  });

  const catacomb = entry(ROOMS, 'catacomb');
  it.each([
    ['the catacomb', catacomb],
    ['the dungeon with the most boxes', dungeonOf(886).room],
  ])('give back every box of %s, together and each by itself', (_, room) => {
    const boxes = boxesOf(room, PIECES, BURNABLES).filter(({ stone }) => stone === 'none');
    const { app, merge } = proxiesOf(boxesOf(room, PIECES, BURNABLES), room.areas);
    const together = meshes(app).length;

    expectBoxes(castingBoxes(app), boxes);
    expect(together).toBeLessThan(boxes.length / 4);

    merge(false);
    expect(meshes(app)).toHaveLength(boxes.length);
    expectBoxes(meshes(app), boxes);
    expectBoxes(castingBoxes(app), boxes);

    merge(true);
    expect(meshes(app)).toHaveLength(together);
    expectBoxes(castingBoxes(app), boxes);
  });

  it('make a proxy for each box only when first asked for, and once', () => {
    const { app, merge } = proxiesOf([hidden(1, 1, 1), hidden(2, 1, 1), hidden(3, 1, 1)]);
    const made = () => app.root.findComponents('render').length;
    expect(made()).toBe(1);

    merge(false);
    merge(true);
    merge(false);

    expect(made()).toBe(4);
  });

  it('cast from one mesh also where it has more corners than 16 bits count', () => {
    // 16 corners each, so 65,600 in one square.
    const boxes = Array.from({ length: 4100 }, (_, i) => ({
      ...hidden(1, 1 + i / 100, 1),
      filled: true,
    }));

    const { app } = proxiesOf(boxes);

    const [instance, ...others] = app.scene.layers.getLayerById(PROXIES)?.shadowCasters ?? [];
    expect(others).toEqual([]);
    const indices: number[] = [];
    instance?.mesh?.getIndices(indices);
    expect(instance?.mesh?.indexBuffer[0]?.format).toBe(pc.INDEXFORMAT_UINT32);
    expect(indices.reduce((most, one) => Math.max(most, one), 0)).toBe(65_599);
    expect(castingBoxes(app)).toHaveLength(4100);
  });

  it('leave no buffer behind when their room is destroyed', () => {
    const app = headlessApp();
    const { buffers } = app.graphicsDevice as unknown as { buffers: Set<unknown> };
    const before = buffers.size;
    const merge = addShadowProxies(app, [hidden(1, 1, 1), hidden(9, 1, 1)], []);
    merge(false);
    expect(buffers.size).toBeGreaterThan(before);

    for (const child of [...app.root.children]) child.destroy();

    expect(buffers.size).toBe(before);
  });
});
