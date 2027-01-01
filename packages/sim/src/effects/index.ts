// What lies on the characters: wounds, bleeding, poison and the like, as data of content/effects.
// An effect is given by a skill, works once a tick after the hits, and changes its character's
// numbers for as long as it lies there. docs/design/combat.md says the same in words.
import { ofCharacter, placeOf, type RunningCharacter } from '../characters';
import { damage } from '../combat/damage';
import { isOver } from '../exits';
import type { RunningSim, Sim, SimRules } from '../sim';
import { secondsToTicks } from '../time';
import { effectOf, workOutStats } from './stats';

/** One effect that lies on a character. Plain data, for the hash walks it. */
export interface Active {
  readonly effect: string;
  /** How many of it are stacked. */
  count: number;
  /** The id of the one that gave it last; `null` where nobody did, as with a fire. */
  by: number | null;
  /** The first tick at whose end it is gone; `null` until it is treated. */
  until: number | null;
  /** The tick on which it next takes health; `null` for one that takes none. */
  harmsAt: number | null;
}

/** A list for each character, which holds one entry an effect, in the order of their ids. */
export function createEffects(characters: readonly unknown[]): Active[][] {
  return characters.map(() => []);
}

/**
 * Gives a character an effect, or gives it anew. Then its time starts again, and its stack grows up
 * to its most, but the beat of its harm runs on: or one given every tick would never harm.
 */
export function give(
  sim: RunningSim,
  rules: SimRules,
  character: RunningCharacter,
  id: string,
  by: number | null,
): void {
  const effect = effectOf(rules.effects, id);
  const active = ofCharacter(sim.effects, character.id);
  const until = effect.lasts === null ? null : sim.tick + secondsToTicks(effect.lasts);
  let place = 0;
  while (place < active.length && (active[place] as Active).effect < id) place += 1;
  const found = active[place];
  if (found?.effect === id) {
    found.count = Math.min(effect.stacks, found.count + 1);
    found.until = until;
    found.by = by;
  } else {
    const harmsAt = effect.harm && sim.tick + secondsToTicks(effect.harm.every);
    active.splice(place, 0, { effect: id, count: 1, by, until, harmsAt });
    workOutStats(character, active, rules.effects);
  }
  sim.events.push({
    kind: 'afflicted',
    character: character.id,
    by,
    effect: id,
    at: placeOf(character),
  });
}

/**
 * Lets the time of an effect that lies there start again, and says nothing of it; with `beat`, that to
 * its next harm too, so that one renewed on every tick harms only once that stops. Returns false when
 * it does not lie there.
 */
export function renew(
  sim: RunningSim,
  rules: SimRules,
  character: RunningCharacter,
  id: string,
  beat = false,
): boolean {
  const { lasts, harm } = effectOf(rules.effects, id);
  for (const one of ofCharacter(sim.effects, character.id)) {
    if (one.effect !== id) continue;
    if (lasts !== null) one.until = sim.tick + secondsToTicks(lasts);
    if (beat && harm) one.harmsAt = sim.tick + secondsToTicks(harm.every);
    return true;
  }
  return false;
}

/** Takes what harm is due and ends what has had its time, for one character. */
function work(sim: RunningSim, rules: SimRules, character: RunningCharacter, harms: boolean): void {
  const active = ofCharacter(sim.effects, character.id);
  const fighter = ofCharacter(sim.combat, character.id);
  let kept = 0;
  for (const one of active) {
    const { harm } = effectOf(rules.effects, one.effect);
    if (harm && one.harmsAt !== null && sim.tick >= one.harmsAt) {
      one.harmsAt += secondsToTicks(harm.every);
      const taken = harms ? damage(fighter, harm.health * one.count, one.by) : 0;
      if (taken > 0) {
        sim.events.push({
          kind: 'hurt',
          character: character.id,
          effect: one.effect,
          damage: taken,
          at: placeOf(character),
        });
      }
    }
    if (one.until !== null && sim.tick >= one.until) {
      sim.events.push({
        kind: 'relieved',
        character: character.id,
        effect: one.effect,
        at: placeOf(character),
      });
    } else {
      active[kept] = one;
      kept += 1;
    }
  }
  if (kept === active.length) return;
  active.length = kept;
  workOutStats(character, active, rules.effects);
}

/**
 * Effects work, once a tick, after the hits and before the dead are counted. Once the fight is over
 * they take no more health, so that who has won stands; their time still runs.
 */
export function stepEffects(sim: RunningSim): void {
  const { rules, characters } = sim;
  if (!rules) return;
  // As of the dead that were counted on earlier ticks.
  const harms = !isOver(sim);
  for (const character of characters) {
    if (!character.dead) work(sim, rules, character, harms);
  }
}

/** Whether anything lies on a character that a bandage takes away. */
export function isTreatable(sim: RunningSim, rules: SimRules, character: number): boolean {
  for (const { effect } of ofCharacter(sim.effects, character)) {
    if (effectOf(rules.effects, effect).bandage) return true;
  }
  return false;
}

/** Takes one effect off a character and tells that it is over. Returns whether it lay on him. */
export function end(
  sim: RunningSim,
  rules: SimRules,
  character: RunningCharacter,
  id: string,
): boolean {
  const active = ofCharacter(sim.effects, character.id);
  let kept = 0;
  for (const one of active) {
    if (one.effect === id) {
      sim.events.push({
        kind: 'relieved',
        character: character.id,
        effect: id,
        at: placeOf(character),
      });
    } else {
      active[kept] = one;
      kept += 1;
    }
  }
  if (kept === active.length) return false;
  active.length = kept;
  workOutStats(character, active, rules.effects);
  return true;
}

/** Takes away every effect that a bandage treats, or that a dodge rolls out, and no other. */
export function takeOff(
  sim: RunningSim,
  rules: SimRules,
  character: RunningCharacter,
  by: 'bandage' | 'rolledOut',
): void {
  const active = ofCharacter(sim.effects, character.id);
  let kept = 0;
  for (const one of active) {
    if (effectOf(rules.effects, one.effect)[by]) {
      sim.events.push({
        kind: 'relieved',
        character: character.id,
        effect: one.effect,
        at: placeOf(character),
      });
    } else {
      active[kept] = one;
      kept += 1;
    }
  }
  if (kept === active.length) return;
  active.length = kept;
  workOutStats(character, active, rules.effects);
}

/** Takes everything off one who has died, without a word. */
export function endEffects(sim: RunningSim, rules: SimRules, character: RunningCharacter): void {
  const active = ofCharacter(sim.effects, character.id);
  if (active.length === 0) return;
  active.length = 0;
  workOutStats(character, active, rules.effects);
}

/** One effect on a character, as the picture reads it. */
export interface ActiveEffect {
  /** Its id in content/effects. */
  effect: string;
  count: number;
  /** For how many ticks more it lasts; `null` until it is treated. */
  left: number | null;
}

/**
 * What lies on a character after the last tick, written into `out`, which keeps its entries, so that
 * one who asks on every frame allocates nothing.
 */
export function effectsOf(sim: Sim, character: number, out: ActiveEffect[] = []): ActiveEffect[] {
  const running = sim as RunningSim;
  const active = ofCharacter(running.effects, character);
  for (let place = 0; place < active.length; place += 1) {
    const { effect, count, until } = active[place] as Active;
    const entry = (out[place] ??= { effect: '', count: 0, left: null });
    entry.effect = effect;
    entry.count = count;
    entry.left = until === null ? null : until - running.tick;
  }
  out.length = active.length;
  return out;
}

/** All that is kept of the effects on a character, for the debug hook. A copy. */
export function describeEffects(sim: Sim, character: number): Readonly<Active>[] {
  return ofCharacter((sim as RunningSim).effects, character).map((one) => ({ ...one }));
}
