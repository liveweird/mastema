import type { RoomArea } from '@mastema/contracts';
import * as pc from 'playcanvas';
import { describe, expect, it, vi } from 'vitest';

import { createInstances, type Repeatable } from '../src/scene/instances';
import { fadeParts } from '../src/scene/pieces';
import { headlessApp } from './headless';

/** The meshes and materials of a room, and a way to stand parts of them in it. */
function scene() {
  const app = headlessApp();
  const flag = pc.Mesh.fromGeometry(app.graphicsDevice, new pc.BoxGeometry());
  const pier = pc.Mesh.fromGeometry(app.graphicsDevice, new pc.BoxGeometry());
  const stone = { whole: new pc.StandardMaterial(), dithered: new pc.StandardMaterial() };
  const wood = { whole: new pc.StandardMaterial(), dithered: new pc.StandardMaterial() };
  const part = (x: number, mesh = flag, surface = stone): Repeatable => {
    const entity = new pc.Entity();
    entity.addComponent('render', {
      meshInstances: [new pc.MeshInstance(mesh, surface.whole)],
      castShadows: false,
    });
    entity.setLocalPosition(x, 0, 1);
    app.root.addChild(entity);
    const [drawn] = entity.render?.meshInstances ?? [];
    if (!drawn) throw new Error('The engine made no mesh instance');
    return { mesh: drawn, surface };
  };
  /** The mesh instances that draw several parts at once. */
  const groups = (): pc.MeshInstance[] =>
    app.root
      .findComponents('render')
      .flatMap((each) => each.meshInstances)
      .filter((mesh) => mesh.instancingData !== null);
  return { app, flag, pier, stone, wood, part, groups };
}

/** How far along x each instance of a group stands, in the order that they are drawn in. */
function standAt(group: pc.MeshInstance | undefined): number[] {
  const buffer = group?.instancingData?.vertexBuffer;
  if (!group || !buffer) throw new Error('Nothing is drawn as instances');
  const matrices = new Float32Array(buffer.lock() as ArrayBuffer);
  return Array.from({ length: group.instancingCount }, (_, i) => matrices[i * 16 + 12] ?? NaN);
}

/** From where to where along x the engine takes a group to reach. */
function reachOf(group: pc.MeshInstance | undefined): number[] {
  if (!group) throw new Error('Nothing is drawn as instances');
  const { center, halfExtents } = group.aabb;
  return [center.x - halfExtents.x, center.x + halfExtents.x];
}

const shownOf = (parts: readonly Repeatable[]): boolean[] => parts.map(({ mesh }) => mesh.visible);

describe('parts that repeat', () => {
  it('are one draw for each mesh, material and square of the floor', () => {
    const { app, pier, wood, part, groups } = scene();
    const parts = [part(1), part(3), part(2, pier), part(6, pier), part(4, pier, wood), part(9)];

    createInstances(app, parts, []);

    const [flags, piers, ...others] = groups();
    expect(others).toEqual([]);
    expect([standAt(flags), standAt(piers)]).toEqual([
      [1, 3],
      [2, 6],
    ]);
    expect([flags?.material, flags?.castShadows]).toEqual([parts[0]?.surface.whole, false]);
    // One that has no other like it in its square draws itself, as before.
    expect(shownOf(parts)).toEqual([false, false, false, false, true, true]);
  });

  it('go by the area that they lie in before the square', () => {
    const { app, part, groups } = scene();
    const areas: RoomArea[] = [
      { centre: { x: 1, y: 0, z: 1 }, size: { x: 2, y: 2, z: 2 } },
      { centre: { x: 4, y: 0, z: 1 }, size: { x: 4, y: 2, z: 2 } },
    ];

    createInstances(app, [part(0.5), part(1.5), part(3), part(5)], areas);

    expect(groups().map(standAt)).toEqual([
      [0.5, 1.5],
      [3, 5],
    ]);
  });

  it('have a box about those that the group draws', () => {
    const { app, part, groups } = scene();
    const parts = [part(1), part(3), part(5)];
    const instances = createInstances(app, parts, []);
    expect(reachOf(groups()[0])).toEqual([0.5, 5.5]);

    fadeParts([parts[2] as Repeatable], 0.5, true);
    instances.follow();

    expect(reachOf(groups()[0])).toEqual([0.5, 3.5]);
  });

  it('leave the group while they are drawn in part, and join it again when whole', () => {
    const { app, part, groups } = scene();
    const parts = [part(1), part(3), part(5)];
    const instances = createInstances(app, parts, []);
    const [, middle] = parts as [Repeatable, Repeatable, Repeatable];

    fadeParts([middle], 0.5, true);
    instances.follow();
    expect(standAt(groups()[0])).toEqual([1, 5]);
    expect(shownOf(parts)).toEqual([false, true, false]);
    expect(middle.mesh.material).toBe(middle.surface.dithered);

    // Cut to nothing, it is drawn by neither.
    fadeParts([middle], 0, true);
    instances.follow();
    expect(standAt(groups()[0])).toEqual([1, 5]);
    expect(shownOf(parts)).toEqual([false, false, false]);

    fadeParts([middle], 1, true);
    instances.follow();
    expect(standAt(groups()[0])).toEqual([1, 3, 5]);
    expect(shownOf(parts)).toEqual([false, false, false]);
  });

  it('are not drawn by a group of which none is whole', () => {
    const { app, part, groups } = scene();
    const parts = [part(1), part(3)];
    const instances = createInstances(app, parts, []);

    fadeParts(parts, 0, true);
    instances.follow();

    expect([groups()[0]?.instancingCount, groups()[0]?.visible]).toEqual([0, false]);
  });

  it('are written anew only when one joins or leaves', () => {
    const { app, part } = scene();
    const parts = [part(1), part(3)];
    const instances = createInstances(app, parts, []);
    const written = vi.spyOn(pc.VertexBuffer.prototype, 'unlock');

    fadeParts(parts, 1, true);
    instances.follow();
    expect(written).not.toHaveBeenCalled();
    fadeParts(parts, 0.5, true);
    instances.follow();
    fadeParts(parts, 0.4, true);
    instances.follow();

    // Both have left, so there is nothing to write.
    expect(written).not.toHaveBeenCalled();
    fadeParts(parts.slice(1), 1, true);
    instances.follow();
    instances.follow();
    expect(written).toHaveBeenCalledTimes(1);
    written.mockRestore();
  });

  it('draw themselves while the switch is off', () => {
    const { app, part, groups } = scene();
    const parts = [part(1), part(3), part(5)];
    const instances = createInstances(app, parts, []);
    fadeParts(parts.slice(2), 0.5, true);

    instances.set(false);
    instances.follow();
    expect(shownOf(parts)).toEqual([true, true, true]);
    expect(groups()[0]?.visible).toBe(false);
    // What the build before the run switches on has all the whole ones to build with.
    expect(groups()[0]?.instancingCount).toBe(2);

    // Told its share again, as after a switch of the picture.
    fadeParts(parts.slice(0, 1), 1, true);
    expect(shownOf(parts)).toEqual([true, true, true]);

    instances.set(true);
    instances.follow();
    expect(shownOf(parts)).toEqual([false, false, true]);
    expect(groups()[0]?.visible).toBe(true);
  });
});
