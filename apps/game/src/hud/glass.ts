// What the glass of the HUD shows (docs/design/ui.md, "The look: Leadlight"). No DOM, so that tests
// run it in Node.
import type { Skill } from '@mastema/contracts';

/** A blow or a shot; guards, dodges and what steadies; what heals or is drunk. */
export type Glass = 'blue' | 'green' | 'violet';

/**
 * The glass of a skill, by what content says of it. What breaks off a foe's move steadies, as does
 * what harms nobody: a shot harms by its arrow.
 */
export function glassOf(
  skill: Pick<Skill, 'treats' | 'interrupts' | 'damage' | 'ammunition'>,
): Glass {
  if (skill.treats) return 'violet';
  const harmless = skill.damage === 0 && skill.ammunition === null;
  return skill.interrupts || harmless ? 'green' : 'blue';
}

/** The rose has ten steps: a pane on each side. */
const STEPS = 10;

/** How much of a ring of the rose has its glass, in whole steps: any of a thing shows one. */
export function paneShare(share: number): number {
  if (share <= 0) return 0;
  // Less a hair, for 0.7 × 10 is a little over 7.
  return Math.min(STEPS, Math.max(1, Math.ceil(share * STEPS - 1e-9))) / STEPS;
}

/** From this share of his health down, the rose glows. */
const LOW = 0.35;

export const isLow = (share: number): boolean => share <= LOW;
