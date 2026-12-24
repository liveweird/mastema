// The sparks as they are drawn: flat stars that face the camera and give their own light. They are
// made once, and shown when a slot of `sparks.ts` has something.
import type { Feel } from '@mastema/contracts';
import * as pc from 'playcanvas';

import { meshOf, setStrength, unlitMaterial } from '../render/flat';
import { starGeometry } from './spark-geometry';
import { SPARK_KINDS, SPARK_SLOTS, type SparkKind, type SparkShown, type Sparks } from './sparks';

/**
 * How far a spark is drawn before its place, towards the camera, in metres. So it shows over the
 * bodies that it is struck between, and a pillar in front of them still hides it.
 */
const BEFORE = 1.2;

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

function paint(material: pc.StandardMaterial, { colour, glow }: Feel['sparks'][SparkKind]): void {
  material.emissive = new pc.Color(...colour);
  material.emissiveIntensity = glow;
  material.update();
}

function addSlot(
  app: pc.AppBase,
  mesh: pc.Mesh,
  numbers: Feel['sparks'][SparkKind],
  kind: SparkKind,
  place: number,
): Slot {
  const material = unlitMaterial();
  // It covers what is behind it rather than adding its light, to show on a body that flashes.
  paint(material, numbers);
  const entity = new pc.Entity(`spark-${kind}`);
  const instance = new pc.MeshInstance(mesh, material);
  entity.addComponent('render', { meshInstances: [instance], castShadows: false });
  entity.enabled = false;
  app.root.addChild(entity);
  return { kind, place, entity, material };
}

export interface SparkView {
  /**
   * Brings the sparks up to the fight, `part` of the way through its last tick. Call it once the
   * camera is where it belongs.
   */
  (part: number): void;
  /** Takes the colours and the glows anew, for they may have been changed. */
  readonly retune: () => void;
}

export function createSparkView(
  app: pc.AppBase,
  camera: pc.Entity,
  numbers: Feel['sparks'],
  sparks: Sparks,
): SparkView {
  const slots = SPARK_KINDS.flatMap((kind) => {
    const { rays, core } = SHAPES[kind];
    const mesh = meshOf(app.graphicsDevice, starGeometry(rays, core));
    return Array.from({ length: SPARK_SLOTS }, (_, place) =>
      addSlot(app, mesh, numbers[kind], kind, place),
    );
  });
  const toCamera = new pc.Vec3();
  const shown: SparkShown = { x: 0, y: 0, z: 0, size: 0, alpha: 0, turn: 0 };
  const draw = (part: number): void => {
    for (let i = 0; i < slots.length; i++) {
      const slot = slots[i];
      if (!slot) continue;
      const { entity, material } = slot;
      entity.enabled = sparks.look(slot.kind, slot.place, part, shown);
      if (!entity.enabled) continue;
      toCamera.copy(camera.getPosition());
      toCamera.x -= shown.x;
      toCamera.y -= shown.y;
      toCamera.z -= shown.z;
      toCamera.normalize().mulScalar(BEFORE);
      entity.setPosition(shown.x + toCamera.x, shown.y + toCamera.y, shown.z + toCamera.z);
      entity.setRotation(camera.getRotation());
      entity.rotateLocal(0, 0, shown.turn);
      entity.setLocalScale(shown.size, shown.size, shown.size);
      setStrength(material, shown.alpha);
    }
  };
  return Object.assign(draw, {
    retune: () => {
      for (const { material, kind } of slots) paint(material, numbers[kind]);
    },
  });
}
