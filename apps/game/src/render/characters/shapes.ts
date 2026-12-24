// The characters drawn with plain shapes. The picture follows the simulation: nothing about a
// character is decided here.
import {
  type Action,
  actionOf,
  type Attack,
  attackOf,
  type Sim,
  type SimCharacter,
  type Vitals,
  vitalsOf,
} from '@mastema/sim';
import * as pc from 'playcanvas';

import type { Duel, Pose } from '../../duel';
import { figureTag } from '../../feel/view';
import { plainMaterial } from '../materials';
import { type Part, partsOf, yawDegrees } from './layout';
import { bladeMiddle, createStance, glowOf, type Posed, type Stance, stanceOf } from './stance';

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
  /** The weapon's glow of its own, for one that glows. */
  readonly steel: pc.StandardMaterial;
  readonly glow: number;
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
  let steel: pc.StandardMaterial | undefined;
  let glow = 0;
  // The one the player controls glows faintly, for he may start in the dark.
  for (const part of partsOf(character.stats, character.control === 'player')) {
    const entity = new pc.Entity(part.name);
    const material = materialOf(part);
    if (part.name === 'weapon') {
      steel = material;
      glow = part.glow;
    }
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
  if (!weapon || !shield || !steel) throw new Error('A figure needs a weapon and a shield');
  return { root, body, weapon, shield, steel, glow };
}

// Scratch, filled again for each character on each frame.
const action: Action = { kind: 'free', phase: null, skill: null };
const vitals: Vitals = { health: 0, energy: 0, elapsed: 0, left: 0 };
const posed: Posed = {
  kind: 'free',
  skill: null,
  elapsed: 0,
  left: 0,
  windup: 0,
  active: 0,
  recovery: 0,
  fallen: 0,
  part: 1,
};

/** What the character is doing, for its stance. `attack` is room for `attackOf` to write into. */
function readPosed(duel: Duel, id: number, part: number, attack: { last?: Attack }): Posed {
  const sim: Sim = duel.sim;
  actionOf(sim, id, action);
  vitalsOf(sim, id, vitals);
  posed.kind = action.kind;
  posed.skill = action.skill;
  posed.elapsed = vitals.elapsed;
  posed.left = vitals.left;
  posed.part = part;
  const died = duel.diedAt(id);
  posed.fallen = died === null ? 0 : sim.tick - died;
  const now = action.kind === 'attack' ? attackOf(sim, id, attack.last) : null;
  if (now) {
    attack.last = now;
    posed.windup = now.ticks.windup;
    posed.active = now.ticks.active;
    posed.recovery = now.ticks.recovery;
  }
  return posed;
}

const middle = { x: 0, y: 0, z: 0 };

function hold({ body, weapon, shield }: Figure, character: SimCharacter, stance: Stance): void {
  body.setLocalPosition(0, -stance.sink, 0);
  body.setLocalEulerAngles(stance.lean, 0, 0);
  bladeMiddle(character.stats, stance, middle);
  weapon.setLocalPosition(middle.x, middle.y, middle.z);
  weapon.setLocalEulerAngles(stance.pitch, stance.yaw, 0);
  shield.setLocalPosition(stance.shieldX, stance.shieldY, stance.shieldZ);
  shield.setLocalEulerAngles(stance.shieldPitch, stance.shieldYaw, 0);
}

function gleam({ steel, glow }: Figure, share: number): void {
  const wanted = glowOf(glow, share);
  if (Math.abs(steel.emissiveIntensity - wanted) < 0.05) return;
  steel.emissiveIntensity = wanted;
  steel.update();
}

/**
 * Builds a figure for each character of the fight. Returns a function that puts them where they are
 * to be drawn, `part` of the way through the last tick, holding themselves as they are doing. It
 * runs every frame and allocates nothing that it can avoid.
 */
export function buildCharacters(app: pc.AppBase, duel: Duel): (part: number) => void {
  const figures = duel.sim.characters.map((character) => addFigure(app, character));
  const attacks = figures.map((): { last?: Attack } => ({}));
  const pose: Pose = { x: 0, y: 0, z: 0, facingX: 0, facingZ: 1 };
  const stance = createStance();
  return (part) => {
    for (let id = 0; id < figures.length; id++) {
      const figure = figures[id];
      const character = duel.sim.characters[id];
      const attack = attacks[id];
      if (!figure || !character || !attack) continue;
      duel.poseBetween(id, part, pose);
      figure.root.setLocalPosition(pose.x, pose.y, pose.z);
      figure.root.setLocalEulerAngles(0, yawDegrees(pose.facingX, pose.facingZ), 0);
      stanceOf(character.stats, readPosed(duel, id, part, attack), stance);
      hold(figure, character, stance);
      gleam(figure, stance.gleam);
    }
  };
}
