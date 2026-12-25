// The shadows of the characters. The simulation does not count them, so they are an accepted
// difference between the picture and the light level: docs/design/look.md.
import * as pc from 'playcanvas';

import { CARRIERS, FIGURES } from '../../scene/shadow-proxies';

/**
 * Lets the parts of a figure cast shadows, by a copy of each that the lights see and the camera does
 * not. A copy shares the bones and the material of its part, so it moves and fades with it. One who
 * `carries` a light casts none from a light that is carried: its own hangs at its shoulder, and would
 * black out half of the room behind it. Returns a function that says whether it carries one now,
 * which may be asked on every frame.
 */
export function castShadows(
  meshes: readonly pc.MeshInstance[],
  carries: boolean,
): (carries: boolean) => void {
  const layer = (is: boolean): number => (is ? CARRIERS : FIGURES);
  const copies: pc.RenderComponent[] = [];
  let carrying = carries;
  for (const { mesh, material, node } of meshes) {
    if (!mesh || !material) continue;
    const copy = new pc.MeshInstance(mesh, material, node);
    const entity = new pc.Entity('shadow of a figure');
    entity.addComponent('render', {
      meshInstances: [copy],
      castShadows: true,
      layers: [layer(carries)],
    });
    node.addChild(entity);
    // The engine drops the bones of what is not drawn and makes new ones when it comes back. With
    // the same root, the copy gets those of its part each time.
    const root = node instanceof pc.Entity ? node.render?.rootBone : null;
    if (root && entity.render) entity.render.rootBone = root;
    if (entity.render) copies.push(entity.render);
  }
  return (is) => {
    if (is === carrying) return;
    carrying = is;
    for (let i = 0; i < copies.length; i++) {
      const copy = copies[i];
      if (copy) copy.layers = [layer(is)];
    }
  };
}
