// What the player's own figure gives off: faintly at rest, for he may start in the dark, and more
// while his blade can hit, in his parry window and while no hit lands on him.
import * as pc from 'playcanvas';

import type { Part } from './layout';
import { glowOf, type Stance } from './stance';

/** His shield in the parry window: a pale glint over its own colour. */
const GLINT = { colour: new pc.Color(1, 0.8, 0.45), glow: 0.75 };
/** His whole figure while no hit lands on him: pale and cold. */
const GHOST = { colour: new pc.Color(0.45, 0.55, 0.75), glow: 0.28 };

/** One part of a figure that glows. */
export interface Glowing {
  readonly name: Part['name'];
  readonly material: pc.StandardMaterial;
  /** What it gives off at rest. */
  readonly colour: pc.Color;
  readonly glow: number;
  /** How much more it takes to look pale: a model glows through its own dark colours. */
  readonly dark: number;
}

/** Gives a part this glow, if it has not got it. The material is changed, never swapped. */
function glowAs({ material }: Glowing, colour: pc.Color, intensity: number): void {
  if (Math.abs(material.emissiveIntensity - intensity) < 0.05 && material.emissive.equals(colour)) {
    return;
  }
  material.emissive.copy(colour);
  material.emissiveIntensity = intensity;
  material.update();
}

/** What the stance says a glowing figure gives off: pale, glinting, gleaming or itself. */
export function light(glowing: readonly Glowing[], { gleam, glint, ghost }: Stance): void {
  for (let i = 0; i < glowing.length; i++) {
    const part = glowing[i];
    if (!part) continue;
    if (ghost > 0) glowAs(part, GHOST.colour, GHOST.glow * part.dark);
    else if (glint > 0 && part.name === 'shield') glowAs(part, GLINT.colour, GLINT.glow);
    else glowAs(part, part.colour, glowOf(part.glow, part.name === 'weapon' ? gleam : 0));
  }
}
