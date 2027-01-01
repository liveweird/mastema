// Which arrows burn (docs/design/combat.md#arrows): who may light his next one at a fire and has,
// which burn in the air and for how long one burns on where it has come to rest. No other file says
// any of it. The effect on the archer is what `fire.arrow` of the rules names.
import type { RunningCharacter, SimCharacter } from '../characters';
import { end, give } from '../effects';
import { kindleByArrow } from '../heat';
import type { RunningSim, Sim, SimRules } from '../sim';
import { secondsToTicks } from '../time';
import { looses } from './ammunition';

/** Of an arrow in the air that burns: its flame has no end until it comes to rest. */
const FLYING = -1;

/** Whether the next arrow of a character burns. */
export function hasLitArrow(sim: Sim, character: number): boolean {
  const { rules, effects } = sim as RunningSim;
  const lit = rules?.combat.fire?.arrow.effect;
  if (lit === undefined) return false;
  // A loop, for the picture asks on every frame and a shot is asked about.
  for (const { effect } of effects[character] ?? []) if (effect === lit) return true;
  return false;
}

/**
 * Whether one may light an arrow at a fire: no brain commands him, the run has the rules of fire, he
 * carries an arrow that a skill of his looses and none is lit. His hand is the hand's to ask.
 */
export function canLightArrow(sim: RunningSim, { id, control, skills }: SimCharacter): boolean {
  if (control === 'brain' || !sim.flames || hasLitArrow(sim, id)) return false;
  for (const { state, owner, ammunition } of sim.arrows) {
    if (state === 'quiver' && owner === id && looses(skills, ammunition)) return true;
  }
  return false;
}

/** Lights the next arrow of one, for as long as the effect lasts. */
export function lightArrow(sim: RunningSim, rules: SimRules, character: RunningCharacter): void {
  const lit = rules.combat.fire?.arrow.effect;
  if (lit !== undefined) give(sim, rules, character, lit, character.id);
}

/**
 * As the arrow at `place` is loosed: one that was lit goes with it, and the effect is gone. From then
 * on the run keeps its flames, for whom it hits is lent a light.
 */
export function takeLit(
  sim: RunningSim,
  rules: SimRules,
  archer: RunningCharacter,
  place: number,
): void {
  const lit = rules.combat.fire?.arrow.effect;
  const { flames } = sim;
  if (lit === undefined || !flames || !end(sim, rules, archer, lit)) return;
  flames.arrows.until[place] = FLYING;
  flames.arrows.by[place] = archer.id;
  flames.arrows.used = true;
  flames.used = true;
}

/** Whether the arrow at this place burns in the air. */
export const fliesAlight = ({ flames }: RunningSim, place: number): boolean =>
  flames?.arrows.until[place] === FLYING;

/**
 * For how many ticks more the arrow at this place burns: 0 for a dark one, `Infinity` while it flies,
 * and else what is left of the time that it burns where it came to rest.
 */
export function arrowFlame(sim: Sim, place: number): number {
  const { flames, tick } = sim as RunningSim;
  const until = flames?.arrows.until[place] ?? 0;
  return until === FLYING ? Infinity : Math.max(0, until - tick);
}

/** Sets alight what the burning arrow at this place lies by or sticks in, for its archer. */
export function kindleFrom(sim: RunningSim, place: number): void {
  const arrow = sim.arrows[place];
  const by = sim.flames?.arrows.by[place];
  if (arrow && by !== undefined) kindleByArrow(sim, arrow.position, by);
}

/** Begins the time for which a burning arrow burns where it has just come to rest. */
export function restAlight(sim: RunningSim, rules: SimRules, place: number): void {
  const burns = rules.combat.fire?.arrow.burns;
  if (burns === undefined || !sim.flames) return;
  sim.flames.arrows.until[place] = sim.tick + secondsToTicks(burns);
  kindleFrom(sim, place);
}
