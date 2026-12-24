// The edges of the player's sight cone, faint on the floor beside him: they tell why an enemy goes
// out of sight.
import * as pc from 'playcanvas';

import type { Duel, Pose } from '../../duel';
import { yawDegrees } from '../characters/layout';
import { meshOf, setStrength, unlitMaterial } from '../flat';
import { edgesGeometry } from './floor-marks';

const COLOUR = new pc.Color(0.5, 0.45, 0.36);
const STRENGTH = 0.3;
/** From beside his body to 3 m away, in metres. */
const EDGE = { from: 0.7, to: 3, width: 0.1 };
const HEIGHT = 0.014;

/**
 * Returns a function that turns the edges with him, `part` of the way through the last tick, while
 * `isOn` says that they are to be drawn.
 */
export function buildCone(
  app: pc.AppBase,
  duel: Duel,
  player: number,
  isOn: () => boolean,
): (part: number) => void {
  const cone = duel.sim.characters[player]?.stats.sight.cone ?? 0;
  const material = unlitMaterial();
  material.emissive = COLOUR;
  setStrength(material, STRENGTH);
  const mesh = meshOf(app.graphicsDevice, edgesGeometry(cone, EDGE));
  const entity = new pc.Entity('sight cone');
  entity.addComponent('render', {
    meshInstances: [new pc.MeshInstance(mesh, material)],
    castShadows: false,
  });
  app.root.addChild(entity);
  const pose: Pose = { x: 0, y: 0, z: 0, facingX: 0, facingZ: 1 };
  return (part) => {
    // The dead see nothing.
    entity.enabled = isOn() && duel.sim.characters[player]?.dead === false;
    if (!entity.enabled) return;
    duel.poseBetween(player, part, pose);
    entity.setLocalPosition(pose.x, pose.y + HEIGHT, pose.z);
    entity.setLocalEulerAngles(0, yawDegrees(pose.facingX, pose.facingZ), 0);
  };
}
