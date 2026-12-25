// The arrows of the fight in the scene: one thin shape for each, made when the fight begins and only
// moved, turned and switched on and off after that. What shows is said in arrows.ts.
import { arrowsIn } from '@mastema/sim';
import * as pc from 'playcanvas';

import type { Switches } from '../debug/picture';
import type { ShownArrow } from '../debug/reports';
import type { Duel } from '../duel';
import { arrowGeometry, createArrowPool, createArrowReader, type DrawnArrow } from './arrows';

export interface ArrowView {
  /** Brings the arrows up to the fight, `part` of the way through its last tick. Every frame. */
  readonly draw: (part: number) => void;
  /** What the last frame has of each arrow of the run, for the debug hook. */
  readonly shown: () => readonly ShownArrow[];
  /**
   * Has `draw` put one arrow under the floor, until the function that it gives is called: call that
   * after the first frame. The engine builds the shader of a material when it first draws with it,
   * which would stall the game as the first arrow is loosed.
   */
  readonly warm: () => () => void;
}

/** Under the floor, in metres. */
const UNSEEN = -1;

function arrowMaterial(): pc.StandardMaterial {
  const material = new pc.StandardMaterial();
  material.diffuseVertexColor = true;
  // A feather is one face, and is seen from both sides.
  material.cull = pc.CULLFACE_NONE;
  material.useMetalness = true;
  material.metalness = 0;
  material.gloss = 0.3;
  material.update();
  return material;
}

function arrowMesh(device: pc.GraphicsDevice): pc.Mesh {
  const { positions, normals, colours, indices } = arrowGeometry();
  const mesh = new pc.Mesh(device);
  mesh.setPositions(positions);
  mesh.setNormals(normals);
  mesh.setColors32(new Uint8Array(colours));
  mesh.setIndices(indices);
  mesh.update(pc.PRIMITIVE_TRIANGLES);
  return mesh;
}

/** `player` is the id of the player's character: it decides what is seen. */
export function buildArrows(
  app: pc.AppBase,
  duel: Duel,
  player: number | undefined,
  isOn: Switches['isOn'],
): ArrowView {
  const read = createArrowReader(duel, player);
  const material = arrowMaterial();
  const pool = createArrowPool(
    () => {
      const entity = new pc.Entity('arrow');
      // A mesh of its own: the engine destroys one with the last entity that shows it.
      const instance = new pc.MeshInstance(arrowMesh(app.graphicsDevice), material);
      entity.addComponent('render', { meshInstances: [instance], castShadows: false });
      entity.enabled = false;
      app.root.addChild(entity);
      return entity;
    },
    (entity) => {
      entity.destroy();
    },
  );
  let all = pool(arrowsIn(duel.sim).length);
  duel.listen({
    restarted: (sim) => {
      all = pool(arrowsIn(sim).length);
    },
  });
  const at: DrawnArrow = { x: 0, y: 0, z: 0, pitch: 0, yaw: 0 };
  let warming = false;
  /** The one that stands under the floor, which is not drawn for all that it is switched on. */
  let unseen: pc.Entity | undefined;

  return {
    draw: (part) => {
      const on = isOn('arrows');
      unseen = undefined;
      for (let place = 0; place < all.length; place++) {
        const entity = all[place];
        if (!entity) continue;
        entity.enabled = on && read(place, part, at);
        if (entity.enabled) {
          entity.setLocalPosition(at.x, at.y, at.z);
          entity.setLocalEulerAngles(at.pitch, at.yaw, 0);
        } else if (warming && place === 0) {
          const near = duel.sim.characters[player ?? 0]?.position;
          entity.enabled = true;
          entity.setLocalPosition(near?.x ?? 0, UNSEEN, near?.z ?? 0);
          unseen = entity;
        }
      }
    },
    shown: () =>
      arrowsIn(duel.sim).map(({ state, position }, place) => {
        const entity = all[place];
        return {
          state,
          drawn: entity?.enabled === true && entity !== unseen,
          position: { x: position.x, y: position.y, z: position.z },
        };
      }),
    warm: () => {
      warming = true;
      return () => {
        warming = false;
      };
    },
  };
}
