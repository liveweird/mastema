// What a character is doing: an attack through its windup, active phase and recovery, what a feint
// leaves behind, a dodge and a stagger, and when what it asks for begins. What a channelled skill does
// while it works is in channel.ts. docs/design/combat.md says the same in words.
import type { Item, Skill } from '@mastema/contracts';

import { fits } from '../arms';
import { letFall, stowedOf, throwTorch, torchOf } from '../carried';
import { throwFlask } from '../flasks';
import { ofCharacter, placeOf, type RunningCharacter, type SimCharacter } from '../characters';
import { endEffects, give, isTreatable } from '../effects';
import { hasLeft } from '../exits';
import { carriedOf, itemAt, placeOfItem } from '../finds';
import { rollOut } from '../fires';
import { arrowsOf } from '../projectiles';
import { hasNoticed, type Phase } from '../senses';
import type { RunningSim, Sim, SimRules } from '../sim';
import { secondsToTicks } from '../time';
import { type Area, areaOf, emptyArea, withinBlowHeight } from './areas';
import { expire, forget } from './buffer';
import { createHeld, type Held, hold, stepChannel } from './channel';
import { beginDodge, createDodge, type DodgeState } from './dodge';
import { spend } from './energy';
import { createFall, type FallState } from './fall';
import {
  beginDrink,
  beginSwap,
  beginWield,
  beginWork,
  createHand,
  finishWork,
  type HandState,
  leavesOff,
  litMeanwhile,
  needsTorch,
  tellSparks,
} from './hand';
import {
  createGuard,
  type GuardState,
  keepPress,
  locked,
  lowerGuard,
  pressed,
  spendPress,
  stepGuard,
} from './guard';

/** The guard, where a skill is asked about by its id. */
const GUARD = 'guard';

export type AttackPhase = Exclude<Phase, 'none'>;

/** Why a skill, a feint, a dodge or a hand's work was not done. */
export type Refusal =
  | 'unknown'
  | 'cooldown'
  | 'energy'
  | 'target'
  | 'held'
  | 'supplies'
  | 'unhurt'
  | 'nothing'
  /** He can carry no more of what lies there. */
  | 'full'
  /** Something is in the way of a door that would shut. */
  | 'blocked'
  /** The torch is in the hand that the guard, or the skill, needs. */
  | 'hands';

/** What one character's fighting has got to. Plain data, for the hash walks it. */
export interface Fighter {
  health: number;
  /** The id of the one that took the last of its health; `null` for nobody, or while it has some. */
  felledBy: number | null;
  energy: number;
  /** The tick on which it last spent energy. */
  spentAt: number;
  /**
   * What it is busy with. One who only guards is `free`, and so are the dead: `dead` is on the
   * character. A channelled skill is an `attack` in its windup and its recovery, and a `channel`
   * while it works.
   */
  action: 'free' | 'attack' | 'channel' | 'feint' | 'stagger' | 'dodge' | 'interact' | 'fall';
  /** The tick on which the action began. */
  since: number;
  /** The first tick on which the action is over. For a fall: that on which it lands. */
  until: number;
  /** For an attack: the tick on which it is committed. */
  commitsAt: number;
  /** For an attack: the first tick on which it can hit. For a dodge: the first on which it moves. */
  activeAt: number;
  /**
   * For an attack or a dodge: the first tick of its recovery. A channel may still work on that tick,
   * and moves it when it is broken off.
   */
  recoversAt: number;
  committed: boolean;
  /** The skill of an attack, or of the one a feint dropped, as its place among the skills; or -1. */
  skill: number;
  /** The id of the one that a skill with the target aim turns to; or -1. */
  target: number;
  /** The area of an attack once it lies still on the floor. Until then it goes with the character. */
  area: Area | null;
  /** The ids of those that this use has hit. */
  readonly struck: number[];
  /** For each skill, by its place, the tick from which it can be used again. */
  readonly readyAt: number[];
  readonly guard: GuardState;
  readonly dodge: DodgeState;
  readonly fall: FallState;
  readonly held: Held;
  /** What its hand is at. */
  readonly hand: HandState;
  /** What is left of its bandages. Its arrows are among those of the run. */
  readonly supplies: { bandages: number };
}

export function createFighter({ stats, skills }: SimCharacter): Fighter {
  return {
    health: stats.health,
    felledBy: null,
    energy: stats.energy,
    spentAt: 0,
    action: 'free',
    since: 0,
    until: 0,
    commitsAt: 0,
    activeAt: 0,
    recoversAt: 0,
    committed: false,
    skill: -1,
    target: -1,
    area: null,
    struck: [],
    readyAt: skills.map(() => 0),
    guard: createGuard(),
    dodge: createDodge(),
    fall: createFall(),
    held: createHeld(),
    hand: createHand(),
    supplies: { bandages: stats.supplies.bandages },
  };
}

/** The skill at a place among a character's skills. */
export function skillAt({ skills }: SimCharacter, place: number): Skill {
  const skill = skills[place];
  if (!skill) throw new Error(`There is no skill ${String(place)}`);
  return skill;
}

/** Which part of its attack or dodge a fighter is in on this tick. */
export function phaseOf(fighter: Fighter, tick: number): AttackPhase {
  if (fighter.action === 'channel') return 'active';
  if (tick < fighter.activeAt) return 'windup';
  return tick < fighter.recoversAt ? 'active' : 'recovery';
}

/** Ends whatever the fighter is doing and leaves it free. */
export function release(fighter: Fighter): void {
  fighter.action = 'free';
  fighter.committed = false;
  fighter.skill = -1;
  fighter.target = -1;
  fighter.area = null;
  fighter.hand.work = 'none';
  fighter.hand.thing = -1;
  fighter.hand.noise = 0;
}

/**
 * The enemy that a skill with the target aim goes for: of those the character has noticed and whom a
 * blow reaches by their height, or who is in a fall and so may come to it, the nearest to the point
 * it aims at, within the target radius. Of two as near, the lower id. -1 when there is none. One who
 * has not aimed looks about where it stands.
 */
function targetOf(sim: RunningSim, character: RunningCharacter, rules: SimRules): number {
  const { id, intent, position, stats } = character;
  const x = intent.aiming ? intent.aim.x : position.x;
  const z = intent.aiming ? intent.aim.z : position.z;
  let found = -1;
  let nearest = Infinity;
  for (const other of sim.characters) {
    if (other.dead || other.stats.side === stats.side || !hasNoticed(sim, id, other.id)) continue;
    if (
      !withinBlowHeight(position.y, other.position.y, rules.combat.blowHeight) &&
      ofCharacter(sim.combat, other.id).action !== 'fall'
    ) {
      continue;
    }
    const dx = other.position.x - x;
    const dz = other.position.z - z;
    const far = Math.sqrt(dx * dx + dz * dz);
    if (far <= rules.combat.targetRadius && far < nearest) {
      found = other.id;
      nearest = far;
    }
  }
  return found;
}

const placeAmongSkills = ({ skills }: SimCharacter, id: string): number => {
  for (let place = 0; place < skills.length; place += 1) {
    if (skills[place]?.id === id) return place;
  }
  return -1;
};

/** Why the skill at `place` cannot be started on the tick `tick`, or `null`. */
function hindrance(
  sim: RunningSim,
  character: RunningCharacter,
  rules: SimRules,
  place: number,
  tick: number,
): Refusal | null {
  if (place < 0) return 'unknown';
  const fighter = ofCharacter(sim.combat, character.id);
  const skill = skillAt(character, place);
  if (tick < (fighter.readyAt[place] ?? 0)) return 'cooldown';
  if (skill.treats && fighter.supplies.bandages <= 0) return 'supplies';
  if (skill.ammunition !== null && arrowsOf(sim, character.id, skill.ammunition) === 0) {
    return 'supplies';
  }
  if (skill.treats && !isTreatable(sim, rules, character.id)) return 'unhurt';
  if (skill.needsHand && torchOf(sim, character.id)) return 'hands';
  if (fighter.energy < skill.energy) return 'energy';
  if (skill.aim.kind === 'target' && targetOf(sim, character, rules) < 0) return 'target';
  return null;
}

/**
 * Why an item of the rules cannot be drunk, changed to or thrown, or `null`. A drink that only heals
 * is refused in full health, and one that gives an effect only to a character that has none of it. A
 * weapon is refused to one whom it does not fit, and a flask to one whom a brain commands.
 */
function itemHindrance(
  sim: RunningSim,
  { id, stats, control }: SimCharacter,
  { id: what, drink, throw: thrown }: Item,
): Refusal | null {
  if (thrown && control === 'brain') return 'unknown';
  if (carriedOf(sim, id, what) === 0) return 'supplies';
  if (thrown) return null;
  if (!drink) return fits(sim, id, what) ? null : 'unknown';
  if (drink.gives !== null) return null;
  return ofCharacter(sim.combat, id).health < stats.health ? null : 'unhurt';
}

/** Why a dodge cannot be started, or `null`. */
function dodgeHindrance({ stats, canDodge }: SimCharacter, fighter: Fighter): Refusal | null {
  if (!canDodge) return 'held';
  return fighter.energy < stats.dodge.energy ? 'energy' : null;
}

/**
 * Why a character would be refused a skill, an item, `guard`, or with `null` a dodge, asked for on
 * the next tick, or `null`. For the skill row of the picture: it is what `step` itself asks. It does
 * not say whether the character is free.
 */
export function refusalOf(sim: Sim, character: number, skill: string | null): Refusal | null {
  const running = sim as RunningSim;
  const who = ofCharacter(running.characters, character);
  if (skill === null) return dodgeHindrance(who, ofCharacter(running.combat, character));
  if (skill === GUARD) return torchOf(running, character) ? 'hands' : null;
  // A simulation with characters has rules.
  const rules = running.rules as SimRules;
  const place = placeAmongSkills(who, skill);
  // By its id, not its place, for the picture asks on every frame.
  const item = place < 0 ? rules.items?.[skill] : undefined;
  if (item) return itemHindrance(running, who, item);
  return hindrance(running, who, rules, place, running.tick + 1);
}

/**
 * Tells that a skill, or with `null` a dodge, was not done. `interact`, `drop`, `throw` and `guard`
 * stand for what is no skill.
 */
function refuse(
  sim: RunningSim,
  character: RunningCharacter,
  skill: string | null,
  reason: Refusal,
): void {
  sim.events.push({
    kind: 'refused',
    character: character.id,
    skill,
    reason,
    at: placeOf(character),
  });
}

/** The point of no return: the energy is paid, the facing locks and the cooldown starts. */
function commit(sim: RunningSim, character: RunningCharacter, fighter: Fighter): void {
  const skill = skillAt(character, fighter.skill);
  fighter.committed = true;
  spend(fighter, skill.energy, sim.tick);
  fighter.readyAt[fighter.skill] = sim.tick + secondsToTicks(skill.cooldown);
  // A circle that still follows the aim comes to rest, as a cone does with the facing.
  if (skill.aim.kind === 'circle') fighter.area ??= areaOf(character, skill);
  sim.events.push({
    kind: 'committed',
    character: character.id,
    skill: skill.id,
    at: placeOf(character),
  });
}

/**
 * Sets its hand to drinking the item that was asked for, or to changing to that weapon or from it, or
 * throws it at once, or says why not.
 */
function startItem(
  sim: RunningSim,
  character: RunningCharacter,
  rules: SimRules,
  id: string,
  place: number,
): void {
  const item = itemAt(rules, place);
  const reason = itemHindrance(sim, character, item);
  if (reason) {
    refuse(sim, character, id, reason);
    return;
  }
  const fighter = ofCharacter(sim.combat, character.id);
  lowerGuard(fighter.guard, sim.tick, rules);
  if (item.wield) beginWield(sim, character, fighter, place, item.wield);
  else if (item.drink) beginDrink(sim, character, fighter, place, item.drink);
  else if (item.throw) throwFlask(sim, character, rules, item.id);
}

/**
 * Starts the skill that was asked for, or drinks or changes to the item of that id, or says why not.
 */
function use(sim: RunningSim, character: RunningCharacter, rules: SimRules, id: string): void {
  const place = placeAmongSkills(character, id);
  const item = place < 0 ? placeOfItem(rules, id) : -1;
  if (item >= 0) {
    startItem(sim, character, rules, id, item);
    return;
  }
  const reason = hindrance(sim, character, rules, place, sim.tick);
  if (reason) {
    refuse(sim, character, id, reason);
    return;
  }
  const fighter = ofCharacter(sim.combat, character.id);
  const skill = skillAt(character, place);
  const { tick } = sim;
  const windup = secondsToTicks(skill.windup * character.windupFactor);
  lowerGuard(fighter.guard, tick, rules);
  fighter.action = 'attack';
  fighter.since = tick;
  fighter.commitsAt = tick + Math.round(rules.combat.commitmentShare * windup);
  fighter.activeAt = tick + windup;
  fighter.recoversAt = fighter.activeAt + secondsToTicks(skill.active);
  fighter.until = fighter.recoversAt + secondsToTicks(skill.recovery);
  fighter.committed = false;
  fighter.skill = place;
  fighter.target = skill.aim.kind === 'target' ? targetOf(sim, character, rules) : -1;
  fighter.area = skill.timing === 'delayed' ? areaOf(character, skill) : null;
  fighter.struck.length = 0;
  hold(fighter.held, character.intent);
  sim.events.push({
    kind: 'skillStarted',
    character: character.id,
    skill: skill.id,
    at: placeOf(character),
  });
  if (fighter.commitsAt <= tick) commit(sim, character, fighter);
}

/** Drops an attack that is not committed, for a little energy and a short recovery. */
function feint(
  sim: RunningSim,
  character: RunningCharacter,
  rules: SimRules,
  fighter: Fighter,
): void {
  const skill = skillAt(character, fighter.skill);
  const { energy, recovery } = rules.combat.feint;
  spendPress(fighter.guard);
  if (fighter.energy < energy) {
    refuse(sim, character, skill.id, 'energy');
    return;
  }
  spend(fighter, energy, sim.tick);
  fighter.action = 'feint';
  fighter.since = sim.tick;
  fighter.until = sim.tick + secondsToTicks(recovery);
  fighter.target = -1;
  fighter.area = null;
  sim.events.push({
    kind: 'feinted',
    character: character.id,
    skill: skill.id,
    at: placeOf(character),
  });
}

/**
 * Dodges, or says why not. It drops a windup and a guard and rolls out what a dodge does, and what it
 * costs is all that is paid. One who cannot pay goes on as it was.
 */
function dodge(
  sim: RunningSim,
  character: RunningCharacter,
  rules: SimRules,
  fighter: Fighter,
): void {
  const reason = dodgeHindrance(character, fighter);
  if (reason) {
    refuse(sim, character, null, reason);
    return;
  }
  spend(fighter, character.stats.dodge.energy, sim.tick);
  lowerGuard(fighter.guard, sim.tick, rules);
  release(fighter);
  beginDodge(character, fighter, sim.tick);
  sim.events.push({ kind: 'dodged', character: character.id, at: placeOf(character) });
  rollOut(sim, rules, character);
}

/**
 * Staggers a character for `ticks` ticks after this one, and drops what it was doing and its guard.
 * A new stagger moves the end later and never adds to it. Nor does a blow free anyone sooner from a
 * recovery or a dodge. One who falls has nothing to stop: it is not staggered in the air. `by` is
 * `null` where nobody did it, as with a landing.
 */
export function stagger(
  sim: RunningSim,
  character: RunningCharacter,
  rules: SimRules,
  ticks: number,
  by: number | null,
): void {
  const fighter = ofCharacter(sim.combat, character.id);
  if (ticks <= 0 || fighter.action === 'fall') return;
  // Nobody does a landing. A blow that comes on top of one is a fight again.
  fighter.fall.landing = by === null;
  const { tick } = sim;
  const recovering =
    fighter.action === 'stagger' ||
    fighter.action === 'feint' ||
    fighter.action === 'dodge' ||
    (fighter.action === 'attack' && tick >= fighter.recoversAt);
  const until = tick + 1 + ticks;
  if (fighter.action === 'channel') {
    sim.events.push({
      kind: 'interrupted',
      character: character.id,
      by,
      skill: skillAt(character, fighter.skill).id,
      at: placeOf(character),
    });
  }
  if (fighter.action !== 'stagger') fighter.since = tick;
  const end = recovering ? Math.max(fighter.until, until) : until;
  // The blows of this tick met the guard as it was: it is down from the next.
  lowerGuard(fighter.guard, tick + 1, rules);
  release(fighter);
  fighter.action = 'stagger';
  fighter.until = end;
  if (ticks >= secondsToTicks(rules.combat.torch.letGoStagger)) letFall(sim, character, rules);
  sim.events.push({
    kind: 'staggered',
    character: character.id,
    by,
    ticks: end - tick - 1,
    at: placeOf(character),
  });
}

/** Gives its user what a skill gives on use, on the tick on which its windup ends. */
function giveOnUse(
  sim: RunningSim,
  character: RunningCharacter,
  rules: SimRules,
  fighter: Fighter,
): void {
  if (fighter.action !== 'attack' || sim.tick !== fighter.activeAt) return;
  for (const { effect, on } of skillAt(character, fighter.skill).gives) {
    if (on === 'use') give(sim, rules, character, effect, character.id);
  }
}

/** Sets its hand to what there is to do within its reach, or says why not where there is a why. */
function reach(
  sim: RunningSim,
  character: RunningCharacter,
  rules: SimRules,
  fighter: Fighter,
): void {
  const reason = beginWork(sim, character, rules, fighter);
  if (!reason) lowerGuard(fighter.guard, sim.tick, rules);
  else if (reason !== 'unsaid') refuse(sim, character, 'interact', reason);
}

/**
 * Sets its hand to putting its torch away, or to taking it again, or says that it has none on it.
 */
function swap(
  sim: RunningSim,
  character: RunningCharacter,
  rules: SimRules,
  fighter: Fighter,
): void {
  const { id } = character;
  const light = torchOf(sim, id) ?? stowedOf(sim, id);
  if (!light) {
    refuse(sim, character, 'swap', 'nothing');
    return;
  }
  lowerGuard(fighter.guard, sim.tick, rules);
  beginSwap(sim, character, fighter, sim.lights.indexOf(light), rules.combat.torch.swap);
}

/** Whether it is in an attack that can still be dropped. */
const windingUp = ({ action, committed }: Fighter): boolean => action === 'attack' && !committed;

/**
 * What the commands of this tick, and those still waiting, make of a living character: it lets go of
 * its torch, then a dodge, a feint, a skill, a hand's work, a swap or a throw, and its guard, in this
 * order. A dodge goes before the guard can
 * feint, for it drops a windup, or what a hand is at, at its own price. Only a windup that was
 * running before this tick can be feinted. And a skill goes before the guard is raised.
 */
function act(
  sim: RunningSim,
  character: RunningCharacter,
  rules: SimRules,
  fighter: Fighter,
): void {
  const { intent } = character;
  const { guard } = fighter;
  const { tick } = sim;
  const press = pressed(guard, intent.guard);
  expire(intent, tick, rules);
  // In the air no hand is free for that: it lets go once it stands.
  if (intent.drops && fighter.action !== 'fall') {
    intent.drops = false;
    if (!letFall(sim, character, rules)) refuse(sim, character, 'drop', 'nothing');
    else if (needsTorch(fighter) || fighter.hand.work === 'swap') release(fighter);
  }
  if (
    intent.request === 'dodge' &&
    !locked(guard, tick, rules) &&
    (fighter.action === 'free' || fighter.action === 'interact' || windingUp(fighter))
  ) {
    dodge(sim, character, rules, fighter);
    forget(intent);
  }
  if (press) {
    if (windingUp(fighter)) feint(sim, character, rules, fighter);
    else if (torchOf(sim, character.id)) refuse(sim, character, GUARD, 'hands');
    else keepPress(guard, tick, rules);
  }
  if (intent.request === 'use' && fighter.action === 'free' && !locked(guard, tick, rules)) {
    use(sim, character, rules, intent.skill);
    forget(intent);
  }
  if (intent.request === 'interact' && fighter.action === 'free' && !locked(guard, tick, rules)) {
    reach(sim, character, rules, fighter);
    forget(intent);
  }
  if (intent.request === 'swap' && fighter.action === 'free' && !locked(guard, tick, rules)) {
    swap(sim, character, rules, fighter);
    forget(intent);
  }
  if (intent.request === 'throw' && fighter.action === 'free') {
    if (!throwTorch(sim, character, rules)) refuse(sim, character, 'throw', 'nothing');
    forget(intent);
  }
  stepGuard(guard, fighter.action === 'free' && !torchOf(sim, character.id), tick, rules);
}

/** Whether it fights so that it is heard: with a skill that harms and is not quiet, until its recovery. */
function isLoud(character: RunningCharacter, fighter: Fighter, tick: number): boolean {
  const striking =
    fighter.action === 'channel' || (fighter.action === 'attack' && tick < fighter.recoversAt);
  if (!striking) return false;
  const { harm, quiet } = skillAt(character, fighter.skill);
  return harm !== 'none' && !quiet;
}

/** Whether it calls its allies on this tick: the first on which a call works. */
const calls = (character: RunningCharacter, fighter: Fighter, tick: number): boolean =>
  fighter.action === 'attack' &&
  tick === fighter.activeAt &&
  skillAt(character, fighter.skill).call;

/**
 * The run is over, for one has left it: everyone lets go of what he was at, and nothing lies on the
 * one who is out. Nothing is stepped after this, so it is how the run stands for good.
 */
function settle(sim: RunningSim, rules: SimRules): void {
  for (const character of sim.characters) {
    if (character.dead) continue;
    const fighter = ofCharacter(sim.combat, character.id);
    // A fall is begun and ended in `fall.ts` alone.
    if (fighter.action !== 'fall') release(fighter);
    lowerGuard(fighter.guard, sim.tick, rules);
    if (character.id === sim.exits?.left) endEffects(sim, rules, character);
  }
}

/** Actions and timers, after the commands and before movement. */
export function stepActions(sim: RunningSim): void {
  const { rules, tick } = sim;
  if (!rules) return;
  finishWork(sim);
  if (hasLeft(sim)) {
    settle(sim, rules);
    return;
  }
  for (const character of sim.characters) {
    if (character.dead) continue;
    const fighter = ofCharacter(sim.combat, character.id);
    // A fall ends where the body is moved, in the movement.
    if (fighter.action !== 'free' && fighter.action !== 'fall' && tick >= fighter.until) {
      release(fighter);
    }
    // The hands are done by now, so whatever one of them has lit on this tick is lit for every other.
    if (leavesOff(fighter, character) || litMeanwhile(sim, fighter)) release(fighter);
    if (fighter.action === 'attack' && !fighter.committed && tick >= fighter.commitsAt) {
      commit(sim, character, fighter);
    }
    giveOnUse(sim, character, rules, fighter);
    if (fighter.action === 'attack' || fighter.action === 'channel') {
      const skill = skillAt(character, fighter.skill);
      const dodges =
        character.intent.request === 'dodge' && dodgeHindrance(character, fighter) === null;
      stepChannel(sim, character, rules, fighter, skill, dodges);
    }
    act(sim, character, rules, fighter);
    character.noise = Math.max(character.noise, fighter.hand.noise);
    tellSparks(sim, character, fighter);
    if (calls(character, fighter, tick)) {
      character.noise = Math.max(character.noise, rules.groups.call.reach);
      sim.events.push({ kind: 'called', character: character.id, at: placeOf(character) });
    }
    if (isLoud(character, fighter, tick)) {
      character.noise = Math.max(character.noise, rules.senses.noise.fighting);
    }
  }
}

/** What a character is doing, as far as another could see. */
export interface Action {
  kind: Fighter['action'] | 'guard' | 'dead';
  /**
   * The part of an attack or of a dodge, whose movement is its active part; `null` otherwise. All of
   * a channel is active.
   */
  phase: AttackPhase | null;
  /** The skill of an attack, a channel or a feint. */
  skill: string | null;
}

/** What a character is doing after the last tick, written into `out`. */
export function actionOf(
  sim: Sim,
  character: number,
  out: Action = { kind: 'free', phase: null, skill: null },
): Action {
  const running = sim as RunningSim;
  const who = ofCharacter(running.characters, character);
  const fighter = ofCharacter(running.combat, character);
  const guarding = fighter.action === 'free' && fighter.guard.up;
  out.kind = who.dead ? 'dead' : guarding ? 'guard' : fighter.action;
  const phased =
    fighter.action === 'attack' || fighter.action === 'channel' || fighter.action === 'dodge';
  out.phase = phased ? phaseOf(fighter, running.tick) : null;
  out.skill = fighter.skill < 0 ? null : skillAt(who, fighter.skill).id;
  return out;
}

/** Whether what keeps a character busy is a fall: it is in the air, or staggered by its landing. */
export function isFromAFall(sim: Sim, character: number): boolean {
  const { action, fall } = ofCharacter((sim as RunningSim).combat, character);
  return action === 'fall' || (action === 'stagger' && fall.landing);
}

/** An attack that is running, a channel among them, for the marking, the weapon and the overlay. */
export interface Attack {
  readonly skill: string;
  readonly phase: AttackPhase;
  readonly committed: boolean;
  /** How far the windup has run, from 0 on its first tick to 1 once it can hit. */
  readonly progress: number;
  /** Ticks since it started. */
  readonly elapsed: number;
  /** How long each part is, in ticks. `commit` counts from the start, inside the windup. */
  readonly ticks: {
    readonly windup: number;
    readonly commit: number;
    readonly active: number;
    readonly recovery: number;
    /** For a channelled skill, how long from one time that it works to the next; or 0. */
    readonly every: number;
  };
  /** The id of the one a target skill turns to. */
  readonly target: number | null;
  /** Where it lands: what the hit test reads. */
  readonly area: Area;
}

type Writable<T> = { -readonly [K in keyof T]: T[K] };

const emptyAttack = (): Attack => ({
  skill: '',
  phase: 'windup',
  committed: false,
  progress: 0,
  elapsed: 0,
  ticks: { windup: 0, commit: 0, active: 0, recovery: 0, every: 0 },
  target: null,
  area: emptyArea(),
});

/**
 * The attack of a character after the last tick, or `null` when it is not attacking. It writes into
 * `out`, if given, so that one who asks on every frame allocates nothing.
 */
export function attackOf(sim: Sim, character: number, out?: Attack): Attack | null {
  const running = sim as RunningSim;
  const who = ofCharacter(running.characters, character);
  const fighter = ofCharacter(running.combat, character);
  if (fighter.action !== 'attack' && fighter.action !== 'channel') return null;
  const skill = skillAt(who, fighter.skill);
  const windup = fighter.activeAt - fighter.since;
  const elapsed = running.tick - fighter.since;
  const attack = (out ?? emptyAttack()) as Writable<Attack>;
  const ticks = attack.ticks as Writable<Attack['ticks']>;
  ticks.windup = windup;
  ticks.commit = fighter.commitsAt - fighter.since;
  ticks.active = fighter.recoversAt - fighter.activeAt;
  ticks.recovery = fighter.until - fighter.recoversAt;
  ticks.every = skill.channel ? secondsToTicks(skill.channel.every) : 0;
  attack.skill = skill.id;
  attack.phase = phaseOf(fighter, running.tick);
  attack.committed = fighter.committed;
  attack.progress = Math.min(1, elapsed / windup);
  attack.elapsed = elapsed;
  attack.target = fighter.target < 0 ? null : fighter.target;
  if (fighter.area) Object.assign(attack.area, fighter.area);
  else areaOf(who, skill, attack.area);
  return attack;
}
