// The hits of a tick: all are found first and then dealt together, so that the order of the
// characters decides no fight. What each meets, a guard or a body, is decided as they are found. Also
// who is left standing.
import type { Character, Skill } from '@mastema/contracts';

import { cosDegrees, unitOf } from '../angles';
import { ofCharacter, type RunningCharacter } from '../characters';
import { senseHit } from '../senses';
import type { RunningSim, SimRules } from '../sim';
import { secondsToTicks } from '../time';
import { type Fighter, phaseOf, placeOf, release, skillAt, stagger } from './actions';
import { areaOf, emptyArea, overlaps } from './areas';
import { invulnerable } from './dodge';
import { inSteps, spend } from './energy';
import { lowerGuard, parrying } from './guard';

/** A hit found and not yet dealt. */
interface Blow {
  readonly attacker: RunningCharacter;
  readonly target: RunningCharacter;
  readonly skill: Skill;
  readonly rear: boolean;
  /** Whether it stops what the target is doing, if it gets through. */
  readonly stops: boolean;
  /** What it meets. A block that takes the last of the energy turns to `broken`. */
  met: 'body' | 'blocked' | 'parried' | 'broken';
}

/** A hit at exactly the edge of an arc is inside it, whatever the rounding. */
const ROUNDING = 1e-9;

// Scratch, made once so that a tick in which nothing is hit allocates nothing.
const blows: Blow[] = [];
const scratch = emptyArea();
const from = { x: 0, y: 0, z: 0 };
const to = { x: 0, y: 0, z: 0 };
const towards = { x: 0, z: 0 };

/** Whether nothing solid stands between the middles of the two bodies. */
function inSight(sim: RunningSim, a: RunningCharacter, b: RunningCharacter): boolean {
  from.x = a.position.x;
  from.y = a.position.y + a.stats.height / 2;
  from.z = a.position.z;
  to.x = b.position.x;
  to.y = b.position.y + b.stats.height / 2;
  to.z = b.position.z;
  return sim.world.lineOfSight(from, to);
}

/**
 * The cosine of how far round from the target's facing the attacker stands: 1 is straight ahead,
 * which is also where one on the same spot counts as standing.
 */
function bearing(attacker: RunningCharacter, target: RunningCharacter): number {
  const { position, facing } = target;
  if (!unitOf(attacker.position.x - position.x, attacker.position.z - position.z, towards)) {
    return 1;
  }
  return towards.x * facing.x + towards.z * facing.z;
}

/** What a blow meets, from where the attacker stands. No guard covers the rear. */
function meets(
  sim: RunningSim,
  attacker: RunningCharacter,
  target: RunningCharacter,
  rear: boolean,
): Blow['met'] {
  const { guard } = ofCharacter(sim.combat, target.id);
  const covered =
    guard.up &&
    !rear &&
    bearing(attacker, target) >= cosDegrees(target.stats.guard.arc / 2) - ROUNDING;
  if (!covered) return 'body';
  return parrying(guard, sim.tick) ? 'parried' : 'blocked';
}

/** Whether a hit of this skill stops what the target is doing. Committed fighters trade blows. */
function staggers(sim: RunningSim, fighter: Fighter, skill: Skill): boolean {
  if (skill.interrupts) return true;
  return !(
    fighter.action === 'attack' &&
    fighter.committed &&
    phaseOf(fighter, sim.tick) !== 'recovery'
  );
}

/** Adds to `blows` what this character hits on this tick: each enemy once for each use. */
function collect(sim: RunningSim, rules: SimRules, attacker: RunningCharacter): void {
  const fighter = ofCharacter(sim.combat, attacker.id);
  if (attacker.dead || fighter.action !== 'attack' || phaseOf(fighter, sim.tick) !== 'active') {
    return;
  }
  const skill = skillAt(attacker, fighter.skill);
  const area = fighter.area ?? areaOf(attacker, skill, scratch);
  for (const target of sim.characters) {
    if (
      target.dead ||
      target.stats.side === attacker.stats.side ||
      fighter.struck.includes(target.id) ||
      !overlaps(area, target.position.x, target.position.z, target.stats.radius) ||
      // What passes through a dodge has not struck: this use may still hit when that time is over.
      invulnerable(ofCharacter(sim.combat, target.id), sim.tick) ||
      !inSight(sim, attacker, target)
    ) {
      continue;
    }
    fighter.struck.push(target.id);
    const rear = bearing(attacker, target) <= ROUNDING - cosDegrees(rules.combat.rear.arc / 2);
    blows.push({
      attacker,
      target,
      skill,
      rear,
      stops: staggers(sim, ofCharacter(sim.combat, target.id), skill),
      met: meets(sim, attacker, target, rear),
    });
  }
}

/** The one way health is taken. It gives how much was. */
function damage(fighter: Fighter, amount: number): number {
  const taken = Math.min(fighter.health, amount);
  fighter.health -= taken;
  return taken;
}

/**
 * A blocked blow takes energy in place of health. The one that takes the last of it breaks the guard.
 * A later one on the same tick was still blocked, and finds nothing to take and nothing to break.
 */
function block(sim: RunningSim, rules: SimRules, blow: Blow): void {
  const { attacker, target, skill } = blow;
  const fighter = ofCharacter(sim.combat, target.id);
  const cost = inSteps(skill.guardCost * target.stats.guard.costFactor);
  const taken = Math.min(fighter.energy, cost);
  spend(fighter, cost, sim.tick);
  const event = { character: target.id, by: attacker.id, skill: skill.id, at: placeOf(target) };
  if (cost > 0 && fighter.energy === 0 && fighter.guard.up) {
    lowerGuard(fighter.guard, sim.tick + 1, rules);
    blow.met = 'broken';
    sim.events.push({ kind: 'guardBroken', ...event });
  } else {
    sim.events.push({ kind: 'blocked', ...event, energy: taken });
  }
}

/** Deals one blow, and tells what became of it. */
function land(sim: RunningSim, rules: SimRules, blow: Blow): void {
  const { attacker, target, skill, rear, met } = blow;
  const { fighting } = rules.senses.noise;
  attacker.noise = Math.max(attacker.noise, fighting);
  target.noise = Math.max(target.noise, fighting);
  if (met === 'blocked') {
    block(sim, rules, blow);
    return;
  }
  const event = { character: target.id, by: attacker.id, skill: skill.id, at: placeOf(target) };
  if (met === 'parried') {
    sim.events.push({ kind: 'parried', ...event });
    return;
  }
  const amount = skill.damage * (rear ? rules.combat.rear.damage : 1);
  const taken = damage(ofCharacter(sim.combat, target.id), amount);
  sim.events.push({ kind: 'hit', ...event, damage: taken, rear });
}

/** Staggers whom this blow stops, if anyone, unless they have no health left. */
function stun(sim: RunningSim, rules: SimRules, blow: Blow): void {
  const { attacker, target, skill, stops, met } = blow;
  // A parry turns on the attacker.
  const parried = met === 'parried';
  if (met === 'blocked' || (met === 'body' && !stops)) return;
  const stunned = parried ? attacker : target;
  if (ofCharacter(sim.combat, stunned.id).health <= 0) return;
  const seconds = parried
    ? rules.combat.parry.stagger
    : met === 'broken'
      ? rules.combat.guard.breakStagger
      : skill.stagger;
  stagger(sim, stunned, rules, secondsToTicks(seconds), (parried ? target : attacker).id);
}

/** Collects every hit of the tick, then resolves them together, after movement. */
export function resolveHits(sim: RunningSim): void {
  const { rules } = sim;
  if (!rules) return;
  // Empty already, unless the world threw while an earlier tick was collected.
  blows.length = 0;
  for (const attacker of sim.characters) collect(sim, rules, attacker);
  if (blows.length === 0) return;
  for (const blow of blows) land(sim, rules, blow);
  for (const blow of blows) stun(sim, rules, blow);
  // Those with no health left fall only now, so that what they dealt on this tick stands.
  for (const { attacker, target, met } of blows) {
    const fighter = ofCharacter(sim.combat, target.id);
    if (met !== 'body' || target.dead || fighter.health > 0) continue;
    target.dead = true;
    lowerGuard(fighter.guard, sim.tick + 1, rules);
    release(fighter);
    sim.events.push({ kind: 'died', character: target.id, by: attacker.id, at: placeOf(target) });
  }
  // Whoever was struck and lives knows who did it, whether it got through or not.
  for (const { attacker, target } of blows) senseHit(sim, target.id, attacker.id);
  blows.length = 0;
}

/**
 * Who is left, at the end of the tick. The fight is over when fewer than two sides have someone
 * alive. Only a death brings that about, and after it nobody is left to die, so it is told once.
 */
export function stepOutcome(sim: RunningSim): void {
  let died = false;
  for (const { kind } of sim.events) died ||= kind === 'died';
  if (!died) return;
  let winner: Character['side'] | null = null;
  for (const { dead, stats } of sim.characters) {
    if (dead) continue;
    if (winner !== null && winner !== stats.side) return;
    winner = stats.side;
  }
  sim.events.push({ kind: 'ended', winner });
}
