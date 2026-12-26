// The box about what is drawn of something that has no box of the simulation.
import type { Box } from '@mastema/sim';
import * as pc from 'playcanvas';

/**
 * The box that holds all the meshes under an entity, and `also` these points, where the entity now
 * stands. There is at least one of either.
 */
export function drawnBounds(entity: pc.Entity, also: readonly pc.Vec3[] = []): Box {
  const low = new pc.Vec3(Infinity, Infinity, Infinity);
  const high = new pc.Vec3(-Infinity, -Infinity, -Infinity);
  const take = (from: pc.Vec3, to: pc.Vec3): void => {
    low.set(Math.min(low.x, from.x), Math.min(low.y, from.y), Math.min(low.z, from.z));
    high.set(Math.max(high.x, to.x), Math.max(high.y, to.y), Math.max(high.z, to.z));
  };
  for (const { meshInstances } of entity.findComponents('render')) {
    for (const { aabb } of meshInstances) take(aabb.getMin(), aabb.getMax());
  }
  for (const point of also) take(point, point);
  if (low.x > high.x) throw new Error(`Nothing of '${entity.name}' is drawn`);
  return {
    centre: { x: (low.x + high.x) / 2, y: (low.y + high.y) / 2, z: (low.z + high.z) / 2 },
    size: { x: high.x - low.x, y: high.y - low.y, z: high.z - low.z },
  };
}
