// A surface that gives off light of its own. It needs no canvas, so that tests can make one in Node.
import * as pc from 'playcanvas';

export function glowMaterial(colour: pc.Color, intensity: number): pc.StandardMaterial {
  const material = new pc.StandardMaterial();
  material.diffuse = new pc.Color(0, 0, 0);
  material.emissive = colour;
  material.emissiveIntensity = intensity;
  material.update();
  return material;
}
