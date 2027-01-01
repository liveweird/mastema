// The hits of a tick: all are found first and then dealt together. Those on one target are dealt in an
// order that the places of the attackers give, so that the order of the characters decides nothing.
// What each meets, a guard or a body, is decided as they are found. Also what a hit gives, who has
// fallen and who is left standing. An arrow that met a body on this tick is a blow like any other. A
// blow also fells the webs that it reaches, across ways and over things, and scatters what burns,
// once every hit of the tick is dealt.
import type { Character, Skill } from '@mastema/contracts';

import { cosDegrees, unitOf } from '../angles';
import { letFall } from '../carried';
import { ofCharacter, placeOf, type RunningCharacter, type SimCharacter } from '../characters';
import { flipDoor } from '../doors';
import { endEffects, give } from '../effects';
import { isDecided } from '../exits';
import type { Harm } from '../projectiles/ammunition';
import { burningReached, scatter } from '../scatter';
import { awareness, senseHit } from '../senses';
import type { RunningSim, SimRules } from '../sim';
import { secondsToTicks } from '../time';
import { bareThing } from '../webbed';
import { felling, thingsReached, websReached } from '../webs';
import type { Point } from '../world-query';
import { type Fighter, phaseOf, release, skillAt, stagger } from './actions';
import { type Area, areaOf, atBlowHeight, emptyArea, isBlow, middlesSee, overlaps } from './areas';
import { works } from './channel';
import { damage } from './damage';
import { invulnerable } from './dodge';
import { inSteps, spend } from './energy';
import { lowerGuard, parrying } from './guard';
import { isStriking, letDown } from './hand';

/** A hit found and not yet dealt. */
interface Blow {
  readonly attacker: RunningCharacter;
  readonly target: RunningCharacter;
  /** The id of the skill, or of the one that loosed the arrow. */
  readonly skill: string;
  readonly does: Harm;
  /**
   * The factor on its damage for a target that had not been alerted to the attacker: the skill's
   * `ambush`, or 1 for one that had.
   */
  readonly ambush: number;
  /** Whether its skill is quiet. */
  readonly quiet: boolean;
  /** Whether it is an arrow: its archer is out of the reach of a parry, and is not heard. */
  readonly flies: boolean;
  /** Whether it is an arrow that burns, which sets alight whom it gets through to. */
  readonly alight: boolean;
  /** Where it comes from. */
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly rear: boolean;
  /** Whether its target was staggered, or falling: it could not have guarded then. */
  readonly staggered: boolean;
  /** Whether it stops what the target is doing, if it gets through. */
  readonly stops: boolean;
  /** What it meets. A block that takes the last of the energy turns to `broken`. */
  met: 'body' | 'blocked' | 'parried' | 'broken';
}

/** A web that a blow of this tick fells, or a burning thing that it scatters, and whose blow it was. */
interface Cut {
  /**
   * Whether it is a web across a way, and `place` is its doorway, a web over a thing, or a thing that
   * burns.
   */
  readonly over: 'way' | 'thing' | 'fire';
  readonly place: number;
  readonly by: RunningCharacter;
  /** How far the swing is heard, in metres. */
  readonly noise: number;
}

/** A hit at exactly the edge of an arc is inside it, whatever the rounding. */
const ROUNDING = 1e-9;

// Scratch, made once so that a tick in which nothing is hit allocates nothing.
const blows: Blow[] = [];
const cuts: Cut[] = [];
const reached: number[] = [];
const gone: number[] = [];
const scratch = emptyArea();
const towards = { x: 0, z: 0 };

/** Whether nothing solid stands between the middles of the two bodies. */
const inSight = (sim: RunningSim, a: RunningCharacter, b: RunningCharacter): boolean =>
  middlesSee(sim.world, a.position, a.stats.height, b.position, b.stats.height);

/**
 * The cosine of how far round from the target's facing a blow comes from `x`, `z`: 1 is straight
 * ahead, which is also where one from the same spot counts as coming from.
 */
function bearing(x: number, z: number, { position, facing }: RunningCharacter): number {
  if (!unitOf(x - position.x, z - position.z, towards)) return 1;
  return towards.x * facing.x + towards.z * facing.z;
}

/** What a blow meets, by how far round it comes from. No guard covers the rear. */
function meets(
  sim: RunningSim,
  target: RunningCharacter,
  from: number,
  rear: boolean,
): Blow['met'] {
  const { guard } = ofCharacter(sim.combat, target.id);
  const covered = guard.up && !rear && from >= cosDegrees(target.stats.guard.arc / 2) - ROUNDING;
  if (!covered) return 'body';
  return parrying(guard, sim.tick) ? 'parried' : 'blocked';
}

/**
 * Whether a hit of this skill stops what the target is doing. Committed fighters trade blows, but any
 * blow stops a channel.
 */
function staggers(sim: RunningSim, fighter: Fighter, interrupts: boolean): boolean {
  if (interrupts) return true;
  return !(
    fighter.action === 'attack' &&
    fighter.committed &&
    phaseOf(fighter, sim.tick) !== 'recovery'
  );
}

/** Whether a skill that is in use can hit on this tick: a channelled one each time that it works. */
function canHit(fighter: Fighter, skill: Skill, tick: number): boolean {
  if (skill.channel) return works(fighter, skill, tick);
  return fighter.action === 'attack' && phaseOf(fighter, tick) === 'active';
}

/**
 * Whether `a` comes from a place before that of `b`: by x, then z, then the height, for one can stand
 * above another. Two are at one place to the last bit only if a fall let them overlap and both then
 * walked to the very same spot: between those the list decides.
 */
const standsBefore = (a: Point, b: Point): boolean =>
  a.x < b.x || (a.x === b.x && (a.z < b.z || (a.z === b.z && a.y < b.y)));

/**
 * Notes the webs that a blow of this skill fells and the burning things that it scatters. Of several
 * who reach one on a tick it is told of the one who stands first, and as loud as the loudest, so that
 * the list decides nothing.
 */
function noteCuts(
  sim: RunningSim,
  rules: SimRules,
  attacker: RunningCharacter,
  skill: Skill,
  area: Area,
): void {
  if (!felling(skill)) return;
  const noise = skill.quiet ? 0 : rules.senses.noise.fighting;
  websReached(sim, rules, attacker, area, reached);
  for (const door of reached) note('way', door, attacker, noise);
  thingsReached(sim, rules, attacker, area, reached);
  for (const web of reached) note('thing', web, attacker, noise);
  burningReached(sim, rules, attacker, area, reached);
  for (const thing of reached) note('fire', thing, attacker, noise);
}

function note(over: Cut['over'], place: number, attacker: RunningCharacter, noise: number): void {
  const at = cuts.findIndex((cut) => cut.over === over && cut.place === place);
  const noted = cuts[at];
  if (!noted) {
    cuts.push({ over, place, by: attacker, noise });
    return;
  }
  const by = standsBefore(attacker.position, noted.by.position) ? attacker : noted.by;
  cuts[at] = { over, place, by, noise: Math.max(noise, noted.noise) };
}

/** What is done first of the noted: what burns, while every web still stands. */
const TURN = { fire: 0, way: 1, thing: 2 } as const;

/**
 * The order in which the noted are done: by their kind, then by their places, and what burns by where
 * it stands, so that the list of a room decides nothing.
 */
const inTurn = (sim: RunningSim, a: Cut, b: Cut): number => {
  if (a.over !== b.over) return TURN[a.over] - TURN[b.over];
  const order = a.over === 'fire' ? sim.burnables?.order : undefined;
  return order ? order.indexOf(a.place) - order.indexOf(b.place) : a.place - b.place;
};

/**
 * Scatters the noted things that burn, then fells the noted webs, those across ways first, and only
 * then lets down what they held up. A web over a thing holds nothing.
 */
function doCuts(sim: RunningSim, rules: SimRules): void {
  const { doors, webbed, tick } = sim;
  cuts.sort((a, b) => inTurn(sim, a, b));
  gone.length = 0;
  for (const { over, place, by, noise } of cuts) {
    const told = { character: by.id, noise, at: placeOf(by) };
    if (over === 'fire') {
      sim.events.push({ kind: 'scattered', thing: place, ...told });
      scatter(sim, rules, place, by.id);
    } else if (over === 'way' && doors) {
      flipDoor(doors, place, tick);
      gone.push(place);
      sim.events.push({ kind: 'cut', door: place, ...told });
    } else if (over === 'thing' && webbed) {
      bareThing(webbed, place, tick, false);
      sim.events.push({ kind: 'bared', web: place, burned: false, ...told });
    }
  }
  cuts.length = 0;
  letDown(sim, rules, gone);
}

/**
 * Adds to `blows` what this character hits on this tick: each enemy once for each use, or each time
 * that a channel works, and with a reckless skill each ally too.
 */
function collect(sim: RunningSim, rules: SimRules, attacker: RunningCharacter): void {
  const fighter = ofCharacter(sim.combat, attacker.id);
  if (attacker.dead || (fighter.action !== 'attack' && fighter.action !== 'channel')) return;
  const skill = skillAt(attacker, fighter.skill);
  if (!isBlow(skill) || !canHit(fighter, skill, sim.tick)) return;
  const area = fighter.area ?? areaOf(attacker, skill, scratch);
  noteCuts(sim, rules, attacker, skill, area);
  for (const target of sim.characters) {
    if (
      target.dead ||
      target === attacker ||
      (!skill.reckless && target.stats.side === attacker.stats.side) ||
      (!skill.channel && fighter.struck.includes(target.id)) ||
      !overlaps(area, target.position.x, target.position.z, target.stats.radius) ||
      !atBlowHeight(area, target.position.y, rules.combat.blowHeight) ||
      // What passes through a dodge has not struck: this use may still hit when that time is over.
      invulnerable(ofCharacter(sim.combat, target.id), sim.tick) ||
      !inSight(sim, attacker, target)
    ) {
      continue;
    }
    if (!fighter.struck.includes(target.id)) fighter.struck.push(target.id);
    const { x, y, z } = attacker.position;
    add(sim, rules, attacker, target, skill, skill, skill.interrupts, false, x, y, z);
  }
}

/** Adds a blow from `x`, `y`, `z` to `blows`, with what it meets. */
function add(
  sim: RunningSim,
  rules: SimRules,
  attacker: RunningCharacter,
  target: RunningCharacter,
  skill: Skill,
  does: Harm,
  interrupts: boolean,
  flies: boolean,
  x: number,
  y: number,
  z: number,
  alight = false,
): void {
  const fighter = ofCharacter(sim.combat, target.id);
  const round = bearing(x, z, target);
  const rear = round <= ROUNDING - cosDegrees(rules.combat.rear.arc / 2);
  blows.push({
    attacker,
    target,
    skill: skill.id,
    does,
    // Read before any hit of this tick has alerted anyone: `resolveHits` tells the senses last.
    ambush: awareness(sim, target.id, attacker.id).stage === 'alerted' ? 1 : skill.ambush,
    quiet: skill.quiet,
    flies,
    alight,
    x,
    y,
    z,
    rear,
    staggered: fighter.action === 'stagger' || fighter.action === 'fall',
    stops: staggers(sim, fighter, interrupts),
    met: meets(sim, target, round, rear),
  });
}

/** The skill of this id, which the character has: an arrow states the one that loosed it. */
function skillOf({ id, skills }: RunningCharacter, skill: string): Skill {
  const found = skills.find((one) => one.id === skill);
  if (!found) throw new Error(`Character ${String(id)} has no skill '${skill}'`);
  return found;
}

/** What the arrow of this skill does, as `createShots` worked it out. */
function shotOf(sim: RunningSim, skill: Skill): Harm {
  const found = sim.shots.get(skill);
  if (!found) throw new Error(`The skill '${skill.id}' looses nothing`);
  return found;
}

/** Adds the arrows that met a body on this tick. Each comes from where it flew from. */
function collectArrows(sim: RunningSim, rules: SimRules): void {
  for (const { arrow, by, target: struck, alight } of sim.arrowHits) {
    const target = ofCharacter(sim.characters, struck);
    const attacker = ofCharacter(sim.characters, by);
    const skill = skillOf(attacker, arrow.skill);
    const does = shotOf(sim, skill);
    const x = target.position.x - arrow.way.x;
    const y = target.position.y - arrow.way.y;
    const z = target.position.z - arrow.way.z;
    add(sim, rules, attacker, target, skill, does, false, true, x, y, z, alight);
  }
}

/**
 * What a blow takes from a body: its damage, by the resistance to its kind, by where it lands and by
 * whether it was expected.
 */
function harmOf({ combat }: SimRules, { target, does, ambush, rear, staggered }: Blow): number {
  // Content promises that only a skill of no damage has no kind of harm.
  const resisted = does.harm === 'none' ? 0 : target.stats.resists[does.harm];
  return (
    does.damage *
    resisted *
    ambush *
    (rear ? combat.rear.damage : 1) *
    (staggered ? combat.staggered.damage : 1)
  );
}

/**
 * A blocked blow takes energy in place of health. The one that takes the last of it breaks the guard.
 * A later one on the same tick was still blocked, and finds nothing to take and nothing to break.
 */
function block(sim: RunningSim, rules: SimRules, blow: Blow): void {
  const { attacker, target, skill, does } = blow;
  const fighter = ofCharacter(sim.combat, target.id);
  const cost = inSteps(does.guardCost * target.stats.guard.costFactor);
  const taken = Math.min(fighter.energy, cost);
  spend(fighter, cost, sim.tick);
  const event = { character: target.id, by: attacker.id, skill, at: placeOf(target) };
  if (cost > 0 && fighter.energy === 0 && fighter.guard.up) {
    lowerGuard(fighter.guard, sim.tick + 1, rules);
    blow.met = 'broken';
    sim.events.push({ kind: 'guardBroken', ...event });
  } else {
    sim.events.push({ kind: 'blocked', ...event, energy: taken });
  }
}

/**
 * Whether it is not heard as it lands: a quiet one that gets through. What meets a guard is steel on
 * steel, whatever the skill.
 */
const hushed = ({ quiet, met }: Blow): boolean => quiet && met === 'body';

/** Deals one blow, and tells what became of it. */
function land(sim: RunningSim, rules: SimRules, blow: Blow): void {
  const { attacker, target, skill, ambush, rear, met, flies } = blow;
  const { fighting } = rules.senses.noise;
  // Whom a hushed blow is heard of is asked once all are dealt: `resolveHits`.
  if (!hushed(blow)) {
    if (!flies) attacker.noise = Math.max(attacker.noise, fighting);
    target.noise = Math.max(target.noise, fighting);
  }
  if (met === 'blocked') {
    block(sim, rules, blow);
    return;
  }
  const event = { character: target.id, by: attacker.id, skill, at: placeOf(target) };
  if (met === 'parried') {
    sim.events.push({ kind: 'parried', ...event });
    return;
  }
  const fighter = ofCharacter(sim.combat, target.id);
  const taken = damage(fighter, harmOf(rules, blow), attacker.id);
  sim.events.push({ kind: 'hit', ...event, damage: taken, rear, ambush: ambush > 1 });
  // What gets through to his body breaks off a leaving and the striking of a light, whether it
  // staggers him or not.
  if (fighter.hand.work === 'leave' || isStriking(fighter)) release(fighter);
}

/**
 * For how long a blow staggers. Poise ignores one whose own stagger is shorter than its least, and
 * scales any other. It has no say in a parry or a broken guard.
 */
function blowStagger({ stats: { poise } }: RunningCharacter, { stagger: seconds }: Harm): number {
  if (secondsToTicks(seconds) < secondsToTicks(poise.least)) return 0;
  return secondsToTicks(seconds * poise.factor);
}

/** Staggers whom this blow stops, if anyone, unless they have no health left. */
function stun(sim: RunningSim, rules: SimRules, blow: Blow): void {
  const { attacker, target, does, stops, met, flies } = blow;
  // A parry turns on the attacker, unless he stands away from it with a bow.
  const parried = met === 'parried';
  if (met === 'blocked' || (parried && flies) || (met === 'body' && !stops)) return;
  const stunned = parried ? attacker : target;
  if (ofCharacter(sim.combat, stunned.id).health <= 0) return;
  const ticks = parried
    ? secondsToTicks(target.stats.guard.parryStagger)
    : met === 'broken'
      ? secondsToTicks(rules.combat.guard.breakStagger)
      : blowStagger(stunned, does);
  stagger(sim, stunned, rules, ticks, (parried ? target : attacker).id);
}

/**
 * Gives what a blow that got through gives, to one who has health left. An arrow that burns sets him
 * alight besides, at once.
 */
function afflict(sim: RunningSim, rules: SimRules, blow: Blow): void {
  const { attacker, target, does, rear, staggered, met, alight } = blow;
  if (met !== 'body' || ofCharacter(sim.combat, target.id).health <= 0) return;
  for (const { effect, on } of does.gives) {
    if (on === 'hit' || (on === 'critical' && (rear || staggered))) {
      give(sim, rules, target, effect, attacker.id);
    }
  }
  const catches = rules.combat.fire?.catches;
  if (alight && catches) give(sim, rules, target, catches.effect, attacker.id);
}

/**
 * Puts the blows on one target in the order of the places that they come from, so that which of them
 * took the last health or broke the guard does not depend on who is listed first. Blows on different
 * targets keep their order, for it decides nothing.
 */
function settle(found: Blow[]): void {
  for (let i = 0; i < found.length; i += 1) {
    for (let j = i + 1; j < found.length; j += 1) {
      const first = found[i] as Blow;
      const later = found[j] as Blow;
      if (later.target !== first.target || !standsBefore(later, first)) continue;
      found[i] = later;
      found[j] = first;
    }
  }
}

/** Collects every hit of the tick, then resolves them together, after movement. */
export function resolveHits(sim: RunningSim): void {
  const { rules } = sim;
  if (!rules) return;
  // Empty already, unless the world threw while an earlier tick was collected.
  blows.length = 0;
  cuts.length = 0;
  for (const attacker of sim.characters) collect(sim, rules, attacker);
  collectArrows(sim, rules);
  if (blows.length > 0) deal(sim, rules);
  // Last, so that a web that falls on this tick has stopped every blow of it, and so that one whom a
  // blow of it has felled does not catch fire.
  if (cuts.length > 0) doCuts(sim, rules);
}

/** Deals the hits of the tick, all of them collected. */
function deal(sim: RunningSim, rules: SimRules): void {
  settle(blows);
  for (const blow of blows) land(sim, rules, blow);
  for (const blow of blows) stun(sim, rules, blow);
  for (const blow of blows) afflict(sim, rules, blow);
  // Whoever was struck and lives knows who did it, whether it got through or not.
  for (const blow of blows) {
    const { attacker, target } = blow;
    if (ofCharacter(sim.combat, target.id).health <= 0) continue;
    // Who lives through a hushed blow cries. Of one who has died of the tick's blows it makes nothing,
    // whichever of them took the last of his health.
    if (hushed(blow)) target.noise = Math.max(target.noise, rules.senses.noise.fighting);
    senseHit(sim, target.id, attacker.id);
  }
  blows.length = 0;
}

/**
 * Counts the dead, after the hits and the effects, so that what one with no health left dealt on
 * this tick stands.
 */
export function countDead(sim: RunningSim): void {
  const { rules } = sim;
  if (!rules) return;
  for (const character of sim.characters) {
    if (character.dead) continue;
    const fighter = ofCharacter(sim.combat, character.id);
    if (fighter.health > 0) continue;
    character.dead = true;
    // One who dies in the air falls on, and lets go of its torch where it lands (`fall.ts`).
    const falls = fighter.action === 'fall';
    if (!falls) letFall(sim, character, rules);
    lowerGuard(fighter.guard, sim.tick + 1, rules);
    if (!falls) release(fighter);
    endEffects(sim, rules, character);
    sim.events.push({
      kind: 'died',
      character: character.id,
      by: fighter.felledBy,
      at: placeOf(character),
    });
  }
}

/**
 * Who is left, at the end of the tick. A run is decided when fewer than two sides have someone alive,
 * or with an exit, when one has left or nobody of the exit's side lives (`exits.ts`). Only a death or
 * a leaving brings that about. It is told once: a reckless blow may still fell someone afterwards,
 * but before that death the run was decided already.
 */
export function stepOutcome(sim: RunningSim): void {
  let happened = false;
  for (const { kind } of sim.events) happened ||= kind === 'died' || kind === 'left';
  if (!happened || !isDecided(sim)) return;
  const left = sim.exits?.left ?? null;
  const lived = ({ id, dead }: SimCharacter): boolean =>
    !dead || sim.events.some((event) => event.kind === 'died' && event.character === id);
  // Whoever has left, nobody had before: from then on a step comes to nothing.
  if (left === null && isDecided(sim, lived)) return;
  const winner: Character['side'] | null =
    left === null
      ? (sim.characters.find(({ dead }) => !dead)?.stats.side ?? null)
      : ofCharacter(sim.characters, left).stats.side;
  sim.events.push({ kind: 'ended', winner });
}
