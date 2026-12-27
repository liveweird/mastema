// What can be said of arrows without the run that they are in.
import type { Ammunition, Skill } from '@mastema/contracts';

import type { SimCharacter } from '../characters';
import type { SimRules } from '../sim';
import type { Point } from '../world-query';
import type { Arrow } from '.';

/** The ammunition of this id. It throws when there is none. */
export function ammunitionOf(rules: SimRules, id: string): Ammunition {
  const found = rules.ammunition[id];
  if (!found) throw new Error(`There is no ammunition '${id}'`);
  return found;
}

/** Whether one of these skills looses this ammunition. */
export function looses(skills: readonly Skill[], kind: string): boolean {
  // A loop, for a tick allocates nothing.
  for (const { ammunition } of skills) if (ammunition === kind) return true;
  return false;
}

/** How many arrows of a list are in the quiver of one, of one kind or of any. */
export function inQuiver(
  arrows: readonly Readonly<Arrow>[],
  owner: number,
  kind: string | null = null,
): number {
  let count = 0;
  for (const arrow of arrows) {
    if (arrow.state !== 'quiver' || arrow.owner !== owner) continue;
    if (kind === null || arrow.ammunition === kind) count += 1;
  }
  return count;
}

/**
 * Whether a hand takes an arrow of this kind for a character: one of its skills looses it, and it
 * carries fewer of the kind than it can. `arrows` are all those of the run.
 */
export function takes(
  arrows: readonly Readonly<Arrow>[],
  { id, skills, stats }: SimCharacter,
  kind: string,
): boolean {
  if (!looses(skills, kind)) return false;
  for (const carried of stats.supplies.ammunition) {
    if (carried.kind === kind) return inQuiver(arrows, id, kind) < carried.most;
  }
  return false;
}

/** What a blow does to whom it hits: the numbers that a skill and an arrow have in common. */
export type Harm = Pick<Skill, 'damage' | 'harm' | 'guardCost' | 'stagger' | 'gives'>;

/**
 * What the blow of an arrow does: what the skill that loosed it does and what its ammunition does,
 * added, all of the arrow's kind of harm. The skill's gifts come first, for the order of giving is
 * part of a run. The rules and the brains both ask here.
 */
export function shotHarm(skill: Skill, arrow: Ammunition): Harm {
  return {
    damage: skill.damage + arrow.damage,
    harm: arrow.harm,
    guardCost: skill.guardCost + arrow.guardCost,
    stagger: skill.stagger + arrow.stagger,
    gives: [...skill.gives, ...arrow.gives],
  };
}

/** Whether an arrow can be picked up. */
export const atRest = ({ state }: Readonly<Arrow>): boolean =>
  state === 'stuck' || state === 'lying';

/** Whether `a` is nearer to `from` than `b`, on the floor. Two as near go by where they are. */
export function isNearer(from: Point, a: Point, b: Point): boolean {
  const far = ({ x, z }: Point): number =>
    (x - from.x) * (x - from.x) + (z - from.z) * (z - from.z);
  return (far(a) - far(b) || a.x - b.x || a.z - b.z || a.y - b.y) < 0;
}
