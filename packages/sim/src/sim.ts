// A running simulation, and the one order in which a tick happens.
import type {
  Ammunition,
  CombatRules,
  Effect,
  GroupRules,
  Item,
  LightSource,
  RoomArea,
  RoomDoorway,
  RoomExit,
  RoomFind,
  RoomTreasure,
  RoomWeb,
  SensesRules,
  Skill,
} from '@mastema/contracts';

import { type Arms, createArms } from './arms';
import {
  type BurnablePlacement,
  type Burnables,
  createBurnables,
  stepBurnables,
} from './burnables';
import {
  type Brain,
  createBrains,
  createViews,
  stepBrains,
  type Surroundings,
  type View,
} from './brain';
import type { Kindling } from './brain/view';
import { carryLights, type Throw } from './carried';
import {
  type CharacterSpawn,
  copyOf,
  createCharacter,
  type RunningCharacter,
  type SimCharacter,
} from './characters';
import {
  countDead,
  createCombat,
  type Fighter,
  resolveHits,
  stepActions,
  stepEnergy,
  stepOutcome,
  stepQuenching,
} from './combat';
import { applyCommand, type Command } from './commands';
import { burnThrough, syncDoorFires } from './door-fire';
import { createDoorQuery, createDoors, type Doors, withDoors } from './doors';
import { type Active, createEffects, stepEffects } from './effects';
import { effectOf } from './effects/stats';
import type { SimEvent } from './events';
import { createExits, type Exits, hasLeft } from './exits';
import { createFinds, type Finds } from './finds';
import { createFlasks, type Flasks, stepFlasks } from './flasks';
import { stepFireLights } from './fire-lights';
import { firesOf, stepFires } from './fires';
import { createFlames, type Flames, spareLights } from './flames';
import {
  advanceFlicker,
  createCone,
  createFlicker,
  type Flicker,
  flickeredBrightness,
  type SimLight,
} from './light';
import { kindleByTorches, stepHeat } from './heat';
import { hasRoom, stepMovement } from './movement';
import { createNear } from './near';
import { createPaths } from './paths';
import { type Arrow, type ArrowHit, createArrows, createShots, stepArrows } from './projectiles';
import type { Harm } from './projectiles/ammunition';
import { createRemains, fallApart, type Remains } from './remains';
import { createRng, type Rng, SEED_RANGE } from './rng';
import {
  createSenses,
  createStirred,
  createTending,
  type Senses,
  type Stirred,
  stepSenses,
  type Tending,
} from './senses';
import { createAreaAt } from './sound';
import { createTreasures, type Treasures } from './treasures';
import { createWebbed, type Webbed } from './webbed';
import type { Box, IWorldQuery, PathQuery, Point } from './world-query';

/**
 * The seed of the characters' root differs from that of the lights' root by this. It is half the
 * generator's cycle away, so the two never draw the same numbers, and a new character never changes
 * a flame.
 */
const CHARACTER_ROOT = 0x8000_0000;
/** The generator for rules has a root of its own too, a quarter of the cycle from both. */
const CHANCE_ROOT = 0x4000_0000;

/** A light to put into a new simulation. */
export interface LightPlacement {
  readonly source: LightSource;
  /** Where the flame is. A carried light is at its carrier instead. */
  readonly position: Point;
  /** Left out, the light is lit. */
  readonly lit?: boolean;
  /** A point that the axis of a cone goes through. A point light needs none. */
  readonly towards?: Point | null;
  /** The id of the character that carries it. */
  readonly carriedBy?: number | null;
}

/**
 * What is the same for every character, as content/ gives it: the rules of combat, of the senses and
 * of groups, and the effects, ammunition, items and the skills of their weapons by id. Of the groups
 * a rule reads only how long a brain keeps to its enemy and how far an archer keeps from its friends.
 */
export interface SimRules {
  /**
   * Only a run with an exit needs the rules of leaving, only one with a web those of a web, and only
   * one with things that burn those of fire. Without those a light that burns still gives its
   * effect, and no light goes with anybody.
   */
  readonly combat: Omit<CombatRules, 'exit' | 'web' | 'fire'> &
    Partial<Pick<CombatRules, 'exit' | 'web' | 'fire'>>;
  readonly senses: SensesRules;
  readonly effects: Readonly<Record<string, Effect>>;
  readonly ammunition: Readonly<Record<string, Ammunition>>;
  readonly groups: GroupRules;
  /** The light source of one who burns, which `fire.catches` names. It comes with the rules of fire. */
  readonly bodyFire?: LightSource;
  /** Only a run with finds, or one in which somebody carries an item, has them. */
  readonly items?: Readonly<Record<string, Item>>;
  /** The skills that the weapons among the items give. */
  readonly skills?: Readonly<Record<string, Skill>>;
}

/** What a new simulation is made from. One with characters needs rules. */
export type SimOptions = {
  readonly seed: number;
  readonly world: IWorldQuery;
  /**
   * What is solid in `world`, for the paths and for `bottom`. Left out, brains only steer round what is
   * just ahead, and nobody dodges or leaps to below 0: a world with a floor down there needs them.
   */
  readonly boxes?: readonly Box[];
  readonly lights: readonly LightPlacement[];
  /** The rooms to the ear, and the gaps between them, in which the doors are. */
  readonly areas?: readonly RoomArea[];
  readonly doorways?: readonly RoomDoorway[];
  /** The ways out. With one, the run ends as `exits.ts` says. */
  readonly exits?: readonly RoomExit[];
  /** What the hand of one whom no brain commands can take. */
  readonly treasures?: readonly RoomTreasure[];
  /** The webs over treasures and lights. */
  readonly webs?: readonly RoomWeb[];
  /**
   * The things that burn. `boxes` and the world have those that stay; one that leaves remains has
   * its boxes as `solid`, which are put in here and taken out as it is burnt (remains.ts).
   */
  readonly burnables?: readonly BurnablePlacement[];
  /** What it can pick up and carry, for the same one. */
  readonly finds?: readonly RoomFind[];
} & (
  | { readonly characters?: never; readonly rules?: SimRules }
  | { readonly characters: readonly CharacterSpawn[]; readonly rules: SimRules }
);

/** A running simulation. Only `step` changes it. */
export interface Sim {
  /** Whole ticks since the start, 60 a second. */
  readonly tick: number;
  readonly world: IWorldQuery;
  /**
   * Where light gets through and a flame is seen: `world`, but that a door is no wall in it while it
   * burns. The very `world` in a run in which no door can burn.
   */
  readonly lightWorld: IWorldQuery;
  /** Where a fall ends that finds nothing under it: the lowest top of the boxes, or 0 if higher. */
  readonly bottom: number;
  /** In the order they were given, and after them the spare ones of a run with a fire. */
  readonly lights: readonly SimLight[];
  /** In the order they were given: a character's id is its place here. */
  readonly characters: readonly SimCharacter[];
  /** What happened in the last tick. The same list is filled again by the next. */
  readonly events: readonly SimEvent[];
}

/** A light as the simulation itself sees it: what `step` may change. */
export interface RunningLight extends SimLight {
  /** That of a spare light is the source of what it is lent to (`fire-lights.ts`). */
  source: LightSource;
  readonly position: { x: number; y: number; z: number };
  lit: boolean;
  brightness: number;
  carriedBy: number | null;
  stowed: boolean;
  burnsOn: number | null;
  lastCarrier: number | null;
  /** Its way through the air, or `null`. */
  thrown: Throw | null;
  /** The tick on which it last came down, from a throw or off a door that opened, or -1. */
  landedAt: number;
  /** The id of the one that lit it last, or `null` for one that has burned from the start. */
  litBy: number | null;
  readonly flicker: Flicker;
}

/** A simulation as its own parts see it. */
export interface RunningSim extends Sim {
  tick: number;
  readonly rules: SimRules | undefined;
  readonly lights: readonly RunningLight[];
  readonly characters: readonly RunningCharacter[];
  readonly events: SimEvent[];
  /** The commands that the brains give in a tick. */
  readonly orders: Command[];
  // What combat, senses and brains keep, each by character id.
  readonly combat: Fighter[];
  readonly senses: Senses[];
  readonly brains: Brain[];
  /**
   * The light level on each character, worked out by the senses at most once a tick. It follows from
   * the rest, so the hash leaves it out.
   */
  readonly levels: number[];
  /**
   * For each observer and other, on how many ticks in a row the senses have copied a blank record of
   * him, by `observer × characters + other`. It follows from what the senses keep, as `stirred` does
   * from the lights, so the hash leaves both out.
   */
  readonly blanks: Int32Array;
  readonly stirred: Stirred;
  /** What lies on each, by character id. */
  readonly effects: Active[][];
  /** Every arrow of the run, wherever it is: none is added and none is taken away. */
  readonly arrows: readonly Arrow[];
  /** The arrows that met a body on this tick, for the hits. No part of the state, as `orders`. */
  readonly arrowHits: ArrowHit[];
  /** What the arrow of each skill that shoots does. Follows from the setup, so the hash leaves it out. */
  readonly shots: ReadonlyMap<Skill, Harm>;
  /** The chance of the rules, which no flame and no brain draws from: the scatter and the arrows. */
  readonly chance: Rng;
  /**
   * What each brain is handed, by character id; `null` for a dummy. It is written anew on every tick
   * from the rest, so it is not part of the state and the hash leaves it out.
   */
  readonly views: readonly (View | null)[];
  /** The ways through the world. Worked out from the setup, so the hash leaves it out too. */
  readonly paths: PathQuery | null;
  /** The doors, or `null` in a run without a doorway, which hashes nothing of them. */
  readonly doors: Doors | null;
  /** The ways out, or `null` in a run without one, which hashes nothing of them. */
  readonly exits: Exits | null;
  /** The treasure, or `null` in a run without any, which hashes nothing of it. */
  readonly treasures: Treasures | null;
  /** The webs over things, or `null` in a run without any, which hashes nothing of them. */
  readonly webbed: Webbed | null;
  /** The things that burn, or `null` in a run without any, which hashes nothing of them. */
  readonly burnables: Burnables | null;
  /**
   * The boxes of the barrels and crates that still stand, or `null` in a run without any. It follows
   * from the stages of the things, so the hash leaves it out.
   */
  readonly remains: Remains | null;
  /**
   * The spare lights and who stands in flames, or `null` in a run without a fire, which hashes nothing
   * of them.
   */
  readonly flames: Flames | null;
  /** The finds and what is carried, or `null` in a run without any, which hashes nothing. */
  readonly finds: Finds | null;
  /** The flasks of oil that were thrown, or `null` in a run without a flask, which hashes nothing. */
  readonly flasks: Flasks | null;
  /**
   * What the bearers of torches know of the dark lights, or `null` in a run without a bearer, which
   * hashes nothing of it.
   */
  readonly tending: Tending | null;
  /**
   * The weapons and each character's own skills, or `null` in a run without a weapon. It follows from
   * the setup, so the hash leaves it out.
   */
  readonly arms: Arms | null;
}

/**
 * Each thing that can burn as the fire that it would be, in the order of where they stand, and after
 * them the pools of the flasks, which are nowhere yet (`placePools`).
 */
const kindlingOf = (burnables: Burnables | null): Kindling[] =>
  [...(burnables?.order ?? []), ...(burnables?.loose ?? [])].flatMap((thing) => {
    const flame = burnables?.flames[thing];
    const place = burnables?.places[thing];
    const burns = place?.source.burns;
    if (!flame || !place || !burns) return [];
    const door = (burnables.doors[thing] ?? -1) >= 0;
    const fire = { ...flame, radius: burns.radius, edge: burns.edge, foot: place.position.y, door };
    return [place.loose ? { ...fire, thing, there: false } : fire];
  });

/** The lowest top of the boxes, or 0 if that is higher (decision 22 of docs/milestones/m4.md). */
export function bottomOf(boxes: readonly Box[]): number {
  return boxes.reduce((lowest, { centre, size }) => Math.min(lowest, centre.y + size.y / 2), 0);
}

/**
 * The same seed, setup and commands give the same run, tick for tick. The setup is copied, so that
 * a number changed afterwards waits for the next run. It throws when a character
 * would start within 1 cm of a box or of another character, for a carrier that is not there, for a
 * cone that has no direction or a carrier, for a skill that gives an effect or looses an ammunition
 * that there is not, for arrows of a kind that their carrier cannot loose, for things that burn
 * without their rules or with a light that does not, for rules of fire without the effect or the light
 * of one who burns, for an exit without the
 * rules of leaving, for a web without the rules of one or over a thing that cannot have it
 * (`webbed.ts`), for an item without its own and for a weapon whose skills are not in order
 * (`arms.ts`).
 */
export function createSim(options: SimOptions): Sim {
  const { seed, world: given, boxes } = options;
  const rules = options.rules && copyOf(options.rules);
  const characters = (options.characters ?? []).map(createCharacter);
  const exits = createExits(options.exits);
  if (exits && !rules?.combat.exit) throw new Error('A run with an exit needs the rules of one');
  // Each light draws from a generator of its own, so one more at the end leaves the others as they were.
  const seeds = createRng(seed);
  const bodies = characters.map(({ stats }) => stats);
  // The barrels and crates are no part of the world that is given: they are put into it here, as the
  // doors are, and leave it as they fall apart (`remains.ts`). The paths and the heat keep them all,
  // in the order in which the boxes of the room would have them.
  const remains = createRemains(options.burnables);
  const withRemains = (live: readonly (Box | undefined)[]): IWorldQuery =>
    remains ? withDoors(given, createNear(remains.standing), live) : given;
  const whole = withRemains(remains?.standing ?? []);
  const solid = withRemains(remains?.live ?? []);
  const allBoxes = remains ? [...(boxes ?? []), ...remains.standing] : boxes;
  // A way goes through every doorway, so the paths get the world without its doors.
  const pyres = firesOf(options.lights);
  const paths = boxes && allBoxes ? createPaths(whole, allBoxes, bodies, pyres, solid) : null;
  // Without a doorway the world is the one that is solid.
  // Without rules nobody hears, and a shut door adds nothing.
  const muffles = rules?.senses.door.muffles;
  const doors = createDoors(options.doorways, options.areas, muffles, characters.length);
  const world = doors
    ? withDoors(solid, createNear(doors.doorways), doors.live, doors.sound)
    : solid;
  // A brain takes the doors to be as it believes them. No question of one asks another, so all of
  // their worlds share a grid.
  const grid = doors && createNear(doors.doorways);
  const surroundings = (id: number): Surroundings => {
    const believed = doors?.believed[id];
    if (!doors || !grid || !believed) return { world, doors: null };
    return {
      world: withDoors(solid, grid, believed),
      doors: createDoorQuery(doors, solid, grid, believed),
    };
  };
  // Heat goes through no stone, and a shut door does not stop it. What can warm what is as it is at
  // the start, for good.
  const burnables = createBurnables(options.burnables, rules, options.lights, whole, doors);
  const lightWorld =
    doors && burnables?.doors.some((door) => door >= 0)
      ? withDoors(solid, createNear(doors.doorways), doors.opaque)
      : world;
  const things = options.burnables ?? [];
  const arrows = createArrows(characters, rules);
  const flames = createFlames(rules, options.lights, things, characters.length, arrows.length);
  const waiting = spareLights(flames, options.lights, things);
  const lights = [...options.lights, ...waiting].map((placement): RunningLight => {
    const { source, position, lit = true, towards = null, carriedBy = null } = placement;
    if (carriedBy !== null && source.shape.kind === 'cone') {
      throw new Error(`The cone of '${source.id}' cannot be carried: it does not turn`);
    }
    const flicker = createFlicker(seeds.next() * SEED_RANGE);
    return {
      source: copyOf(source),
      position: { x: position.x, y: position.y, z: position.z },
      lit,
      brightness: lit ? flickeredBrightness(source, flicker) : 0,
      carriedBy,
      stowed: false,
      burnsOn: null,
      lastCarrier: carriedBy,
      thrown: null,
      landedAt: -1,
      litBy: null,
      cone: createCone(source, position, towards),
      flicker,
    };
  });
  const bottom = bottomOf(boxes ?? []);
  // Whom each came with goes by where they start.
  const areaAt = createAreaAt(options.areas ?? []);
  const areas = characters.map(({ position }) => areaAt(position));
  const webbed = createWebbed(options.webs, options.treasures, options.lights, world, allBoxes);
  // Without rules nobody is there to work one.
  if ((webbed || doors?.webs) && rules && !rules.combat.web) {
    throw new Error('A run with a web needs the rules of one');
  }
  const sim: RunningSim = {
    tick: 0,
    world,
    lightWorld,
    bottom,
    rules,
    lights,
    characters,
    events: [],
    orders: [],
    combat: createCombat(characters),
    // Nobody has anything to note of a light that waits until it is lent.
    senses: createSenses(characters, lights.slice(0, options.lights.length)),
    levels: characters.map(() => 0),
    blanks: new Int32Array(characters.length * characters.length),
    stirred: createStirred(lights),
    brains: createBrains(characters, seed ^ CHARACTER_ROOT),
    effects: createEffects(characters),
    arrows,
    arrowHits: [],
    shots: createShots(characters, rules),
    chance: createRng(seed + CHANCE_ROOT),
    views: createViews(characters, surroundings, rules, paths, bottom, areas, {
      burnsFor: flames?.burnsFor ?? 0,
      things: kindlingOf(burnables),
      pyres,
    }),
    paths,
    doors,
    exits,
    treasures: createTreasures(options.treasures),
    webbed,
    burnables,
    remains,
    flames,
    finds: createFinds(options.characters ?? [], options.finds, rules),
    flasks: createFlasks(options.characters ?? [], options.finds, rules, burnables),
    tending: createTending(characters, options.lights),
    arms: createArms(characters, rules),
  };
  for (const character of sim.characters) {
    for (const { gives, ammunition } of character.skills) {
      const arrow = ammunition === null ? undefined : rules?.ammunition[ammunition];
      // Asked now, so that a run never stops on the tick of a blow.
      for (const { effect } of gives) effectOf(rules?.effects ?? {}, effect);
      for (const { effect } of arrow?.gives ?? []) effectOf(rules?.effects ?? {}, effect);
    }
    // One that starts in a box could never leave it.
    if (!hasRoom(sim, character)) {
      throw new Error(`Character ${String(character.id)} has no room to start where it was put`);
    }
  }
  // Without rules nothing burns.
  for (const { source } of lights) {
    if (rules && source.burns) effectOf(rules.effects, source.burns.effect);
  }
  if (flames && rules?.combat.fire) {
    effectOf(rules.effects, rules.combat.fire.catches.effect);
    effectOf(rules.effects, rules.combat.fire.arrow.effect);
  }
  carryLights(sim);
  return sim;
}

const NO_COMMANDS: readonly Command[] = [];

/**
 * Advances the simulation by one tick, with the commands given for it. It runs 60 times a second, so
 * it changes the state in place. Once one has left the run by an exit, only its tick is counted.
 */
export function step(sim: Sim, commands: readonly Command[] = NO_COMMANDS): void {
  // Every Sim comes from createSim.
  const running = sim as RunningSim;
  running.tick += 1;
  // What happened and what was heard belong to one tick.
  running.events.length = 0;
  for (const character of running.characters) character.noise = 0;
  if (hasLeft(running)) return;
  for (const light of running.lights) {
    advanceFlicker(light.flicker, light.source.flicker.perSecond);
    light.brightness = light.lit ? flickeredBrightness(light.source, light.flicker) : 0;
  }
  running.orders.length = 0;
  stepBrains(running, running.orders);
  // The caller's commands come last, so that they overrule a brain's.
  for (const command of running.orders) applyCommand(running, command);
  for (const command of commands) applyCommand(running, command);
  stepActions(running);
  // The hand is done before anyone moves or strikes: one who leaves on this tick is out of it all.
  if (!hasLeft(running)) stepRest(running);
  stepOutcome(running);
}

/** What happens in a tick once every hand is done. */
function stepRest(running: RunningSim): void {
  // Once all have let go and thrown, and before anyone's steps are heard.
  stepQuenching(running);
  stepMovement(running);
  stepArrows(running);
  resolveHits(running);
  // Before the fuel is taken: what burns its last on this tick still warms, and what a blow of it
  // has scattered does not.
  stepHeat(running);
  // Before the fires: what is burnt on this tick burns nobody any more, and what has caught does.
  stepBurnables(running);
  // After the hits and the arrows: nothing gets through a door on the tick on which it goes, nor
  // through a barrel or a crate.
  burnThrough(running);
  fallApart(running);
  stepFires(running);
  stepEffects(running);
  countDead(running);
  // After the dead are counted, so that the light of one who fell on this tick is down before anyone looks.
  carryLights(running);
  // Once the torches have moved, for one that lies by the oil of a flask that breaks now lights it.
  stepFlasks(running);
  // Once the torches have moved: one that has come down sets alight what is beside it.
  kindleByTorches(running);
  // By how the doors burn now, before anything asks where light gets through.
  syncDoorFires(running);
  // Once all that catches on this tick has, so that each gets its light before anyone looks.
  stepFireLights(running);
  stepSenses(running);
  stepEnergy(running);
}
