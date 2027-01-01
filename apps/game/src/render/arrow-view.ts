// The arrows of the fight in the scene: one thin shape for each, made when the fight begins and only
// moved, turned and switched on and off after that. What shows is said in arrows.ts.
import { arrowsIn } from '@mastema/sim';
import * as pc from 'playcanvas';

import type { Switches } from '../debug/picture';
import type { ShownArrow } from '../debug/reports';
import type { Duel } from '../duel';
import type { Rise } from '../scene/drawn-stone';
import { fadeParts } from '../scene/pieces';
import {
  arrowGeometry,
  arrowLies,
  buildOfArrow,
  createArrowPool,
  createArrowReader,
  type DrawnArrow,
  HEAD_SIZE,
} from './arrows';
import type { Loose } from './loose';
import { dithered, type Surface } from './materials';

export interface ArrowView {
  /** Brings the arrows up to the fight, `part` of the way through its last tick. Every frame. */
  readonly draw: (part: number) => void;
  /** What the last frame has of each arrow of the run, for the debug hook. */
  readonly shown: () => readonly ShownArrow[];
  /**
   * The arrows as loose things, for the cut (loose.ts): the same list until a restart changes their
   * number.
   */
  readonly loose: () => readonly Loose[];
  /** The share of the arrow at this place that is drawn, as the cut has it: its flame goes by it. */
  readonly share: (place: number) => number;
}

/** The shape of one arrow in the scene. */
interface Shape {
  readonly entity: pc.Entity;
  readonly mesh: pc.MeshInstance;
}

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
  rise: Rise,
): ArrowView {
  const read = createArrowReader(duel, player, rise);
  const material = arrowMaterial();
  // Made now, not when one is first cut: nothing is built in a run.
  const surface: Surface = { whole: material, dithered: dithered(material) };
  const pool = createArrowPool<Shape>(
    () => {
      const entity = new pc.Entity('arrow');
      // A mesh of its own: the engine destroys one with the last entity that shows it.
      const mesh = new pc.MeshInstance(arrowMesh(app.graphicsDevice), material);
      entity.addComponent('render', { meshInstances: [mesh], castShadows: false });
      entity.enabled = false;
      app.root.addChild(entity);
      return { entity, mesh };
    },
    ({ entity }) => {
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
  /** By place, for those that the cut has said anything of. */
  const shares: number[] = [];
  const looseOf = ({ mesh }: Shape, place: number): Loose => {
    const parts = [{ mesh, surface }];
    return {
      size: HEAD_SIZE,
      where: (sim, under) => arrowLies(sim, place, under),
      setOpacity: (share) => {
        shares[place] = share;
        fadeParts(parts, share, isOn('skipped'));
      },
    };
  };
  /** The list of loose things, and the shapes that it was made of. */
  let followed: readonly Shape[] | null = null;
  let loose: readonly Loose[] = [];

  return {
    share: (place) => shares[place] ?? 1,
    loose: () => {
      if (followed !== all) {
        followed = all;
        loose = all.map(looseOf);
      }
      return loose;
    },
    draw: (part) => {
      const on = isOn('arrows');
      const arrows = arrowsIn(duel.sim);
      for (let place = 0; place < all.length; place++) {
        const entity = all[place]?.entity;
        if (!entity) continue;
        const { wide, long } = buildOfArrow(arrows[place]?.ammunition ?? '');
        entity.setLocalScale(wide, wide, long);
        entity.enabled = on && read(place, part, at);
        if (entity.enabled) {
          entity.setLocalPosition(at.x, at.y, at.z);
          entity.setLocalEulerAngles(at.pitch, at.yaw, 0);
        }
      }
    },
    shown: () =>
      arrowsIn(duel.sim).map(({ state, position }, place) => {
        const entity = all[place]?.entity;
        return {
          state,
          drawn: entity?.enabled === true,
          position: { x: position.x, y: position.y, z: position.z },
        };
      }),
  };
}
