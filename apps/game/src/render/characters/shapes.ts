// The characters drawn with plain shapes. The picture follows the simulation: nothing about a
// character is decided here.
import type { Character } from '@mastema/contracts';
import type { SimCharacter } from '@mastema/sim';
import * as pc from 'playcanvas';

import { figureTag } from '../../feel/view';
import { plainMaterial } from '../materials';
import type { Figure } from './figures';
import { addEyes, type Glowing } from './glow';
import type { Fight } from './index';
import { eyesOf, type Part, partsOf } from './layout';
import { bladeMiddle, type Stance } from './stance';

/** The plain colours are far lighter than those of the models: this much of a glow looks the same. */
const LIGHTER = 0.35;

function materialOf({ colour, glow }: Part): pc.StandardMaterial {
  const material = plainMaterial(new pc.Color(...colour), 0, 0.25);
  // Its own glow: it lights nothing but itself.
  material.emissive = new pc.Color(...colour);
  material.emissiveIntensity = glow;
  material.update();
  return material;
}

/** The parts that a stance moves. */
interface Held {
  /** Everything that leans, about the feet. */
  readonly body: pc.Entity;
  readonly weapon: pc.Entity;
  readonly shield: pc.Entity;
}

const middle = { x: 0, y: 0, z: 0 };

function hold({ body, weapon, shield }: Held, stats: Character, stance: Stance): void {
  body.setLocalPosition(0, -stance.sink, 0);
  // A turn about z above 0 tips the head towards −x, which is its right.
  body.setLocalEulerAngles(stance.lean, 0, -stance.roll);
  bladeMiddle(stats, stance, middle);
  weapon.setLocalPosition(middle.x, middle.y, middle.z);
  weapon.setLocalEulerAngles(stance.pitch, stance.yaw, 0);
  shield.setLocalPosition(stance.shieldX, stance.shieldY, stance.shieldZ);
  shield.setLocalEulerAngles(stance.shieldPitch, stance.shieldYaw, 0);
}

/**
 * Adds a figure to the scene. Unlike a model it casts no shadow, so a picture with the shapes shows
 * the floor as bright as the simulation counts it.
 */
function addFigure({ app, view, glow, fires }: Fight, character: SimCharacter): Figure {
  const own = character.id === view.player;
  const root = new pc.Entity(character.stats.id);
  root.tags.add(figureTag(character.id));
  const body = new pc.Entity('body');
  root.addChild(body);
  const entities = new Map<Part['name'], pc.Entity>();
  const materials: pc.StandardMaterial[] = [];
  const glowing: Glowing[] = [];
  for (const part of partsOf(character.stats, own ? 'own' : glow * LIGHTER)) {
    const entity = new pc.Entity(part.name);
    const material = materialOf(part);
    materials.push(material);
    const { name } = part;
    if (own) {
      glowing.push({
        name,
        material,
        colour: new pc.Color(...part.colour),
        glow: part.glow,
        dark: 1,
      });
    }
    entity.addComponent('render', { type: part.shape, material, castShadows: false });
    entity.setLocalPosition(part.at.x, part.at.y, part.at.z);
    entity.setLocalEulerAngles(part.turn.pitch, part.turn.yaw, 0);
    entity.setLocalScale(part.size.x, part.size.y, part.size.z);
    body.addChild(entity);
    entities.set(part.name, entity);
  }
  app.root.addChild(root);
  fires.give(character.id, root, character.stats.height);
  const weapon = entities.get('weapon');
  const shield = entities.get('shield');
  if (!weapon || !shield) throw new Error('A figure needs a weapon and a shield');
  const lamps = eyesOf(character.stats);
  const eyes = lamps && addEyes(body, lamps.at, lamps.size, lamps.colour);
  if (eyes) materials.push(eyes.material);
  const held = { body, weapon, shield };
  return {
    root,
    materials,
    glowing,
    eyes,
    hold: (_doing, stance) => {
      hold(held, character.stats, stance);
    },
  };
}

/** Builds a figure for each character of the fight. */
export function buildShapes(fight: Fight): Figure[] {
  return fight.duel.sim.characters.map((character) => addFigure(fight, character));
}
