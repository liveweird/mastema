import type { Material, Piece, RoomBox, RoomPiece } from '@mastema/contracts';
import * as pc from 'playcanvas';
import { describe, expect, it } from 'vitest';

import type { Assets } from '../src/assets';
import { entry, MATERIALS, PIECES, ROOMS } from '../src/content';
import { loadSurface } from '../src/render/materials';
import { fadeParts, type Part, placeAt, thingsOfPieces } from '../src/scene/pieces';
import { boxesOf } from '../src/world/pieces';
import { addBoxes } from '../src/scene/boxes';
import { headlessApp } from './headless';

describe('the place of a drawn piece', () => {
  /** One box, off the middle along both axes, so that a wrong turn would show. */
  const corner: Piece = {
    id: 'corner',
    model: 'pieces/corner.glb',
    fades: false,
    boxes: [{ centre: { x: 0.7, y: 0.5, z: 0.2 }, size: { x: 1, y: 1, z: 1 }, filled: false }],
  };

  it.each([0, 90, 180, 270] as const)('is that of its boxes, turned by %i degrees', (turn) => {
    const standing: RoomPiece = { piece: 'corner', position: { x: 3, y: 0.5, z: -4 }, turn };
    const room = { ...entry(ROOMS, 'torch-room'), boxes: [], pieces: [standing] };
    const centre = boxesOf(room, { corner })[0]?.centre;

    const parent = new pc.GraphNode();
    placeAt(parent, standing);
    const drawn = parent.getWorldTransform().transformPoint(new pc.Vec3(0.7, 0.5, 0.2));

    expect(drawn.x).toBeCloseTo(centre?.x ?? NaN, 5);
    expect(drawn.y).toBeCloseTo(centre?.y ?? NaN, 5);
    expect(drawn.z).toBeCloseTo(centre?.z ?? NaN, 5);
  });
});

describe('a piece that fades', () => {
  /** A part that notes each material it is given and each share it is drawn at. */
  function part() {
    const surface = { whole: new pc.StandardMaterial(), dithered: new pc.StandardMaterial() };
    const given: pc.Material[] = [];
    const shares: unknown[] = [];
    let material: pc.Material | null = surface.whole;
    const mesh: Part['mesh'] = {
      get material() {
        return material;
      },
      set material(next) {
        material = next;
        if (next) given.push(next);
      },
      setParameter: (name, value) => {
        expect(name).toBe('material_opacity');
        shares.push(value);
      },
      visible: true,
      castShadows: false,
    };
    return { part: { mesh, surface }, surface, given, shares };
  }

  it('is dithered while a part of it is drawn, and whole again after', () => {
    const { part: one, surface, given, shares } = part();

    for (const share of [1, 0.6, 0.15, 0.15, 0.7, 1, 1]) fadeParts([one], share, true);

    // A new material makes the engine look for shaders, so it comes only with a change.
    expect(given).toEqual([surface.dithered, surface.whole]);
    expect(shares).toEqual([1, 0.6, 0.15, 0.15, 0.7, 1, 1]);
  });
});

describe('a part of which nothing is drawn', () => {
  /** A box as the engine draws it, which casts a shadow or none. */
  function box(castShadows: boolean) {
    headlessApp();
    const entity = new pc.Entity();
    entity.addComponent('render', { type: 'box', castShadows });
    const mesh = entity.render?.meshInstances[0];
    if (!mesh) throw new Error('The engine made no box');
    const surface = { whole: new pc.StandardMaterial(), dithered: new pc.StandardMaterial() };
    return { parts: [{ mesh, surface }], mesh, surface };
  }

  it('is left out of the frame when it casts nothing, and drawn again with the first of it', () => {
    const { parts, mesh } = box(false);

    fadeParts(parts, 0, true);
    expect(mesh.visible).toBe(false);

    fadeParts(parts, 0.01, true);
    expect(mesh.visible).toBe(true);
  });

  // The engine leaves what is not drawn out of the shadows too.
  it('is drawn still when it casts, with its dithered twin, or its shadow would go', () => {
    const { parts, mesh, surface } = box(true);

    fadeParts(parts, 0, true);

    expect(mesh.visible).toBe(true);
    expect(mesh.material).toBe(surface.dithered);
  });

  it.each([false, true])('is drawn still while the switch is off (casts: %s)', (casts) => {
    const { parts, mesh } = box(casts);
    fadeParts(parts, 0, true);

    fadeParts(parts, 0, false);

    expect(mesh.visible).toBe(true);
  });
});

describe('the pieces of a room as things', () => {
  /** A piece as it stands, with a mesh of 1 by 0.2 by 1 m under its place. */
  const drawn = (piece: string, x: number) => {
    const standing: RoomPiece = { piece, position: { x, y: 0, z: 0 }, turn: 0 };
    const place = new pc.Entity();
    place.setLocalPosition(x, 0, 0);
    const body = new pc.Entity();
    body.addComponent('render', { type: 'box' });
    body.setLocalScale(1, 0.2, 1);
    place.addChild(body);
    return { standing, place, setOpacity: () => undefined };
  };
  const room = entry(ROOMS, 'torch-room');

  it('may fade where content says so, each with its boxes where it stands', () => {
    headlessApp();
    const all = [drawn('pier-a', 3), drawn('sarcophagus-a', 6)];

    const [pier, tomb, ...others] = thingsOfPieces(room, all);

    expect(others).toEqual([]);
    expect([pier?.mayHide, tomb?.mayHide]).toEqual([true, false]);
    expect(pier?.setOpacity).toBe(all[0]?.setOpacity);
    expect(pier?.boxes).toHaveLength(entry(PIECES, 'pier-a').boxes.length);
    expect(pier?.boxes[0]?.centre.x).toBe(3);
  });

  it('says of a cobweb, and of nothing else, that it hangs on what it meets', () => {
    headlessApp();

    const things = thingsOfPieces(room, [drawn('cobweb-corner', 3), drawn('bones', 6)]);

    expect(things.map(({ hung }) => hung)).toEqual([true, false]);
    expect(things[0]?.mayHide).toBe(true);
  });

  it('has for one without boxes the box about what is drawn of it', () => {
    headlessApp();

    const [bones] = thingsOfPieces(room, [drawn('bones', 6)]);

    expect(bones?.boxes).toEqual([
      {
        centre: { x: 6, y: expect.closeTo(0, 6) as number, z: 0 },
        size: { x: 1, y: expect.closeTo(0.2, 6) as number, z: 1 },
      },
    ]);
  });
});

describe('the stone boxes of a room as things', () => {
  it('may fade for hiding somebody when they are walls, and a floor may not', () => {
    const box = (stone: RoomBox['stone']): RoomBox => ({
      stone,
      centre: { x: 0, y: 0, z: 0 },
      size: { x: 1, y: 1, z: 1 },
    });

    const [floor, wall, ...others] = addBoxes(
      headlessApp(),
      [box('floor'), box('wall'), box('none')],
      () => new pc.StandardMaterial(),
      () => true,
    );

    expect([floor?.mayHide, wall?.mayHide]).toEqual([false, true]);
    // What is not drawn is no thing.
    expect(others).toEqual([]);
  });

  // A box of stone casts by what is drawn of it.
  it('are drawn even when nothing of them is to be seen', () => {
    const app = headlessApp();
    const stone: RoomBox = {
      stone: 'wall',
      centre: { x: 0, y: 0, z: 0 },
      size: { x: 1, y: 1, z: 1 },
    };
    const [wall] = addBoxes(
      app,
      [stone],
      () => new pc.StandardMaterial(),
      () => true,
    );

    wall?.setOpacity(0);

    const [render] = app.root.findComponents('render');
    expect(render?.meshInstances.map(({ visible }) => visible)).toEqual([true]);
  });
});

describe('a material', () => {
  /** Notes what is asked for, and hands out a stand-in for each texture. */
  function recorder(): { assets: Assets; asked: [path: string, srgb: boolean][] } {
    const asked: [path: string, srgb: boolean][] = [];
    const assets: Assets = {
      model: () => Promise.reject(new Error('A material needs no model')),
      texture: (path, srgb) => {
        asked.push([path, srgb]);
        return Promise.resolve({ path } as unknown as pc.Texture);
      },
    };
    return { assets, asked };
  }

  it('of stone loads its colours as colours, and its numbers as they are', async () => {
    const { assets, asked } = recorder();

    await loadSurface(assets, entry(MATERIALS, 'blocks'));

    expect(asked.sort()).toEqual([
      ['textures/blocks/arm.webp', false],
      ['textures/blocks/colour.webp', true],
      ['textures/blocks/normal.webp', false],
    ]);
  });

  it('of stone puts every texture in the same place, by its span in metres', async () => {
    const stone = { ...entry(MATERIALS, 'blocks'), metres: 1.6 } as Material;

    const { whole } = await loadSurface(recorder().assets, stone);

    for (const map of ['diffuse', 'normal', 'ao', 'gloss', 'metalness'] as const) {
      expect(whole[`${map}MapTiling`].x, map).toBeCloseTo(1 / 1.6);
      expect(whole[`${map}MapTiling`].y, map).toBeCloseTo(1 / 1.6);
      expect(whole[`${map}MapOffset`].x, map).toBe(0);
      expect(whole[`${map}MapOffset`].y, map).toBeCloseTo(1 - 1 / 1.6);
    }
  });

  it.each(Object.values(MATERIALS))('$id can be drawn whole and in part', async (material) => {
    const { whole, dithered } = await loadSurface(recorder().assets, material);

    expect(whole.name).toBe(material.id);
    expect(whole.opacityDither).toBe(pc.DITHER_NONE);
    expect(dithered.opacityDither).not.toBe(pc.DITHER_NONE);
    expect(dithered.diffuseMap).toBe(whole.diffuseMap);
  });
});
