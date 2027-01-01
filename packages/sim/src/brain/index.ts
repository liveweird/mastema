// What decides the commands of a character that no player controls. This file is the one door of the
// folder to the simulation: it hands each brain its view and turns what it wants into commands.
import { torchOf } from '../carried';
import { ofCharacter, type RunningCharacter, type SimCharacter } from '../characters';
import type { Command } from '../commands';
import { feelFlames } from '../flames';
import { placePools } from '../flasks';
import { createRng, type Rng, SEED_RANGE } from '../rng';
import { countArrows } from '../projectiles';
import {
  copyAwareness,
  createAwareness,
  knowsDark,
  knowsFires,
  recall,
  recalledAt,
  seesArrow,
  seesSnuffable,
} from '../senses';
import type { RunningSim, Sim, SimRules } from '../sim';
import { secondsToTicks } from '../time';
import type { DoorQuery, IWorldQuery, PathQuery, Waypoint } from '../world-query';
import { createOrders, decide, type Orders } from './decide';
import { dummyCommand } from './dummy';
import { type Answer, createMind, type Mind, type Option, OPTIONS, type Scored } from './mind';
import { chooseFoe } from './others';
import { isEmpty } from './shots';
import { createView, type FireLore, learn, lookAtSelf, measure, type View } from './view';

export type { Option } from './mind';
export type { View } from './view';

/** What one character's brain keeps. */
export interface Brain {
  /** Its own generator: what one brain draws never changes what another does. */
  readonly rng: Rng;
  /** `null` for a dummy, which keeps nothing. */
  readonly mind: Mind | null;
}

/** A brain for each character, whoever controls it, seeded in the order of the characters. */
export function createBrains(characters: readonly SimCharacter[], seed: number): Brain[] {
  const seeds = createRng(seed);
  return characters.map(({ personality }) => ({
    rng: createRng(seeds.next() * SEED_RANGE),
    mind: personality.brain === 'utility' ? createMind(characters.length) : null,
  }));
}

/** The walls and the doors as one brain takes them to be. */
export interface Surroundings {
  readonly world: IWorldQuery;
  /** `null` where there is no doorway. */
  readonly doors: DoorQuery | null;
}

/**
 * What each brain is handed. Who else is in the run is fixed here, once, for nobody joins it, and so
 * is whom each came with.
 */
export function createViews(
  characters: readonly SimCharacter[],
  surroundings: (id: number) => Surroundings,
  rules: SimRules | undefined,
  paths: PathQuery | null,
  bottom: number,
  /** By character id: the area in which it began, -1 for none. */
  areas: readonly number[],
  fire: FireLore,
): (View | null)[] {
  return characters.map((self) => {
    const { personality } = self;
    if (personality.brain !== 'utility' || !rules) return null;
    const others = characters.filter((other) => other !== self);
    const { world, doors } = surroundings(self.id);
    return createView(
      self,
      others,
      personality,
      rules,
      world,
      createAwareness,
      paths,
      doors,
      bottom,
      (other) => areas[other.id] === areas[self.id],
      fire,
    );
  });
}

/**
 * Every brain learns what one now holds, his own among them: its reach, its windups and its next
 * blow. It makes these anew, so it is asked only as one changes his weapon.
 */
export function relearn(sim: RunningSim, who: SimCharacter): void {
  const rules = sim.rules;
  if (!rules) return;
  for (const view of sim.views) if (view) learn(view, who, rules);
}

// Scratch, made once so that a tick allocates nothing but the commands that change something.
const orders = createOrders();

/**
 * Writes what the character knew one reaction ago of everyone else, friend and foe, and picks the
 * enemy it fights.
 */
function lookAtOthers(sim: RunningSim, id: number, mind: Mind, view: View): void {
  for (const other of view.others) {
    recall(sim, id, other.id, other.known);
    other.seenAt = recalledAt(sim, id, other.id);
  }
  view.foe = chooseFoe(view, mind, sim.tick);
  if (view.foe) copyAwareness(view.foe.known, view.known);
  view.seenAt = view.foe?.seenAt ?? Math.max(0, sim.tick - 1);
  measure(view);
}

/** Two ways that differ by less than this are the same. */
const SAME_WAY = 1e-12;

/** Gives the commands for what a brain wants and does not already have. */
function command({ id, intent }: SimCharacter, wants: Orders, into: Command[]): void {
  const { move, pace, aims, aim, guard, use, dodge, interact, drop } = wants;
  const stands = move.x === 0 && move.z === 0;
  // The intent holds the way made a unit vector once more, which may change its last bit.
  const turns =
    Math.abs(move.x - intent.move.x) > SAME_WAY || Math.abs(move.z - intent.move.z) > SAME_WAY;
  if (turns || (!stands && pace !== intent.pace)) {
    into.push({ kind: 'move', character: id, x: move.x, z: move.z, pace });
  }
  if (aims && !(intent.aiming && aim.x === intent.aim.x && aim.z === intent.aim.z)) {
    into.push({ kind: 'aim', character: id, x: aim.x, z: aim.z });
  }
  if (guard !== intent.guard) into.push({ kind: 'guard', character: id, up: guard });
  if (use !== '') into.push({ kind: 'use', character: id, skill: use });
  if (dodge) into.push({ kind: 'dodge', character: id });
  if (interact) into.push({ kind: 'interact', character: id });
  if (drop) into.push({ kind: 'drop', character: id });
}

/** Lets everyone know that it took flight, with a shriek, or that its flight is over. */
function tell(
  sim: RunningSim,
  self: RunningCharacter,
  kind: 'fled' | 'rallied',
  loud: number,
): void {
  const { id, position } = self;
  const { x, y, z } = position;
  if (kind === 'fled') self.noise = Math.max(self.noise, loud);
  sim.events.push({ kind, character: id, at: { x, y, z } });
}

/** Adds to `into` the commands of the brains for this tick. */
export function stepBrains(sim: RunningSim, into: Command[]): void {
  const rules = sim.rules;
  if (!rules) return;
  const tick = sim.tick;
  for (let id = 0; id < sim.brains.length; id += 1) {
    const self = ofCharacter(sim.characters, id);
    const { control, dead, personality, skills } = self;
    if (control !== 'brain') continue;
    const { rng, mind } = ofCharacter(sim.brains, id);
    if (dead) {
      // One who dies in flight flees no more.
      if (mind) mind.flees = false;
      continue;
    }
    if (personality.brain === 'dummy') {
      const every = secondsToTicks(personality.everySeconds);
      const order = dummyCommand(tick, every, id, skills);
      if (order) into.push(order);
      continue;
    }
    const view = sim.views[id];
    if (!mind || !view) continue;
    lookAtOthers(sim, id, mind, view);
    const fighter = ofCharacter(sim.combat, id);
    lookAtSelf(view, self, fighter, ofCharacter(sim.effects, id), rules, tick);
    countArrows(sim, self, view.own.arrows);
    view.own.torch = torchOf(sim, id) !== undefined;
    feelFlames(sim.flames, id, view.own.flames);
    knowsFires(sim, id, view.seen);
    // Where the oil lies that has been spilt.
    placePools(sim, view.kindling);
    // Rays are dear: only one who would go and fetch an arrow looks for them.
    view.arrow.seen =
      personality.weights.fetch > 0 && isEmpty(view) && seesArrow(sim, id, view.arrow);
    view.light.seen = personality.weights.snuff > 0 && seesSnuffable(sim, id, view.light);
    knowsDark(sim, id, view.dark);
    const ran = mind.flees;
    decide(view, mind, rng, orders);
    command(self, orders, into);
    if (mind.flees !== ran) tell(sim, self, ran ? 'rallied' : 'fled', rules.groups.call.reach);
  }
}

/** What a brain that scores its options has decided, and what it decided by. */
export interface Decision {
  /** The stage of its awareness as it knows it: one reaction late. */
  readonly stage: Mind['stage'];
  readonly foe: number;
  /** Its part in the fight, and the reason in words. */
  readonly role: Mind['role'];
  readonly roleWhy: string;
  /** How much it fears, from 0 to 1, and whether it runs. */
  readonly fear: number;
  readonly flees: boolean;
  /** What it does; `none` while it does not fight. */
  readonly option: Mind['option'];
  /** The tick on which it chose that, and the reason in words. */
  readonly chosenAt: number;
  readonly why: string;
  /** Every option with its score and the reason for it. */
  readonly scores: Readonly<Record<Option, Readonly<Scored>>>;
  /** The guard or the dodge it has planned for a blow. */
  readonly answer: Readonly<Answer>;
  /** Whether it lets the blow that is coming pass, by a lapse. */
  readonly lapsed: boolean;
  /** How many of its attacks in a row have failed. */
  readonly foiled: number;
  readonly resting: boolean;
  /** The waypoints that it has yet to pass, on its way round the walls; none while it goes no way. */
  readonly waypoints: readonly Readonly<Waypoint>[];
}

/** What a brain keeps about its character, as a copy, for the debug hook and the overlay. */
export function describeBrain(
  sim: Sim,
  character: number,
): { random: number; decision: Decision | null } {
  const { rng, mind } = ofCharacter((sim as RunningSim).brains, character);
  if (!mind) return { random: rng.state(), decision: null };
  const {
    stage,
    foe,
    option,
    chosenAt,
    why,
    scores,
    answer,
    lapsed,
    foiled,
    resting,
    route,
    role,
    roleWhy,
  } = mind;
  const copied = Object.fromEntries(OPTIONS.map((name) => [name, { ...scores[name] }])) as Record<
    Option,
    Scored
  >;
  return {
    random: rng.state(),
    decision: {
      stage,
      foe,
      role,
      roleWhy,
      fear: (sim as RunningSim).views[character]?.fear ?? 0,
      flees: mind.flees,
      option,
      chosenAt,
      why,
      scores: copied,
      answer: { ...answer },
      lapsed,
      foiled,
      resting,
      // Of a way that it no longer goes the points stay until it asks for the next.
      waypoints:
        sim.tick - route.usedAt > 1
          ? []
          : route.points.slice(route.next, route.count).map((point) => ({ ...point })),
    },
  };
}
