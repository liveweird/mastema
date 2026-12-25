// What a figure gives off, to be made out in the dark. It lights nothing but itself. The player's own
// glows more while his blade can hit, in his parry window and while no hit lands on him, and pales
// with poison. Any other
// gives off the same faint glow whatever it does, or it would tell more than its pose does.
import * as pc from 'playcanvas';

import type { Part } from './layout';
import { clamp, glowOf, type Stance } from './stance';

/** His shield in the parry window: a pale glint over its own colour. */
const GLINT = { colour: new pc.Color(1, 0.8, 0.45), glow: 0.75 };
/** His whole figure while no hit lands on him: pale and cold. */
const GHOST = { colour: new pc.Color(0.45, 0.55, 0.75), glow: 0.28 };
/** His whole figure while poison works in him: pale and sickly. */
const SICK = { colour: new pc.Color(0.55, 0.66, 0.4), glow: 0.2 };

/** One part of a figure whose glow changes: only the player's own has any. */
export interface Glowing {
  readonly name: Part['name'];
  readonly material: pc.StandardMaterial;
  /** What it gives off at rest. */
  readonly colour: pc.Color;
  glow: number;
  /** How much more it takes to look pale: a model glows through its own dark colours. */
  readonly dark: number;
}

/** Gives a part this glow, if it has not got it. The material is changed, never swapped. */
function glowAs(material: pc.StandardMaterial, colour: pc.Color, intensity: number): void {
  // Exactly: a change left out for being small would show what was drawn before.
  if (material.emissiveIntensity === intensity && material.emissive.equals(colour)) return;
  material.emissive.copy(colour);
  material.emissiveIntensity = intensity;
  material.update();
}

/** What the stance says a glowing figure gives off: pale, glinting, gleaming, sick or itself. */
export function light(glowing: readonly Glowing[], { gleam, glint, ghost, pale }: Stance): void {
  for (let i = 0; i < glowing.length; i++) {
    const part = glowing[i];
    if (!part) continue;
    const { material, name, colour, glow, dark } = part;
    if (ghost > 0) glowAs(material, GHOST.colour, GHOST.glow * dark);
    else if (glint > 0 && name === 'shield') glowAs(material, GLINT.colour, GLINT.glow);
    // A blade that can hit gleams through it, or the blow would be lost.
    else if (pale > 0 && !(name === 'weapon' && gleam > 0)) {
      glowAs(material, SICK.colour, SICK.glow * dark);
    } else glowAs(material, colour, glowOf(glow, name === 'weapon' ? gleam : 0));
  }
}

/** Below this light level the eyes of a goblin begin to glint. */
const EYES_BELOW = 0.3;
/** They glint fully once the level is this much lower. */
const EYES_WITHIN = 0.15;
const EYES_GLOW = 2.5;

/** How brightly eyes glint at a light level, from 0 to 1. */
export function eyeGlint(level: number): number {
  return clamp((EYES_BELOW - level) / EYES_WITHIN);
}

/** The eyes of a figure, and what they are made of. */
export interface Eyes {
  readonly entity: pc.GraphNode;
  readonly material: pc.StandardMaterial;
}

/** Two small lamps that light nothing, at x to either side of the middle. */
export function addEyes(
  to: pc.GraphNode,
  { x, y, z }: { readonly x: number; readonly y: number; readonly z: number },
  size: number,
  colour: readonly [number, number, number],
): Eyes {
  const material = new pc.StandardMaterial();
  material.diffuse = new pc.Color(0, 0, 0);
  material.emissive = new pc.Color(...colour);
  const entity = new pc.Entity('eyes');
  for (const side of [-1, 1]) {
    const eye = new pc.Entity('eye');
    eye.addComponent('render', { type: 'sphere', material, castShadows: false });
    eye.setLocalPosition(side * x, y, z);
    eye.setLocalScale(size, size, size);
    entity.addChild(eye);
  }
  entity.enabled = false;
  to.addChild(entity);
  return { entity, material };
}

/** Lets eyes glint this much, from 0 to 1. */
export function glint({ entity, material }: Eyes, strength: number): void {
  entity.enabled = strength > 0;
  if (strength > 0) glowAs(material, material.emissive, strength * EYES_GLOW);
}
