// The ring under the enemy that the player's shot would hit, flat on the floor: closed when the shot
// is sure, in parts when the scatter could carry it past. It is clear and not scaled by the light, as
// the player's own markings are.
import * as pc from 'playcanvas';

import { meshOf, setStrength, unlitMaterial, type Under } from '../flat';
import { arcsGeometry } from '../view/floor-marks';
import { OWN_WINDUP } from './look';
import type { ShotSight } from './shot-sight';

/** Above the floor, over the line of a draw and under the marks of the unseen, in metres. */
const HEIGHT = 0.035;
/** Of a radius of 1: how wide it is, with its soft sides. */
const WIDE = 0.32;
/** How strongly it shows under one who is wholly drawn. */
const STRENGTH = 0.95;
/** In how many parts, each over how many degrees: the gaps are as wide as the parts. */
const PARTS = { count: 6, arc: 30 };

export interface ShotRingView {
  /** Lays the ring of this sight, or none for one without. */
  draw(sight: ShotSight): void;
}

export function buildShotRing(app: Under): ShotRingView {
  /** Both are made at the load, at a radius of 1, and scaled. */
  const add = (name: string, parts: number, arc: number) => {
    const material = unlitMaterial();
    material.emissive.set(...OWN_WINDUP);
    material.update();
    const entity = new pc.Entity(name);
    const mesh = meshOf(app.graphicsDevice, arcsGeometry(1, WIDE, parts, arc));
    const instance = new pc.MeshInstance(mesh, material);
    entity.addComponent('render', { meshInstances: [instance], castShadows: false });
    entity.enabled = false;
    app.root.addChild(entity);
    return { entity, material };
  };
  const whole = add('shot ring', 1, 360);
  const parted = add('shot ring in parts', PARTS.count, PARTS.arc);

  return {
    draw: (sight) => {
      const ring = sight.ringed && sight.ring.share > 0 ? sight.ring : null;
      whole.entity.enabled = ring?.whole === true;
      parted.entity.enabled = ring?.whole === false;
      if (!ring) return;
      const { entity, material } = ring.whole ? whole : parted;
      entity.setLocalPosition(ring.x, ring.y + HEIGHT, ring.z);
      entity.setLocalScale(ring.radius, 1, ring.radius);
      setStrength(material, STRENGTH * ring.share);
    },
  };
}
