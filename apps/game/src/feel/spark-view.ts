// The sparks as they are drawn: flat stars that face the camera and give their own light. They are
// made once, and shown when a slot of `sparks.ts` has something.
import type { Feel } from '@mastema/contracts';
import * as pc from 'playcanvas';

import { meshOf, unlitMaterial } from '../render/flat';
import { starGeometry } from './spark-geometry';
import { SPARK_KINDS, SPARK_SLOTS, type SparkKind, type SparkShown, type Sparks } from './sparks';

/** The rays and the core of each kind: a parry is a sharp star, a block a dull puff, a break shards. */
const SHAPES: Record<SparkKind, { readonly rays: number; readonly core: number }> = {
  parried: { rays: 8, core: 0.18 },
  blocked: { rays: 6, core: 0.34 },
  guardBroken: { rays: 11, core: 0 },
};

interface Slot {
  readonly kind: SparkKind;
  readonly place: number;
  readonly entity: pc.Entity;
  readonly material: pc.StandardMaterial;
}

function addSlot(
  app: pc.AppBase,
  mesh: pc.Mesh,
  { colour, glow }: Feel['sparks'][SparkKind],
  kind: SparkKind,
  place: number,
): Slot {
  const material = unlitMaterial();
  material.emissive = new pc.Color(...colour);
  material.emissiveIntensity = glow;
  // It covers what is behind it rather than adding its light, to show on a body that flashes, and it
  // shows over the bodies that it is struck between.
  material.depthTest = false;
  material.update();
  const entity = new pc.Entity(`spark-${kind}`);
  const instance = new pc.MeshInstance(mesh, material);
  entity.addComponent('render', { meshInstances: [instance], castShadows: false });
  entity.enabled = false;
  app.root.addChild(entity);
  return { kind, place, entity, material };
}

/**
 * Returns a function that brings the sparks up to the fight, `part` of the way through its last
 * tick. Call it once the camera is where it belongs.
 */
export function createSparkView(
  app: pc.AppBase,
  camera: pc.Entity,
  numbers: Feel['sparks'],
  sparks: Sparks,
): (part: number) => void {
  const slots = SPARK_KINDS.flatMap((kind) => {
    const { rays, core } = SHAPES[kind];
    const mesh = meshOf(app.graphicsDevice, starGeometry(rays, core));
    return Array.from({ length: SPARK_SLOTS }, (_, place) =>
      addSlot(app, mesh, numbers[kind], kind, place),
    );
  });
  const shown: SparkShown = { x: 0, y: 0, z: 0, size: 0, alpha: 0, turn: 0 };
  return (part) => {
    for (let i = 0; i < slots.length; i++) {
      const slot = slots[i];
      if (!slot) continue;
      const { entity, material } = slot;
      entity.enabled = sparks.look(slot.kind, slot.place, part, shown);
      if (!entity.enabled) continue;
      entity.setPosition(shown.x, shown.y, shown.z);
      entity.setRotation(camera.getRotation());
      entity.rotateLocal(0, 0, shown.turn);
      entity.setLocalScale(shown.size, shown.size, shown.size);
      if (Math.abs(material.opacity - shown.alpha) > 0.004) {
        material.opacity = shown.alpha;
        material.update();
      }
    }
  };
}
