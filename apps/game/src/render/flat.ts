// Flat shapes that give their own colour: what lies on the floor, and the sparks of a guard.
import * as pc from 'playcanvas';

import type { FlatGeometry } from './markings/geometry';

/**
 * A surface that gives its own colour, lit by nothing and hiding nothing behind it. The mesh says
 * how strong it is at each point, `opacity` how strong it is as a whole, from none at first.
 */
export function unlitMaterial(): pc.StandardMaterial {
  const material = new pc.StandardMaterial();
  material.useLighting = false;
  material.useSkybox = false;
  material.diffuse = new pc.Color(0, 0, 0);
  material.emissive = new pc.Color(0, 0, 0);
  material.opacityVertexColor = true;
  material.opacityVertexColorChannel = 'a';
  material.opacity = 0;
  material.blendType = pc.BLEND_NORMAL;
  material.depthWrite = false;
  material.cull = pc.CULLFACE_NONE;
  material.update();
  return material;
}

/** Lets a flat shape show this strongly, from 0 to 1, if it does not. */
export function setStrength(material: pc.StandardMaterial, strength: number): void {
  if (material.opacity === strength) return;
  material.opacity = strength;
  material.update();
}

export function meshOf(
  device: pc.GraphicsDevice,
  { positions, alphas, indices }: FlatGeometry,
): pc.Mesh {
  const mesh = new pc.Mesh(device);
  mesh.setPositions(positions);
  mesh.setNormals(positions.map((_, i) => (i % 3 === 1 ? 1 : 0)));
  mesh.setColors32(
    new Uint8Array(alphas.flatMap((alpha) => [255, 255, 255, Math.round(alpha * 255)])),
  );
  mesh.setIndices(indices);
  mesh.update(pc.PRIMITIVE_TRIANGLES);
  return mesh;
}
