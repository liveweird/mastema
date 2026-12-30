// The edges of the player's sight cone, faint on the floor beside him: they tell why an enemy goes
// out of sight. A wound that narrows his sight draws them in, unless `off=blind`.
import * as pc from 'playcanvas';

import type { Switches } from '../../debug/picture';
import type { Duel, Pose } from '../../duel';
import { createFlatShape, layAt, setStrength, unlitMaterial, type Under } from '../flat';
import { edgesGeometry } from './floor-marks';

const COLOUR = new pc.Color(0.5, 0.45, 0.36);
const STRENGTH = 0.3;
/** From beside his body to 3 m away, in metres. */
const EDGE = { from: 0.7, to: 3, width: 0.1 };
const HEIGHT = 0.014;

/**
 * Returns a function that turns the edges with him, `part` of the way through the last tick, while
 * the switch `cone` is on.
 */
export function buildCone(
  app: Under,
  duel: Duel,
  player: number,
  isOn: Switches['isOn'],
): (part: number) => void {
  const material = unlitMaterial();
  material.emissive = COLOUR;
  setStrength(material, STRENGTH);
  const { entity, reshape } = createFlatShape(app, 'sight cone', material);
  const pose: Pose = { x: 0, y: 0, z: 0, facingX: 0, facingZ: 1 };
  /** The angle that its mesh was made for, in degrees. */
  let made = duel.sim.characters[player]?.base.sight.cone ?? 0;
  reshape(edgesGeometry(made, EDGE));
  return (part) => {
    const who = duel.sim.characters[player];
    // The dead see nothing.
    entity.enabled = isOn('cone') && who?.dead === false;
    if (!who || !entity.enabled) return;
    const degrees = isOn('blind') ? who.stats.sight.cone : who.base.sight.cone;
    if (degrees !== made) {
      made = degrees;
      reshape(edgesGeometry(made, EDGE));
    }
    duel.poseBetween(player, part, pose);
    layAt(entity, pose, HEIGHT);
  };
}
