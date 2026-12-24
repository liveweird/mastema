// The training dummy's brain: it uses its skills in turn, and never moves or turns.
import type { Skill } from '@mastema/contracts';

import type { Command } from '../commands';

/** Every `every` ticks, the command for the next of the character's skills; otherwise `null`. */
export function dummyCommand(
  tick: number,
  every: number,
  character: number,
  skills: readonly Skill[],
): Command | null {
  if (tick % every !== 0) return null;
  const skill = skills[(tick / every - 1) % skills.length];
  return skill ? { kind: 'use', character, skill: skill.id } : null;
}
