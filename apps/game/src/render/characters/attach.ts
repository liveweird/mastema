// Puts simple shapes into the scene: a mesh made of the rings of a look.
import type { Field, Shape } from '@mastema/contracts';
import * as pc from 'playcanvas';

import { skinOf } from './rings';

/** An entity that shows these shapes, in one mesh. Its material is still to be given. */
export function shapesEntity(
  device: pc.GraphicsDevice,
  name: string,
  shapes: readonly Shape[],
  palette: readonly Field[],
): pc.Entity {
  const { positions, normals, uvs, wraps } = skinOf(shapes, palette);
  const mesh = new pc.Mesh(device);
  mesh.setPositions(positions);
  mesh.setNormals(normals);
  mesh.setUvs(0, uvs);
  mesh.setUvs(1, wraps);
  mesh.update(pc.PRIMITIVE_TRIANGLES);
  const entity = new pc.Entity(name);
  entity.addComponent('render', {
    meshInstances: [new pc.MeshInstance(mesh, new pc.StandardMaterial())],
    castShadows: false,
  });
  return entity;
}
