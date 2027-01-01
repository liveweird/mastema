// A fall: one with nothing within a step under it goes straight down and lands on what is there
// (ADR 0009, decision 10). Here a fall begins and ends; the movement moves the body. A fall begins
// where a move takes a body over an edge, and where a door that opens or a thing that falls apart
// takes its floor away. docs/design/combat.md says the same in words.
import { letFall } from '../carried';
import { ofCharacter, placeOf, type RunningCharacter } from '../characters';
import { isOver } from '../exits';
import { footingAt, landingAt } from '../footing';
import type { RunningSim, SimRules } from '../sim';
import { moreThanStep, TOUCH } from '../sweep';
import { secondsToTicks, TICKS_PER_SECOND } from '../time';
import { type Fighter, release, stagger } from './actions';
import { damage } from './damage';

/** What a fall keeps beyond the ticks of the action. Plain data, for the hash walks it. */
export interface FallState {
  /** The height of its feet when it began to fall. */
  from: number;
  /** The height of what it comes down on. */
  onto: number;
  /** Whether the stagger that it is in, when it is in one, is that of a landing. */
  landing: boolean;
}

export const createFall = (): FallState => ({ from: 0, onto: 0, landing: false });

/**
 * How far below the height that it fell from one is after so many ticks, in metres. Worked out anew
 * each time, so that no rounding adds up.
 */
const fallen = ({ combat }: SimRules, ticks: number): number =>
  (combat.fall.gravity * ticks * ticks) / (2 * TICKS_PER_SECOND * TICKS_PER_SECOND);

/** Lets a fall that has begun end on `onto`, and works out on which tick. */
function endOn(fighter: Fighter, rules: SimRules, onto: number): void {
  let ticks = 1;
  while (fallen(rules, ticks) < fighter.fall.from - onto - TOUCH) ticks += 1;
  fighter.fall.onto = onto;
  fighter.until = fighter.since + ticks;
}

/**
 * Makes a character fall from where it is to the height `onto`, from this tick on. It drops whatever
 * it was doing, a dodge or the leap of a blow. The tick on which it lands is known from the start.
 */
export function beginFall(
  sim: RunningSim,
  character: RunningCharacter,
  rules: SimRules,
  onto: number,
): void {
  const fighter = ofCharacter(sim.combat, character.id);
  release(fighter);
  fighter.action = 'fall';
  fighter.since = sim.tick;
  fighter.fall.from = character.position.y;
  endOn(fighter, rules, onto);
  sim.events.push({ kind: 'fell', character: character.id, at: placeOf(character) });
}

/** Scratch space for what a body stands on. */
const footed = { y: 0 };

/**
 * Lets down everyone whose floor has gone, the dead too, for a door has opened or a thing has fallen
 * apart. One who stood on it, and has nothing within a step under it now, begins to fall. One who was falling onto it
 * falls on, further, from the height that it fell from.
 */
export function fallThrough(sim: RunningSim, rules: SimRules): void {
  for (const character of sim.characters) {
    const fighter = ofCharacter(sim.combat, character.id);
    const { position, stats } = character;
    const onto = landingAt(sim.world, stats.radius, position, sim.bottom);
    if (fighter.action === 'fall') {
      if (onto < fighter.fall.onto - TOUCH) endOn(fighter, rules, onto);
    } else if (
      moreThanStep(position.y, onto) &&
      footingAt(sim.world, stats.radius, position, position.y, footed) === 'drop'
    ) {
      beginFall(sim, character, rules, onto);
    }
  }
}

/** The height of the feet of one who falls, on this tick. */
export function heightOfFall(
  sim: RunningSim,
  character: RunningCharacter,
  rules: SimRules,
): number {
  const { since, until, fall } = ofCharacter(sim.combat, character.id);
  return sim.tick < until ? fall.from - fallen(rules, sim.tick - since) : fall.onto;
}

/**
 * Ends the fall of one who has come down. Deeper than the safe depth it costs health, unless the fight
 * is over, staggers and is heard further. One who died in the air lets go of its torch here.
 */
export function land(sim: RunningSim, character: RunningCharacter, rules: SimRules): void {
  const fighter = ofCharacter(sim.combat, character.id);
  const { safe, damagePerMetre, stagger: seconds, noise } = rules.combat.fall;
  const depth = fighter.fall.from - fighter.fall.onto;
  // Rounding makes no harm: 2.2 less 1.2 is a hair over 1.
  const hard = depth > safe + TOUCH;
  const harms = hard && !isOver(sim);
  const taken = damage(fighter, harms ? (depth - safe) * damagePerMetre : 0, null);
  release(fighter);
  character.noise = Math.max(character.noise, hard ? noise : rules.senses.noise.running);
  sim.events.push({
    kind: 'landed',
    character: character.id,
    damage: taken,
    hard,
    at: placeOf(character),
  });
  if (character.dead) letFall(sim, character, rules);
  else if (hard && fighter.health > 0) {
    stagger(sim, character, rules, secondsToTicks(seconds), null);
  }
}
