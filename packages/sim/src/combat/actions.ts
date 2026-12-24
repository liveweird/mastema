// What a character is doing: an attack through its windup, active phase and recovery, what a feint
// leaves behind, and stagger. docs/design/combat.md says the same in words.
import type { Skill } from '@mastema/contracts';

import { ofCharacter, type RunningCharacter, type SimCharacter } from '../characters';
import { hasNoticed, type Phase } from '../senses';
import type { RunningSim, Sim, SimRules } from '../sim';
import { secondsToTicks } from '../time';
import type { Point } from '../world-query';
import { type Area, areaOf, emptyArea } from './areas';
import { spend } from './energy';

export type AttackPhase = Exclude<Phase, 'none'>;

/** Why a skill, or a feint, was not done. */
export type Refusal = 'unknown' | 'cooldown' | 'energy' | 'target';

/** What one character's fighting has got to. Plain data, for the hash walks it. */
export interface Fighter {
  health: number;
  energy: number;
  /** The tick on which it last spent energy. */
  spentAt: number;
  /** What it is doing. The dead are `free`: `dead` is on the character. */
  action: 'free' | 'attack' | 'feint' | 'stagger';
  /** The tick on which the action began. */
  since: number;
  /** The first tick on which the action is over. */
  until: number;
  /** For an attack: the tick on which it is committed. */
  commitsAt: number;
  /** For an attack: the first tick on which it can hit. */
  activeAt: number;
  /** For an attack: the first tick of its recovery. */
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
  /** Whether it wanted its guard up on the last tick: it is raising it that feints. */
  guard: boolean;
}

export function createFighter({ stats, skills }: SimCharacter): Fighter {
  return {
    health: stats.health,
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
    guard: false,
  };
}

/** The skill at a place among a character's skills. */
export function skillAt({ skills }: SimCharacter, place: number): Skill {
  const skill = skills[place];
  if (!skill) throw new Error(`There is no skill ${String(place)}`);
  return skill;
}

/** Which part of its attack a fighter is in on this tick. */
export function phaseOf(fighter: Fighter, tick: number): AttackPhase {
  if (tick < fighter.activeAt) return 'windup';
  return tick < fighter.recoversAt ? 'active' : 'recovery';
}

/** Where a character is now, as an event keeps it. */
export function placeOf({ position: { x, y, z } }: SimCharacter): Point {
  return { x, y, z };
}

/** Ends whatever the fighter is doing and leaves it free. */
export function release(fighter: Fighter): void {
  fighter.action = 'free';
  fighter.committed = false;
  fighter.skill = -1;
  fighter.target = -1;
  fighter.area = null;
}

/**
 * The enemy that a skill with the target aim goes for: of those the character has noticed, the
 * nearest to the point it aims at, within the target radius. Of two as near, the lower id. -1 when
 * there is none. One who has not aimed looks about where it stands.
 */
function targetOf(sim: RunningSim, character: RunningCharacter, rules: SimRules): number {
  const { id, intent, position, stats } = character;
  const x = intent.aiming ? intent.aim.x : position.x;
  const z = intent.aiming ? intent.aim.z : position.z;
  let found = -1;
  let nearest = Infinity;
  for (const other of sim.characters) {
    if (other.dead || other.stats.side === stats.side || !hasNoticed(sim, id, other.id)) continue;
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
  if (fighter.energy < skill.energy) return 'energy';
  if (skill.aim.kind === 'target' && targetOf(sim, character, rules) < 0) return 'target';
  return null;
}

/**
 * Why a character would be refused a skill asked for on the next tick, or `null`. For the skill row
 * of the picture: it is what `step` itself asks. It does not say whether the character is free.
 */
export function refusalOf(sim: Sim, character: number, skill: string): Refusal | null {
  const running = sim as RunningSim;
  const who = ofCharacter(running.characters, character);
  // A simulation with characters has rules.
  const rules = running.rules as SimRules;
  return hindrance(running, who, rules, placeAmongSkills(who, skill), running.tick + 1);
}

function refuse(
  sim: RunningSim,
  character: RunningCharacter,
  skill: string,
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

/** Starts the skill that was asked for, or says why not. */
function use(sim: RunningSim, character: RunningCharacter, rules: SimRules, id: string): void {
  const place = placeAmongSkills(character, id);
  const reason = hindrance(sim, character, rules, place, sim.tick);
  if (reason) {
    refuse(sim, character, id, reason);
    return;
  }
  const fighter = ofCharacter(sim.combat, character.id);
  const skill = skillAt(character, place);
  const { tick } = sim;
  const windup = secondsToTicks(skill.windup);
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
 * Staggers a character for `ticks` ticks after this one, and drops what it was doing. A new stagger
 * moves the end later and never adds to it. Nor does a blow free anyone sooner from a recovery.
 */
export function stagger(
  sim: RunningSim,
  character: RunningCharacter,
  ticks: number,
  by: number,
): void {
  if (ticks <= 0) return;
  const fighter = ofCharacter(sim.combat, character.id);
  const { tick } = sim;
  const recovering =
    fighter.action === 'stagger' ||
    fighter.action === 'feint' ||
    (fighter.action === 'attack' && tick >= fighter.recoversAt);
  const until = tick + 1 + ticks;
  if (fighter.action !== 'stagger') fighter.since = tick;
  const end = recovering ? Math.max(fighter.until, until) : until;
  release(fighter);
  fighter.action = 'stagger';
  fighter.until = end;
  sim.events.push({
    kind: 'staggered',
    character: character.id,
    by,
    ticks: end - tick - 1,
    at: placeOf(character),
  });
}

/** Actions and timers, after the commands and before movement. */
export function stepActions(sim: RunningSim): void {
  const { rules, tick } = sim;
  if (!rules) return;
  for (const character of sim.characters) {
    if (character.dead) continue;
    const fighter = ofCharacter(sim.combat, character.id);
    const { intent } = character;
    if (fighter.action !== 'free' && tick >= fighter.until) release(fighter);
    if (fighter.action === 'attack' && !fighter.committed && tick >= fighter.commitsAt) {
      commit(sim, character, fighter);
    }
    // Slice 5 raises the guard here. Until then, raising it only drops an attack.
    const raised = intent.guard && !fighter.guard;
    fighter.guard = intent.guard;
    if (raised && fighter.action === 'attack' && !fighter.committed) {
      feint(sim, character, rules, fighter);
    }
    // What cannot start now is dropped. Slice 5 lets it wait, and starts a dodge here too.
    if (intent.request === 'use' && fighter.action === 'free') {
      use(sim, character, rules, intent.skill);
    }
    intent.request = 'none';
    intent.skill = '';
    if (fighter.action === 'attack' && tick < fighter.activeAt) {
      character.noise = Math.max(character.noise, rules.senses.noise.fighting);
    }
  }
}

/** What a character is doing, as far as another could see. */
export interface Action {
  kind: Fighter['action'] | 'dead';
  /** The part of an attack; `null` for anything else. */
  phase: AttackPhase | null;
  /** The skill of an attack or of a feint. */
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
  out.kind = who.dead ? 'dead' : fighter.action;
  out.phase = fighter.action === 'attack' ? phaseOf(fighter, running.tick) : null;
  out.skill = fighter.skill < 0 ? null : skillAt(who, fighter.skill).id;
  return out;
}

/** An attack that is running, for the marking, the weapon and the overlay. */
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
  ticks: { windup: 0, commit: 0, active: 0, recovery: 0 },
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
  if (fighter.action !== 'attack') return null;
  const skill = skillAt(who, fighter.skill);
  const windup = fighter.activeAt - fighter.since;
  const elapsed = running.tick - fighter.since;
  const attack = (out ?? emptyAttack()) as Writable<Attack>;
  const ticks = attack.ticks as Writable<Attack['ticks']>;
  ticks.windup = windup;
  ticks.commit = fighter.commitsAt - fighter.since;
  ticks.active = fighter.recoversAt - fighter.activeAt;
  ticks.recovery = fighter.until - fighter.recoversAt;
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
