// The characters drawn with plain shapes. The picture follows the simulation: nothing about a
// character is decided here.
import type { SimCharacter } from '@mastema/sim';
import * as pc from 'playcanvas';

import type { Duel, Pose } from '../../duel';
import { figureTag } from '../../feel/view';
import { plainMaterial } from '../materials';
import { type Glowing, light } from './glow';
import { type Part, partsOf, yawDegrees } from './layout';
import { createPosedReader } from './posed';
import { bladeMiddle, createStance, type Stance, stanceOf } from './stance';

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

interface Figure {
  readonly root: pc.Entity;
  /** Everything that leans, about the feet. */
  readonly body: pc.Entity;
  readonly weapon: pc.Entity;
  readonly shield: pc.Entity;
  /** The parts of one that glows. One that does not glow gives nothing away. */
  readonly glowing: readonly Glowing[];
}

/**
 * Adds a figure to the scene. It casts no shadow: the simulation does not count bodies as blocking
 * light, so a shadow would make the floor look darker than it counts as.
 */
function addFigure(app: pc.AppBase, character: SimCharacter): Figure {
  const root = new pc.Entity(character.stats.id);
  root.tags.add(figureTag(character.id));
  const body = new pc.Entity('body');
  root.addChild(body);
  const entities = new Map<Part['name'], pc.Entity>();
  const glowing: Glowing[] = [];
  // The one the player controls glows faintly, for he may start in the dark.
  for (const part of partsOf(character.stats, character.control === 'player')) {
    const entity = new pc.Entity(part.name);
    const material = materialOf(part);
    const { name, glow } = part;
    if (glow > 0)
      glowing.push({ name, material, colour: new pc.Color(...part.colour), glow, dark: 1 });
    entity.addComponent('render', { type: part.shape, material, castShadows: false });
    entity.setLocalPosition(part.at.x, part.at.y, part.at.z);
    entity.setLocalEulerAngles(part.turn.pitch, part.turn.yaw, 0);
    entity.setLocalScale(part.size.x, part.size.y, part.size.z);
    body.addChild(entity);
    entities.set(part.name, entity);
  }
  app.root.addChild(root);
  const weapon = entities.get('weapon');
  const shield = entities.get('shield');
  if (!weapon || !shield) throw new Error('A figure needs a weapon and a shield');
  return { root, body, weapon, shield, glowing };
}

const middle = { x: 0, y: 0, z: 0 };

function hold({ body, weapon, shield }: Figure, character: SimCharacter, stance: Stance): void {
  body.setLocalPosition(0, -stance.sink, 0);
  // A turn about z above 0 tips the head towards −x, which is its right.
  body.setLocalEulerAngles(stance.lean, 0, -stance.roll);
  bladeMiddle(character.stats, stance, middle);
  weapon.setLocalPosition(middle.x, middle.y, middle.z);
  weapon.setLocalEulerAngles(stance.pitch, stance.yaw, 0);
  shield.setLocalPosition(stance.shieldX, stance.shieldY, stance.shieldZ);
  shield.setLocalEulerAngles(stance.shieldPitch, stance.shieldYaw, 0);
}

/**
 * Builds a figure for each character of the fight. Returns a function that puts them where they are
 * to be drawn, `part` of the way through the last tick, holding themselves as they are doing. It
 * runs every frame and allocates nothing that it can avoid.
 */
export function buildShapes(app: pc.AppBase, duel: Duel): (part: number) => void {
  const figures = duel.sim.characters.map((character) => addFigure(app, character));
  const read = createPosedReader(duel);
  const pose: Pose = { x: 0, y: 0, z: 0, facingX: 0, facingZ: 1 };
  const stance = createStance();
  return (part) => {
    for (let id = 0; id < figures.length; id++) {
      const figure = figures[id];
      const character = duel.sim.characters[id];
      if (!figure || !character) continue;
      duel.poseBetween(id, part, pose);
      figure.root.setLocalPosition(pose.x, pose.y, pose.z);
      figure.root.setLocalEulerAngles(0, yawDegrees(pose.facingX, pose.facingZ), 0);
      stanceOf(character.stats, read(id, part), stance);
      hold(figure, character, stance);
      light(figure.glowing, stance);
    }
  };
}
