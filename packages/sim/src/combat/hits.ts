// The hits of a tick: all are found first and then dealt together, so that the order of the
// characters decides no fight. Also who is left standing.
import type { Character, Skill } from '@mastema/contracts';

import { cosDegrees, unitOf } from '../angles';
import { ofCharacter, type RunningCharacter } from '../characters';
import { senseHit } from '../senses';
import type { RunningSim, SimRules } from '../sim';
import { secondsToTicks } from '../time';
import { type Fighter, phaseOf, placeOf, release, skillAt, stagger } from './actions';
import { areaOf, emptyArea, overlaps } from './areas';

/** A hit found and not yet dealt. */
interface Blow {
  readonly attacker: RunningCharacter;
  readonly target: RunningCharacter;
  readonly skill: Skill;
  readonly rear: boolean;
  readonly staggers: boolean;
}

/** A hit at exactly the edge of the rear arc is from the rear, whatever the rounding. */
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

/** Whether the attacker stands within the rear arc of the target. */
function fromBehind(attacker: RunningCharacter, target: RunningCharacter, arc: number): boolean {
  const { position, facing } = target;
  if (!unitOf(attacker.position.x - position.x, attacker.position.z - position.z, towards)) {
    return false;
  }
  return towards.x * facing.x + towards.z * facing.z <= ROUNDING - cosDegrees(arc / 2);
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
      !inSight(sim, attacker, target)
    ) {
      continue;
    }
    fighter.struck.push(target.id);
    blows.push({
      attacker,
      target,
      skill,
      rear: fromBehind(attacker, target, rules.combat.rear.arc),
      staggers: staggers(sim, ofCharacter(sim.combat, target.id), skill),
    });
  }
}

/** The one way health is taken. It gives how much was. */
function damage(fighter: Fighter, amount: number): number {
  const taken = Math.min(fighter.health, amount);
  fighter.health -= taken;
  return taken;
}

/** Deals one blow. Slice 5 asks here first whether it was dodged, parried or blocked. */
function land(sim: RunningSim, rules: SimRules, blow: Blow): void {
  const { attacker, target, skill, rear } = blow;
  const amount = skill.damage * (rear ? rules.combat.rear.damage : 1);
  const taken = damage(ofCharacter(sim.combat, target.id), amount);
  const { fighting } = rules.senses.noise;
  attacker.noise = Math.max(attacker.noise, fighting);
  target.noise = Math.max(target.noise, fighting);
  sim.events.push({
    kind: 'hit',
    character: target.id,
    by: attacker.id,
    skill: skill.id,
    damage: taken,
    rear,
    at: placeOf(target),
  });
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
  for (const { attacker, target, skill, staggers: stops } of blows) {
    if (stops && ofCharacter(sim.combat, target.id).health > 0) {
      stagger(sim, target, secondsToTicks(skill.stagger), attacker.id);
    }
  }
  // Those with no health left fall only now, so that what they dealt on this tick stands.
  for (const { attacker, target } of blows) {
    const fighter = ofCharacter(sim.combat, target.id);
    if (target.dead || fighter.health > 0) continue;
    target.dead = true;
    release(fighter);
    sim.events.push({ kind: 'died', character: target.id, by: attacker.id, at: placeOf(target) });
  }
  // Whoever was struck and lives knows who did it.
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
