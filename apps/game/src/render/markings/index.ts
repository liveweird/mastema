// The markings on the floor, drawn from `attackOf().area`: the very shape that the hit test reads.
// The player's own is clear. An enemy's is faint, and as bright as the light where it lies.
import type { Skill } from '@mastema/contracts';
import { type Attack, attackOf, type SimCharacter } from '@mastema/sim';
import * as pc from 'playcanvas';

import type { Duel } from '../../duel';
import { yawDegrees } from '../characters/layout';
import {
  fillGeometry,
  type FlatGeometry,
  rimGeometry,
  type Shape,
  teethGeometry,
} from './geometry';
import { createLook, lookOf, type MarkingLook, RIM } from './look';

/** The height of each part above the floor, in metres, so that none fights another for a pixel. */
const HEIGHT = { fill: 0.02, rim: 0.026, teeth: 0.032 };

/** One skill of one character: the meshes of its area. */
interface Group {
  readonly root: pc.Entity;
  readonly fill: pc.Entity;
  readonly thin: pc.Entity;
  readonly heavy: pc.Entity;
  readonly teeth: pc.Entity;
}

/** The materials of one character's markings: one attack at a time, so its skills share them. */
interface Paint {
  readonly fill: pc.StandardMaterial;
  readonly rim: pc.StandardMaterial;
  readonly teeth: pc.StandardMaterial;
}

/** A surface that gives its own colour, lit by nothing and hiding nothing behind it. */
function paint(): pc.StandardMaterial {
  const material = new pc.StandardMaterial();
  material.useLighting = false;
  material.useSkybox = false;
  material.diffuse = new pc.Color(0, 0, 0);
  material.emissive = new pc.Color(0, 0, 0);
  // The mesh says how strong it is at each point, the material how strong it is as a whole.
  material.opacityVertexColor = true;
  material.opacityVertexColorChannel = 'a';
  material.opacity = 0;
  material.blendType = pc.BLEND_NORMAL;
  material.depthWrite = false;
  material.cull = pc.CULLFACE_NONE;
  material.update();
  return material;
}

function meshOf(device: pc.GraphicsDevice, { positions, alphas, indices }: FlatGeometry): pc.Mesh {
  const mesh = new pc.Mesh(device);
  mesh.setPositions(positions);
  mesh.setNormals(positions.map((_, i) => (i % 3 === 1 ? 1 : 0)));
  mesh.setColors32(
    new Uint8Array(alphas.flatMap((alpha) => [255, 255, 255, Math.round(alpha * 255)])),
  );
  mesh.setIndices(indices);
  mesh.update(pc.PRIMITIVE_TRIANGLES);
  return mesh;
}

const shapeOf = ({ aim }: Skill): Shape =>
  aim.kind === 'circle' ? { radius: aim.radius, arc: 360 } : { radius: aim.reach, arc: aim.arc };

function addGroup(app: pc.AppBase, skill: Skill, materials: Paint): Group {
  const shape = shapeOf(skill);
  const root = new pc.Entity(skill.id);
  const add = (
    geometry: FlatGeometry,
    material: pc.StandardMaterial,
    height: number,
  ): pc.Entity => {
    const entity = new pc.Entity();
    const instance = new pc.MeshInstance(meshOf(app.graphicsDevice, geometry), material);
    entity.addComponent('render', { meshInstances: [instance], castShadows: false });
    entity.setLocalPosition(0, height, 0);
    root.addChild(entity);
    return entity;
  };
  const group = {
    root,
    fill: add(fillGeometry(shape), materials.fill, HEIGHT.fill),
    thin: add(rimGeometry(shape, RIM.thin), materials.rim, HEIGHT.rim),
    heavy: add(rimGeometry(shape, RIM.heavy), materials.rim, HEIGHT.rim),
    teeth: add(teethGeometry(shape, RIM.heavy), materials.teeth, HEIGHT.teeth),
  };
  root.enabled = false;
  app.root.addChild(root);
  return group;
}

/** Gives the material its colour and strength, if they are not what it has. */
function tint(
  material: pc.StandardMaterial,
  [r, g, b]: MarkingLook['colour'],
  alpha: number,
): void {
  const colour = material.emissive;
  if (Math.abs(material.opacity - alpha) < 0.004 && colour.r === r && colour.g === g) return;
  colour.set(r, g, b);
  material.opacity = alpha;
  material.update();
}

function show(group: Group, materials: Paint, look: MarkingLook): void {
  group.fill.enabled = look.fill > 0 && look.progress > 0;
  // It grows from the point of a cone, or from the middle of a circle.
  group.fill.setLocalScale(look.progress, 1, look.progress);
  const heavy = look.rimWidth === RIM.heavy;
  group.thin.enabled = look.rim > 0 && !heavy;
  group.heavy.enabled = look.rim > 0 && heavy;
  group.teeth.enabled = look.teeth > 0;
  tint(materials.fill, look.colour, look.fill);
  tint(materials.rim, look.colour, look.rim);
  tint(materials.teeth, look.colour, look.teeth);
}

/** What one character's markings are made of, and what it was last asked to show. */
interface Marked {
  readonly own: boolean;
  readonly groups: readonly Group[];
  readonly materials: Paint;
  /** Room for `attackOf` to write into. */
  attack?: Attack;
}

function addMarked(app: pc.AppBase, { control, skills }: SimCharacter): Marked {
  const materials = { fill: paint(), rim: paint(), teeth: paint() };
  return {
    own: control === 'player',
    groups: skills.map((skill) => addGroup(app, skill, materials)),
    materials,
  };
}

/**
 * Builds the markings of every character of the fight. Returns a function that brings them up to
 * the last tick, `part` of the way into the next. It runs every frame and allocates nothing that it
 * can avoid.
 */
export function buildMarkings(app: pc.AppBase, duel: Duel): (part: number) => void {
  const marked = duel.sim.characters.map((character) => addMarked(app, character));
  const look = createLook();

  /** Draws the marking of one character, if it attacks. Returns the place of its group, or -1. */
  const draw = (id: number, one: Marked, part: number): number => {
    const { sim } = duel;
    const attack = attackOf(sim, id, one.attack);
    if (!attack) return -1;
    one.attack = attack;
    const { area } = attack;
    lookOf(sim, attack, one.own, part, look);
    // In the dark, or once nothing more can be hit, there is nothing.
    if (look.rim <= 0 && look.fill <= 0) return -1;
    const skills = sim.characters[id]?.skills ?? [];
    for (let place = 0; place < skills.length; place++) {
      const group = one.groups[place];
      if (!group || skills[place]?.id !== attack.skill) continue;
      group.root.setLocalPosition(area.x, area.y, area.z);
      group.root.setLocalEulerAngles(0, yawDegrees(area.dirX, area.dirZ), 0);
      show(group, one.materials, look);
      return place;
    }
    return -1;
  };

  return (part) => {
    for (let id = 0; id < marked.length; id++) {
      const one = marked[id];
      if (!one) continue;
      const shown = draw(id, one, part);
      for (let place = 0; place < one.groups.length; place++) {
        const group = one.groups[place];
        if (group) group.root.enabled = place === shown;
      }
    }
  };
}
