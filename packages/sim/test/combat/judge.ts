// The rules of combat written a second time, with the angles that the simulation may not take. Each
// tick of a fight is judged from the state before it, the commands and the events, and keeps its own
// account of every guard and dodge.
import { expect } from 'vitest';

import {
  type Area,
  areaOf,
  type Command,
  describeCombat,
  dodgeOf,
  type Fighter,
  guardOf,
  type Intent,
  type Sim,
  type SimEvent,
} from '../../src';
import type { RunningSim } from '../../src/sim';
import { ARENA, distanceTo, inTheWay } from '../walks';
import { world } from './fights';
import { ofKind } from './fixtures';
import { insideByAngles } from './oracle';

/** How often each case came up. */
export const met = {
  ticks: 0,
  attacks: 0,
  hits: 0,
  misses: 0,
  keptOffByAWall: 0,
  fromBehind: 0,
  /** A hit that counted for more, on one not alerted to its attacker. */
  ambushes: 0,
  /** A hit of a skill that could have, on one who was. */
  ambushesTooLate: 0,
  /** A blow on a committed attacker that did not stop it. */
  traded: 0,
  /** Two who hit each other on the same tick. */
  struckEachOther: 0,
  twoHitsOnATick: 0,
  twoHitsOnOne: 0,
  staggeredBeforeCommitment: 0,
  interruptedAfterCommitment: 0,
  staggeredInRecovery: 0,
  staggeredIdle: 0,
  feints: 0,
  refusedForEnergy: 0,
  refusedForCooldown: 0,
  refusedForTarget: 0,
  refusedAsUnknown: 0,
  deaths: 0,
  bothSidesDyingOnATick: 0,
  endings: 0,
  guardsRaised: 0,
  raisedWithAWindow: 0,
  raisedTooSoonForAWindow: 0,
  /** A guard that was held through an attack, a dodge or a stagger coming up again. */
  heldGuardRaisedAgain: 0,
  blocks: 0,
  parries: 0,
  parriesOfAnInterrupt: 0,
  twoParriesOnATick: 0,
  parriedOneAndHitByAnother: 0,
  guardBreaks: 0,
  guardEmptiedExactly: 0,
  hitFromTheSideOfAGuard: 0,
  hitFromBehindAGuard: 0,
  dodges: 0,
  dodgesOutOfAWindup: 0,
  dodgesFromAGuard: 0,
  dodgesBackwards: 0,
  dodgesAsAStaggerEnds: 0,
  dodgesCutShort: 0,
  dodgesRefused: 0,
  blowsThroughADodge: 0,
  hitsInADodge: 0,
  leapTicks: 0,
  leapTicksCutShort: 0,
  startedLate: 0,
  replacedWhileWaiting: 0,
  droppedAfterWaiting: 0,
  refusedAfterWaiting: 0,
};

export interface Before {
  readonly fighter: Fighter;
  readonly x: number;
  readonly z: number;
  readonly facing: { readonly x: number; readonly z: number };
  readonly dead: boolean;
  readonly request: Intent['request'];
}

export const snapshot = (sim: Sim): Before[] =>
  sim.characters.map(({ id, position, facing, dead, intent }) => ({
    fighter: describeCombat(sim, id),
    x: position.x,
    z: position.z,
    facing: { ...facing },
    dead,
    request: intent.request,
  }));

/** A guard, a dodge and whom one is alerted to, followed from the commands and the events alone. */
interface Shadow {
  /** The ids of those it was alerted to when the last tick ended. */
  readonly alertedTo: Set<number>;
  held: boolean;
  up: boolean;
  since: number;
  /** The first tick on which it was down. */
  downFrom: number;
  /** The tick of the newest press that can still open a window. */
  pressedAt: number;
  window: boolean;
  dodgedAt: number;
  /** As it was when the character moved, before any blow. */
  upAtMove: boolean;
}

export interface Judge {
  readonly shadows: Shadow[];
  /** Who each use of a skill has struck, by attacker and the tick it started. */
  readonly struck: Map<string, number[]>;
}

// These run many times on every tick of hundreds of fights, and `expect` is slow: it is asked only
// about what differs.
const agree = (actual: unknown, due: unknown, what?: string): void => {
  if (JSON.stringify(actual) !== JSON.stringify(due)) expect(actual, what).toEqual(due);
};
const near = (actual: number, due: number, what?: string): void => {
  if (!(Math.abs(actual - due) < 5e-4)) expect(actual, what).toBeCloseTo(due, 3);
};
const atMost = (actual: number, most: number, what?: string): void => {
  if (!(actual <= most)) expect(actual, what).toBeLessThanOrEqual(most);
};

export const createJudge = (sim: Sim): Judge => ({
  shadows: sim.characters.map(() => ({
    alertedTo: new Set<number>(),
    held: false,
    up: false,
    since: 0,
    downFrom: -Infinity,
    pressedAt: -Infinity,
    window: false,
    dodgedAt: -Infinity,
    upAtMove: false,
  })),
  struck: new Map(),
});

type Blow = Extract<SimEvent, { kind: 'hit' | 'blocked' | 'parried' | 'guardBroken' }>;

const blowsOf = (sim: Sim): Blow[] =>
  sim.events.filter((event): event is Blow =>
    ['hit', 'blocked', 'parried', 'guardBroken'].includes(event.kind),
  );

const at = <T>(list: readonly T[], index: number): T => {
  const found = list[index];
  if (found === undefined) throw new Error(`Nothing at ${String(index)}`);
  return found;
};

/** Whether this character began a skill, a dodge or a feint on this tick. */
const began = (sim: Sim, id: number, ...kinds: SimEvent['kind'][]): boolean =>
  sim.events.some(
    (event) => kinds.includes(event.kind) && 'character' in event && event.character === id,
  );

/** What it was busy with from before, and still is. */
const carried = (sim: Sim, { fighter, dead }: Before): Fighter['action'] =>
  !dead && fighter.until > sim.tick ? fighter.action : 'free';

/** Whether it is busy once the commands of this tick have been taken. */
const busy = (sim: Sim, was: Before, id: number): boolean =>
  carried(sim, was) !== 'free' || began(sim, id, 'skillStarted', 'dodged', 'feinted');

/** Whether it was in a windup that this tick did not commit. */
const windingUp = (sim: Sim, was: Before): boolean =>
  carried(sim, was) === 'attack' && !was.fighter.committed && sim.tick < was.fighter.commitsAt;

const lower = (shadow: Shadow, from: number): void => {
  shadow.up = false;
  shadow.downFrom = from;
};

/** Follows each guard up to the moment the characters move. */
function followGuards(sim: Sim, before: readonly Before[], { shadows }: Judge): void {
  const { tick } = sim;
  for (const { id, intent } of sim.characters) {
    const was = at(before, id);
    const shadow = at(shadows, id);
    if (was.dead) continue;
    const press = intent.guard && !shadow.held;
    shadow.held = intent.guard;
    const dodged = began(sim, id, 'dodged');
    if (dodged || began(sim, id, 'skillStarted')) {
      if (shadow.up) {
        // A raised guard stays up for at least 12 ticks, whatever is asked.
        expect(tick - shadow.since).toBeGreaterThanOrEqual(12);
        if (dodged) met.dodgesFromAGuard += 1;
        lower(shadow, tick);
      }
      if (dodged) shadow.dodgedAt = tick;
    }
    if (press) shadow.pressedAt = !dodged && windingUp(sim, was) ? -Infinity : tick;
    if (shadow.up) {
      if (!intent.guard && tick - shadow.since >= 12) lower(shadow, tick);
    } else if (intent.guard && !busy(sim, was, id)) {
      const fresh = tick - shadow.pressedAt <= 12;
      shadow.up = true;
      shadow.since = tick;
      shadow.window = fresh && tick - shadow.downFrom >= 45;
      shadow.pressedAt = -Infinity;
      met.guardsRaised += 1;
      if (shadow.window) met.raisedWithAWindow += 1;
      else if (fresh) met.raisedTooSoonForAWindow += 1;
      else met.heldGuardRaisedAgain += 1;
    }
    shadow.upAtMove = shadow.up;
  }
}

/** Whether no hit can land on this character on this tick. */
const safe = (sim: Sim, before: readonly Before[], { shadows }: Judge, id: number): boolean =>
  sim.tick - at(shadows, id).dodgedAt < 15 && !at(before, id).dead;

/** The attack that a character was still in after the commands of this tick, or nothing. */
function running(sim: Sim, was: Before, id: number): Fighter | null {
  if (carried(sim, was) !== 'attack' || began(sim, id, 'feinted', 'dodged')) return null;
  return was.fighter;
}

/** Where the attack of this tick lands: the fixed area, or the cone at the character now. */
function areaNow(sim: Sim, attack: Fighter, id: number): Area {
  const character = sim.characters[id];
  const skill = character?.skills[attack.skill];
  if (!character || !skill) throw new Error('No character or skill');
  return attack.area ?? areaOf(character, skill);
}

/** Those that each attacker must strike on this tick, and nobody else. */
function judgeAreas(sim: Sim, before: readonly Before[], judge: Judge): void {
  const blows = blowsOf(sim);
  for (const attacker of sim.characters) {
    const attack = running(sim, at(before, attacker.id), attacker.id);
    const active = attack && attack.activeAt <= sim.tick && sim.tick < attack.recoversAt;
    const by = blows.filter((blow) => blow.by === attacker.id).map((blow) => blow.character);
    if (!active) {
      agree(by, []);
      continue;
    }
    const already = attack.struck;
    const area = areaNow(sim, attack, attacker.id);
    for (const target of sim.characters) {
      const enemy = target.stats.side !== attacker.stats.side && !at(before, target.id).dead;
      const inside = insideByAngles(
        area,
        target.position.x,
        target.position.z,
        target.stats.radius,
      );
      if (inside === 'edge') continue;
      const middle = (of: typeof target) => ({
        x: of.position.x,
        y: of.stats.height / 2,
        z: of.position.z,
      });
      const seen = world.lineOfSight(middle(attacker), middle(target));
      const reached = enemy && inside && seen && !already.includes(target.id);
      const through = reached && safe(sim, before, judge, target.id);
      agree(by.includes(target.id), reached && !through, `${String(attacker.id)} on a target`);
      if (through) met.blowsThroughADodge += 1;
      if (enemy && inside && !seen) met.keptOffByAWall += 1;
    }
    // One use strikes a character once at most.
    const use = `${String(attacker.id)}/${String(attack.since)}`;
    const all = [...(judge.struck.get(use) ?? []), ...by];
    agree(new Set(all).size, all.length);
    judge.struck.set(use, all);
    if (sim.tick === attack.recoversAt - 1) {
      met.attacks += 1;
      if (all.length === 0) met.misses += 1;
    }
  }
}

/** How far round from the target's facing the attacker stands, from 0 to half a turn. */
function offOf(sim: Sim, { by, character }: Blow): number {
  const attacker = at(sim.characters, by);
  const target = at(sim.characters, character);
  const towards = Math.atan2(
    attacker.position.z - target.position.z,
    attacker.position.x - target.position.x,
  );
  const off = Math.abs(towards - Math.atan2(target.facing.z, target.facing.x));
  return off > Math.PI ? 2 * Math.PI - off : off;
}

const skillOf = (sim: Sim, { by, skill }: Blow) => {
  const found = at(sim.characters, by).skills.find(({ id }) => id === skill);
  if (!found) throw new Error('A blow with no skill');
  return found;
};

/** What became of each blow, and what it took. Gives the energy that blocks cost each character. */
function judgeBlows(sim: Sim, before: readonly Before[], { shadows }: Judge): number[] {
  const blows = blowsOf(sim);
  const health = before.map(({ fighter }) => fighter.health);
  const energy = before.map(({ fighter }) => fighter.energy);
  const cost = before.map(() => 0);
  const broken = new Set<number>();
  for (const blow of blows) {
    const target = at(sim.characters, blow.character);
    const shadow = at(shadows, blow.character);
    const skill = skillOf(sim, blow);
    const off = offOf(sim, blow);
    const half = (target.stats.guard.arc * Math.PI) / 360;
    // On the very edge of an arc either is right, so there the blow says which it was.
    const onRear = Math.abs(off - (2 * Math.PI) / 3) < 1e-6;
    const rear = onRear && blow.kind === 'hit' ? blow.rear : off > (2 * Math.PI) / 3;
    const covered =
      shadow.up && !rear && (Math.abs(off - half) < 1e-6 ? blow.kind !== 'hit' : off < half);
    const left = energy[blow.character] ?? 0;
    const price = skill.guardCost * target.stats.guard.costFactor;
    if (!covered) {
      expect(blow.kind).toBe('hit');
    } else if (shadow.window && sim.tick - shadow.since < 12) {
      expect(blow.kind).toBe('parried');
      met.parries += 1;
      if (skill.interrupts) met.parriesOfAnInterrupt += 1;
    } else {
      const empties = price > 0 && left - price < 1e-6 && !broken.has(blow.character);
      expect(blow.kind).toBe(empties ? 'guardBroken' : 'blocked');
      if (blow.kind === 'blocked') {
        met.blocks += 1;
        expect(blow.energy).toBeCloseTo(Math.min(left, price), 3);
      } else {
        met.guardBreaks += 1;
        broken.add(blow.character);
        if (Math.abs(left - price) < 1e-6) met.guardEmptiedExactly += 1;
      }
      energy[blow.character] = Math.max(0, left - price);
      cost[blow.character] = (cost[blow.character] ?? 0) + price;
    }
    if (blow.kind === 'hit') {
      expect(blow.rear).toBe(rear);
      // It counts for more on one who did not know of this attacker before the tick's blows.
      const unaware = !shadow.alertedTo.has(blow.by);
      const factor = unaware ? skill.ambush : 1;
      expect(blow.ambush).toBe(factor > 1);
      const most = skill.damage * factor * (rear ? 1.5 : 1);
      const due = Math.min(health[blow.character] ?? 0, most);
      expect(blow.damage).toBe(due);
      if (factor > 1) met.ambushes += 1;
      else if (skill.ambush > 1) met.ambushesTooLate += 1;
      health[blow.character] = (health[blow.character] ?? 0) - due;
      met.hits += 1;
      if (rear) met.fromBehind += 1;
      if (shadow.up) met[rear ? 'hitFromBehindAGuard' : 'hitFromTheSideOfAGuard'] += 1;
      if (sim.tick - shadow.dodgedAt < 27) met.hitsInADodge += 1;
      if (blows.some((other) => other.by === blow.character && other.character === blow.by)) {
        met.struckEachOther += 1;
      }
    }
  }
  if (ofKind(sim.events, 'hit').length > 1) met.twoHitsOnATick += 1;
  const parried = ofKind(sim.events, 'parried');
  if (parried.length > 1) met.twoParriesOnATick += 1;
  if (ofKind(sim.events, 'hit').some((hit) => parried.some((p) => p.character === hit.character))) {
    met.parriedOneAndHitByAnother += 1;
  }
  for (const { id } of sim.characters) agree(describeCombat(sim, id).health, health[id]);
  return cost;
}

/** Whom the blows of this tick stagger, and for how long at least. */
function judgeStaggers(sim: Sim, before: readonly Before[]): void {
  const blows = blowsOf(sim);
  for (const { id, dead } of sim.characters) {
    const was = at(before, id);
    const staggers = ofKind(sim.events, 'staggered').filter((each) => each.character === id);
    const taken = blows.filter((blow) => blow.character === id && blow.kind === 'hit');
    if (taken.length > 1) met.twoHitsOnOne += 1;
    const attack = running(sim, was, id);
    const committed = Boolean(attack && (attack.committed || sim.tick >= attack.commitsAt));
    const recovering = Boolean(attack && sim.tick >= attack.recoversAt);
    const trading = committed && !recovering;
    const stunning = blows.flatMap((blow) => {
      // A parry turns on the attacker.
      if (blow.kind === 'parried') {
        const { parryStagger } = at(sim.characters, blow.character).stats.guard;
        return blow.by === id ? [{ by: blow.character, ticks: Math.round(60 * parryStagger) }] : [];
      }
      if (blow.character !== id || blow.kind === 'blocked') return [];
      if (blow.kind === 'guardBroken') return [{ by: blow.by, ticks: 60 }];
      const skill = skillOf(sim, blow);
      const stops = skill.interrupts || !trading;
      if (!stops) met.traded += 1;
      return stops ? [{ by: blow.by, ticks: Math.round(skill.stagger * 60) }] : [];
    });
    const due = dead || was.dead ? [] : stunning;
    agree(
      staggers.map(({ by }) => by),
      due.map(({ by }) => by),
    );
    if (due.length === 0) continue;
    const longest = Math.max(...due.map(({ ticks }) => ticks));
    const { action, until } = describeCombat(sim, id);
    expect(action).toBe('stagger');
    expect(until).toBeGreaterThanOrEqual(sim.tick + 1 + longest);
    if (carried(sim, was) === 'free' && !busy(sim, was, id)) {
      expect(until).toBe(sim.tick + 1 + longest);
    }
    if (trading) met.interruptedAfterCommitment += 1;
    else if (recovering) met.staggeredInRecovery += 1;
    else if (attack ?? began(sim, id, 'skillStarted')) met.staggeredBeforeCommitment += 1;
    else met.staggeredIdle += 1;
  }
}

/** A blow that stops or kills a character takes its guard down from the next tick. */
function judgeGuardsAfterBlows(sim: Sim, { shadows }: Judge): void {
  for (const { id } of sim.characters) {
    const shadow = at(shadows, id);
    if (shadow.up && began(sim, id, 'staggered', 'died')) lower(shadow, sim.tick + 1);
    const guard = guardOf(sim, id);
    const due = {
      elapsed: sim.tick - shadow.since,
      parrying: shadow.window && sim.tick - shadow.since < 12,
    };
    agree(guard, shadow.up ? due : null);
    const dodge = dodgeOf(sim, id);
    if (dodge) agree(dodge.invulnerable, sim.tick - shadow.dodgedAt < 15);
  }
}

/** Energy is what was paid at commitment, for a feint, a dodge, a block or a held guard, or else what returned. */
function judgeEnergy(sim: Sim, before: readonly Before[], judge: Judge, blocks: number[]): void {
  for (const { id, stats, skills, dead } of sim.characters) {
    const { fighter } = at(before, id);
    const now = describeCombat(sim, id);
    let paid = blocks[id] ?? 0;
    for (const each of ofKind(sim.events, 'committed')) {
      if (each.character === id) {
        paid += skills.find((skill) => skill.id === each.skill)?.energy ?? 0;
      }
    }
    if (began(sim, id, 'feinted')) paid += 10;
    if (began(sim, id, 'dodged')) paid += 25;
    const { up, since } = at(judge.shadows, id);
    const returns = !dead && !up && sim.tick - fighter.spentAt > 60;
    // Its first 12 ticks are free.
    const drains = !dead && up && sim.tick - since >= 12;
    const { drain = 0 } = (sim as RunningSim).rules?.combat.guard ?? {};
    const left = Math.max(0, fighter.energy - paid - (drains ? drain / 60 : 0));
    const due = returns && paid === 0 ? Math.min(stats.energy, left + 20 / 60) : left;
    near(now.energy, due);
    atMost(-now.energy, 0);
    atMost(now.energy, stats.energy);
  }
}

/** How far a character may go on this tick. */
function mayMove(sim: Sim, was: Before, judge: Judge, id: number): number {
  const { stats, skills } = at(sim.characters, id);
  const shadow = at(judge.shadows, id);
  const before = carried(sim, was);
  if (was.dead || before === 'stagger') return 0;
  if (before === 'dodge' || began(sim, id, 'dodged')) {
    return sim.tick - shadow.dodgedAt < 18 ? stats.dodge.distance / 18 : 0;
  }
  if (began(sim, id, 'skillStarted') || before === 'attack' || before === 'feint') {
    const place = began(sim, id, 'skillStarted')
      ? describeCombat(sim, id).skill
      : was.fighter.skill;
    // One struck on the tick its attack started has already lost it.
    const skill = skills[place];
    if (!skill) return (stats.speed.walk * 1) / 60;
    const { activeAt, recoversAt } = was.fighter;
    const leaping =
      before === 'attack' &&
      !began(sim, id, 'feinted') &&
      skill.leap > 0 &&
      activeAt <= sim.tick &&
      sim.tick < recoversAt;
    return leaping
      ? skill.leap / (recoversAt - activeAt)
      : (skill.walkShare * stats.speed.walk) / 60;
  }
  return (shadow.upAtMove ? 0.6 * stats.speed.walk : stats.speed.run) / 60;
}

/** What holds for every body on every tick. */
function judgeBodies(sim: Sim, before: readonly Before[], judge: Judge): void {
  for (const { id, stats, position, facing, dead } of sim.characters) {
    const was = at(before, id);
    const moved = Math.hypot(position.x - was.x, position.z - was.z);
    const most = mayMove(sim, was, judge, id);
    atMost(moved, most + 1e-9, `${String(id)} moved on ${String(sim.tick)}`);
    const acted = sim.events.some(
      (event) =>
        'character' in event &&
        event.character === id &&
        ['skillStarted', 'committed', 'feinted', 'dodged'].includes(event.kind),
    );
    if (was.dead || carried(sim, was) === 'stagger') {
      agree([moved, facing, acted], [0, was.facing, false]);
    }
    const dodging = carried(sim, was) === 'dodge' || began(sim, id, 'dodged');
    const attack = running(sim, was, id);
    if (dodging || attack?.committed) agree(facing, was.facing);
    if (dodging && most > 0) {
      const { x, z } = describeCombat(sim, id).dodge;
      // It never turns back on itself.
      atMost(-((position.x - was.x) * x + (position.z - was.z) * z), 1e-9);
      if (moved < most - 1e-6) met.dodgesCutShort += 1;
    }
    const skill = attack && at(sim.characters, id).skills[attack.skill];
    if (skill && skill.leap > 0 && most > 0.1) {
      met.leapTicks += 1;
      if (moved < most - 1e-6) met.leapTicksCutShort += 1;
    }
    if (dead) continue;
    // Never in a wall, nor in another body.
    const inWall = inTheWay(ARENA.boxes, stats.height).some(
      (box) => distanceTo(box, position) <= stats.radius + 0.01 - 1e-6,
    );
    const inBody = sim.characters.some(
      (other) =>
        other.id !== id &&
        !other.dead &&
        Math.hypot(other.position.x - position.x, other.position.z - position.z) <=
          stats.radius + other.stats.radius + 0.01 - 1e-6,
    );
    if (inWall || inBody) {
      expect.fail(`${String(id)} is inside a ${inWall ? 'wall' : 'body'} on ${String(sim.tick)}`);
    }
  }
}

/**
 * A request waits only while it cannot start, and no longer than 12 ticks. What is begun was asked
 * for no more than 12 ticks ago.
 */
function judgeRequests(
  sim: Sim,
  before: readonly Before[],
  judge: Judge,
  commands: readonly Command[],
): void {
  const { tick } = sim;
  for (const { id, intent, facing } of sim.characters) {
    const was = at(before, id);
    if (was.dead) continue;
    const shadow = at(judge.shadows, id);
    const locked = shadow.upAtMove && shadow.since < tick && tick - shadow.since < 12;
    const age = tick - intent.requestedAt;
    const asked = commands.some(
      (command) => command.character === id && (command.kind === 'use' || command.kind === 'dodge'),
    );
    if (asked && was.request !== 'none') met.replacedWhileWaiting += 1;
    const started = began(sim, id, 'skillStarted', 'dodged');
    const refused = ofKind(sim.events, 'refused').some(
      (event) => event.character === id && intent.request === 'none',
    );
    if (started) {
      atMost(age, 12);
      if (age > 0) met.startedLate += 1;
    }
    if (refused && age > 0 && was.request !== 'none') met.refusedAfterWaiting += 1;
    if (intent.request !== 'none') {
      atMost(age, 12);
      const free = !busy(sim, was, id);
      const startable = intent.request === 'use' ? free : free || windingUp(sim, was);
      agree(startable && !locked, false, `${String(id)} waits for a ${intent.request}`);
    } else if (was.request !== 'none' && !asked && !started && !refused) {
      expect(age).toBe(13);
      met.droppedAfterWaiting += 1;
    }
    if (began(sim, id, 'dodged')) {
      // Only one who is free, guarding or winding up can begin a dodge.
      agree(carried(sim, was) === 'free' || windingUp(sim, was), true);
      met.dodges += 1;
      if (windingUp(sim, was)) met.dodgesOutOfAWindup += 1;
      if (was.fighter.action === 'stagger' && was.fighter.until === tick) {
        met.dodgesAsAStaggerEnds += 1;
      }
      const { x, z } = describeCombat(sim, id).dodge;
      const standing = intent.move.x === 0 && intent.move.z === 0;
      if (standing) met.dodgesBackwards += 1;
      expect([x, z]).toEqual(standing ? [-facing.x, -facing.z] : [intent.move.x, intent.move.z]);
    }
  }
}

/** Every change of a stage is told: so who is alerted to whom is known without asking the senses. */
function followStages(sim: Sim, { shadows }: Judge): void {
  for (const { character, other, stage } of ofKind(sim.events, 'noticed')) {
    const { alertedTo } = at(shadows, character);
    if (stage === 'alerted') alertedTo.add(other);
    else alertedTo.delete(other);
  }
}

function count(sim: Sim): void {
  met.ticks += 1;
  met.feints += ofKind(sim.events, 'feinted').length;
  for (const { reason, skill } of ofKind(sim.events, 'refused')) {
    if (skill === null) met.dodgesRefused += 1;
    else if (reason === 'energy') met.refusedForEnergy += 1;
    else if (reason === 'cooldown') met.refusedForCooldown += 1;
    else if (reason === 'target') met.refusedForTarget += 1;
    else met.refusedAsUnknown += 1;
  }
  const died = ofKind(sim.events, 'died');
  met.deaths += died.length;
  const sides = new Set(died.map(({ character }) => sim.characters[character]?.stats.side));
  if (sides.size > 1) met.bothSidesDyingOnATick += 1;
  met.endings += ofKind(sim.events, 'ended').length;
}

/** Judges the tick that `sim` has just taken. */
export function judgeTick(
  judge: Judge,
  sim: Sim,
  before: readonly Before[],
  commands: readonly Command[],
): void {
  followGuards(sim, before, judge);
  judgeAreas(sim, before, judge);
  const blocks = judgeBlows(sim, before, judge);
  judgeStaggers(sim, before);
  judgeGuardsAfterBlows(sim, judge);
  judgeEnergy(sim, before, judge, blocks);
  judgeBodies(sim, before, judge);
  judgeRequests(sim, before, judge, commands);
  followStages(sim, judge);
  count(sim);
}
