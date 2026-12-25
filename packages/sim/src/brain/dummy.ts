// The training dummy's brain: it uses in turn the skills that harm, and never moves or turns.
import type { Skill } from '@mastema/contracts';

import type { Command } from '../commands';

/** Every `every` ticks, the command for the next of its skills that harm; otherwise `null`. */
export function dummyCommand(
  tick: number,
  every: number,
  character: number,
  skills: readonly Skill[],
): Command | null {
  if (tick % every !== 0) return null;
  const blows = skills.filter(({ harm }) => harm !== 'none');
  const skill = blows[(tick / every - 1) % blows.length];
  return skill ? { kind: 'use', character, skill: skill.id } : null;
}
