// The markings on the floor, drawn from `attackOf().area`: the very shape that the hit test reads.
// The player's own is clear. An enemy's is faint, as bright as the light where it lies, and shows as
// much as the enemy does. An archer's draw has no area: a faint line lies along its aim instead. It
// shows while the player places a shot too. The player's line ends where his shot would, and a ring
// lies under the enemy that it would hit (`shot-sight.ts`).
import type { Skill } from '@mastema/contracts';
import type { Area, SimCharacter } from '@mastema/sim';
import * as pc from 'playcanvas';

import { AMMUNITION, entry, SKILLS } from '../../content';
import type { Switches } from '../../debug/picture';
import type { Duel } from '../../duel';
import { weaponsFor } from '../../weapons';
import { yawDegrees } from '../characters/layout';
import { meshOf, unlitMaterial } from '../flat';
import type { PlayerView } from '../view';
import type { Drawn } from './aim-line';
import { type AimLineView, buildAimLine } from './aim-line-view';
import { createAttackReader } from './attacks';
import {
  fillGeometry,
  type FlatGeometry,
  rimGeometry,
  type Shape,
  teethGeometry,
} from './geometry';
import { createLook, lookOf, type MarkingLook, placingLook, RIM } from './look';
import { createPlacingAim, createPlacingArea, type Placing } from './placing';
import { buildShotRing } from './shot-ring-view';
import { createShotReader, createShotSight } from './shot-sight';

/** The height of each part above the floor, in metres, so that none fights another for a pixel. */
const HEIGHT = { fill: 0.02, rim: 0.026, teeth: 0.032 };

/** One skill of one character: the meshes of its area. */
interface Group {
  readonly skill: string;
  readonly root: pc.Entity;
  readonly fill: pc.Entity;
  readonly thin: pc.Entity;
  readonly heavy: pc.Entity;
  readonly teeth: pc.Entity;
  /** What its meshes were made for. */
  readonly shape: Shape;
}

/** The materials of one character's markings: one attack at a time, so its skills share them. */
interface Paint {
  readonly fill: pc.StandardMaterial;
  readonly rim: pc.StandardMaterial;
  readonly teeth: pc.StandardMaterial;
}

/** The shape of its area, or `null` for a skill aimed along a line or at oneself, which has none. */
function shapeOf({ aim }: Skill): Shape | null {
  if (aim.kind === 'line' || aim.kind === 'self') return null;
  return aim.kind === 'circle'
    ? { radius: aim.radius, arc: 360 }
    : { radius: aim.reach, arc: aim.arc };
}

function addGroup(app: pc.AppBase, skill: Skill, materials: Paint): Group | null {
  const shape = shapeOf(skill);
  if (!shape) return null;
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
    skill: skill.id,
    shape,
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

/**
 * Every skill that a character can have in hand: its own, and those of the weapons that fit it. It
 * is asked while it holds its own, at the load and of a new fight.
 */
function skillsOf({ skills }: SimCharacter): readonly Skill[] {
  const weapons = weaponsFor(skills.map(({ id }) => id));
  const given = weapons.flatMap(({ wield }) => wield.skills);
  return [...skills, ...given.map(({ skill }) => entry(SKILLS, skill))];
}

/** What one character's markings are made of. */
interface Marked {
  /** One for each of those skills that has an area, found by its id. */
  readonly groups: Group[];
  readonly materials: Paint;
  /** The line of its draw, for one that aims a skill along a line. */
  readonly line: AimLineView | null;
}

function addMarked(app: pc.AppBase, character: SimCharacter, atLeast: number): Marked {
  const materials = { fill: unlitMaterial(), rim: unlitMaterial(), teeth: unlitMaterial() };
  return {
    groups: skillsOf(character).flatMap((skill) => addGroup(app, skill, materials) ?? []),
    materials,
    line: buildAimLine(app, character, atLeast),
  };
}

/** Makes anew the meshes of each skill whose reach or arc a new fight has changed. */
function reshape(app: pc.AppBase, character: SimCharacter, { groups, materials }: Marked): void {
  for (const skill of skillsOf(character)) {
    const place = groups.findIndex((group) => group.skill === skill.id);
    const group = groups[place];
    const shape = shapeOf(skill);
    if (!group || !shape) continue;
    if (shape.radius === group.shape.radius && shape.arc === group.shape.arc) continue;
    group.root.destroy();
    const made = addGroup(app, skill, materials);
    if (made) groups[place] = made;
  }
}

/** How far the player's line can run: as far as any ammunition flies, in metres. */
const farthest = (): number => Math.max(0, ...Object.values(AMMUNITION).map(({ range }) => range));

/**
 * Builds the markings of every character of the fight. Returns a function that brings them up to
 * the last tick, `part` of the way into the next. It runs every frame and allocates nothing that it
 * can avoid. `placing` is what the player holds a key for: its outline shows before the blow.
 */
export function buildMarkings(
  app: pc.AppBase,
  duel: Duel,
  view: PlayerView,
  isOn: Switches['isOn'] = () => true,
  placing: Placing = { skill: () => null, at: () => false },
): (part: number) => void {
  const marked = duel.sim.characters.map((character, id) =>
    addMarked(app, character, id === view.player ? farthest() : 0),
  );
  const look = createLook();
  duel.listen({
    restarted: (sim) => {
      for (let id = 0; id < marked.length; id++) {
        const character = sim.characters[id];
        const one = marked[id];
        if (character && one) reshape(app, character, one);
      }
    },
  });
  const attackBy = createAttackReader(duel, view.live);
  const placingAim = createPlacingAim();
  const placedAt = createPlacingArea(duel, placing.at, placingAim);
  const placed: Area = { kind: 'cone', x: 0, y: 0, z: 0, dirX: 1, dirZ: 0, radius: 0, arc: 0 };

  const ring = buildShotRing(app);
  const read = createShotReader(view);
  const sight = createShotSight();

  /**
   * Reads what the player's shot would meet, for the line that is drawn. Returns where the line ends,
   * or nothing for what is no shot of his. `isPlacing` says whether he still places it.
   */
  const endOf = (id: number, line: Drawn, isPlacing: boolean, part: number): number | undefined => {
    const him = duel.sim.characters[id];
    // The dead and one who has left have no line: nobody asks for theirs.
    if (id !== view.player || !him) return undefined;
    const { aiming, aim } = isPlacing ? placingAim : him.intent;
    return read(duel.sim, id, line, aiming ? aim : null, part, sight) ? sight.end : undefined;
  };

  /** Puts the marking of a skill at its area, in the look worked out last. Returns its place, or -1. */
  const put = (one: Marked, skill: string, area: Area): number => {
    for (let place = 0; place < one.groups.length; place++) {
      const group = one.groups[place];
      if (group?.skill !== skill) continue;
      group.root.setLocalPosition(area.x, area.y, area.z);
      group.root.setLocalEulerAngles(0, yawDegrees(area.dirX, area.dirZ), 0);
      show(group, one.materials, look);
      return place;
    }
    return -1;
  };

  /** What the player places now, but not in a run that he has left. */
  const placedBy = (id: number, part: number): Skill | undefined => {
    const wanted = id === view.player && !duel.ending?.escaped ? placing.skill() : null;
    if (wanted === null || view.share(id, part) <= 0) return undefined;
    const him = duel.sim.characters[id];
    if (!him || him.dead) return undefined;
    for (let place = 0; place < him.skills.length; place++) {
      const skill = him.skills[place];
      if (skill?.id === wanted) return skill;
    }
    return undefined;
  };

  /** A shot that is placed, as the draw that it would be. Filled again for each. */
  const held = { skill: '', phase: 'windup', area: placed } satisfies Drawn;

  /**
   * Draws the marking of one character, if it attacks or is about to: the outline of an area that he
   * places, or the line of a shot. Returns the place of its group, or -1.
   */
  const draw = (id: number, one: Marked, part: number): number => {
    const { sim } = duel;
    const attack = attackBy(id);
    const skill = attack ? undefined : placedBy(id, part);
    const area = skill && placedAt(id, skill, part, placed);
    let line: Drawn | null = attack;
    if (skill?.aim.kind === 'line') {
      held.skill = skill.id;
      line = held;
    }
    const lined = isOn('aim') ? line : null;
    const endsAt = lined ? endOf(id, lined, lined === held, part) : undefined;
    one.line?.draw(sim, lined, id === view.player, view.share(id, part), endsAt);
    if (skill && area) {
      placingLook(look);
      return put(one, skill.id, area);
    }
    if (!attack) return -1;
    const at = view.live(id) ? part : 1;
    lookOf(sim, attack, id === view.player, view.share(id, part), at, look);
    // In the dark, out of sight, or once nothing more can be hit, there is nothing.
    if (look.rim <= 0 && look.fill <= 0) return -1;
    return put(one, attack.skill, attack.area);
  };

  return (part) => {
    // Only a shot of this frame lays a ring.
    sight.ringed = false;
    for (let id = 0; id < marked.length; id++) {
      const one = marked[id];
      if (!one) continue;
      const shown = draw(id, one, part);
      for (let place = 0; place < one.groups.length; place++) {
        const group = one.groups[place];
        if (group) group.root.enabled = place === shown;
      }
    }
    ring.draw(sight);
  };
}
