// The characters drawn with plain shapes. The picture follows the simulation: nothing about a
// character is decided here.
import type { SimCharacter } from '@mastema/sim';
import * as pc from 'playcanvas';

import type { Duel, Pose } from '../../duel';
import { figureTag } from '../../feel/view';
import { plainMaterial } from '../materials';
import { type Part, partsOf, yawDegrees } from './layout';

function materialOf({ colour, glow }: Part): pc.StandardMaterial {
  const material = plainMaterial(new pc.Color(...colour), 0, 0.25);
  if (glow > 0) {
    // Its own glow: it lights nothing but itself.
    material.emissive = new pc.Color(...colour);
    material.emissiveIntensity = glow;
    material.update();
  }
  return material;
}

/**
 * Adds a figure to the scene. It casts no shadow: the simulation does not count bodies as blocking
 * light, so a shadow would make the floor look darker than it counts as.
 */
function addFigure(app: pc.AppBase, character: SimCharacter): pc.Entity {
  const figure = new pc.Entity(character.stats.id);
  figure.tags.add(figureTag(character.id));
  // The one the player controls glows faintly, for he may start in the dark.
  for (const part of partsOf(character.stats, character.control === 'player')) {
    const entity = new pc.Entity(part.name);
    entity.addComponent('render', {
      type: part.shape,
      material: materialOf(part),
      castShadows: false,
    });
    entity.setLocalPosition(part.at.x, part.at.y, part.at.z);
    entity.setLocalEulerAngles(part.turn.pitch, part.turn.yaw, 0);
    entity.setLocalScale(part.size.x, part.size.y, part.size.z);
    figure.addChild(entity);
  }
  app.root.addChild(figure);
  return figure;
}

/**
 * Builds a figure for each character of the fight. Returns a function that puts them where they are
 * to be drawn, `part` of the way through the last tick. It runs every frame and allocates nothing.
 */
export function buildCharacters(app: pc.AppBase, duel: Duel): (part: number) => void {
  const figures = duel.sim.characters.map((character) => addFigure(app, character));
  const pose: Pose = { x: 0, y: 0, z: 0, facingX: 0, facingZ: 1 };
  return (part) => {
    for (let id = 0; id < figures.length; id++) {
      const figure = figures[id];
      if (!figure) continue;
      duel.poseBetween(id, part, pose);
      figure.setLocalPosition(pose.x, pose.y, pose.z);
      figure.setLocalEulerAngles(0, yawDegrees(pose.facingX, pose.facingZ), 0);
    }
  };
}
