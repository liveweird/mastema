// What a character's numbers are now: what content states of it, times what lies on it. They are
// worked out anew each time, never divided back, so that they end as exactly what they were.
import type { Effect } from '@mastema/contracts';

import type { RunningCharacter } from '../characters';

/** The effect under this id. It throws for one that the rules do not hold. */
export function effectOf(effects: Readonly<Record<string, Effect>>, id: string): Effect {
  const effect = effects[id];
  if (!effect) throw new Error(`There is no effect '${id}'`);
  return effect;
}

/**
 * Writes the numbers of a character from its base and the effects on it, by their ids. All
 * multipliers of one number are multiplied. However many of one effect are stacked, it counts once.
 */
export function workOutStats(
  character: RunningCharacter,
  active: readonly { readonly effect: string }[],
  effects: Readonly<Record<string, Effect>>,
): void {
  let speed = 1;
  let dodgeDistance = 1;
  let windup = 1;
  let sightCone = 1;
  let sightRange = 1;
  let stagger = 1;
  let canDodge = true;
  for (const { effect } of active) {
    const { multiplies, canDodge: may } = effectOf(effects, effect);
    speed *= multiplies.speed;
    dodgeDistance *= multiplies.dodgeDistance;
    windup *= multiplies.windup;
    sightCone *= multiplies.sightCone;
    sightRange *= multiplies.sightRange;
    stagger *= multiplies.stagger;
    canDodge &&= may;
  }
  const { base, stats } = character;
  stats.speed.sneak = base.speed.sneak * speed;
  stats.speed.walk = base.speed.walk * speed;
  stats.speed.run = base.speed.run * speed;
  stats.dodge.distance = base.dodge.distance * dodgeDistance;
  stats.sight.cone = Math.min(360, base.sight.cone * sightCone);
  stats.sight.lit = base.sight.lit * sightRange;
  stats.sight.dark = base.sight.dark * sightRange;
  stats.sight.around = base.sight.around * sightRange;
  stats.poise.factor = base.poise.factor * stagger;
  character.windupFactor = windup;
  character.canDodge = canDodge;
}
