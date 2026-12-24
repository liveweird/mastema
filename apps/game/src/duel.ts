// One fight in a room: the simulation, the commands it is given and who hears what happens.
// No engine here, so that tests run it in Node.
import type { Character, Room } from '@mastema/contracts';
import {
  type CharacterSpawn,
  type Command,
  createSim,
  type IWorldQuery,
  type LightPlacement,
  type Sim,
  step,
} from '@mastema/sim';

import {
  CHARACTERS,
  COMBAT_RULES,
  entry,
  LIGHT_SOURCES,
  PERSONALITIES,
  SENSES_RULES,
  SKILLS,
} from './content';

function lightsOf({ lights }: Room): LightPlacement[] {
  return lights.map(({ source, position, lit, towards, carriedBy }) => ({
    source: entry(LIGHT_SOURCES, source),
    position,
    lit,
    towards,
    carriedBy,
  }));
}

/** A character's id in the run is the place of its spawn in this list. */
function spawnsOf({ spawns }: Room): CharacterSpawn[] {
  return spawns.map(({ character, control, personality, position, facing }) => ({
    character: entry(CHARACTERS, character),
    skills: entry(CHARACTERS, character).skills.map((id) => entry(SKILLS, id)),
    personality: entry(PERSONALITIES, personality),
    control,
    position,
    facing,
  }));
}

/** The simulation of a fight in the room, at tick 0. */
export function createFight(room: Room, seed: number, world: IWorldQuery): Sim {
  return createSim({
    seed,
    world,
    lights: lightsOf(room),
    rules: { combat: entry(COMBAT_RULES, 'rules'), senses: entry(SENSES_RULES, 'rules') },
    characters: spawnsOf(room),
  });
}

/** The id of the character that the player controls, if the room has one. */
export function playerOf({ spawns }: Room): number | undefined {
  const id = spawns.findIndex(({ control }) => control === 'player');
  return id < 0 ? undefined : id;
}

/** Where the commands of a tick come from: the keys and the mouse in the game. */
export interface CommandSource {
  /** The commands for the next tick. The list and what is in it are only good until the next call. */
  commands(sim: Sim): readonly Command[];
  /** A new fight has begun: what was given before counts no more. */
  reset(): void;
}

/** Someone who wants to know what happens in a fight. */
export interface DuelListener {
  /** One tick has run. `sim.events` holds what happened in it, until the next one. */
  ticked?(sim: Sim): void;
  /** A new fight has begun, in a new simulation. */
  restarted?(sim: Sim): void;
}

/** Where a character stands and which way it faces. */
export interface Pose {
  x: number;
  y: number;
  z: number;
  facingX: number;
  facingZ: number;
}

/** How and when a fight ended. */
export interface Ending {
  /** The tick on which it did. */
  readonly at: number;
  /** The side that is left; `null` when the last of both fell at once. */
  readonly winner: Character['side'] | null;
}

export interface Duel {
  /** The fight that runs now. A restart puts a new one here. */
  readonly sim: Sim;
  /** The seed of that fight. */
  readonly seed: number;
  /** `null` while the fight goes on. */
  readonly ending: Ending | null;
  /** The tick on which a character died, or `null` while it lives. */
  diedAt(id: number): number | null;
  /** Takes the commands for one tick, steps, and tells the listeners. */
  tick(): void;
  /** Commands for the next tick, on top of those of the input. They have the last word. */
  play(commands: readonly Command[]): void;
  /** Builds the fight again on the same world, with the seed it had unless one is given. */
  restart(seed?: number): void;
  listen(listener: DuelListener): void;
  /**
   * Writes into `out` where a character is to be drawn: `part` of the way from where it was before
   * the last tick, at 0, to where it is now, at 1. Returns `out`.
   */
  poseBetween(id: number, part: number, out: Pose): Pose;
}

export interface DuelOptions {
  readonly room: Room;
  readonly seed: number;
  readonly world: IWorldQuery;
  /** Left out, no key or mouse commands anyone. */
  readonly input?: CommandSource | undefined;
}

function record(sim: Sim, poses: Pose[]): void {
  for (const { id, position, facing } of sim.characters) {
    const pose = (poses[id] ??= { x: 0, y: 0, z: 0, facingX: 0, facingZ: 0 });
    pose.x = position.x;
    pose.y = position.y;
    pose.z = position.z;
    pose.facingX = facing.x;
    pose.facingZ = facing.z;
  }
}

export function createDuel({ room, seed, world, input }: DuelOptions): Duel {
  let runningSeed = seed;
  let sim = createFight(room, runningSeed, world);
  // The simulation changes its characters in place, so where they were is kept here.
  const before: Pose[] = [];
  record(sim, before);
  const listeners: DuelListener[] = [];
  const played: Command[] = [];
  const both: Command[] = [];
  const none: readonly Command[] = [];
  // The simulation says these once, in the events of one tick. The picture asks on every frame.
  let ending: Ending | null = null;
  const deaths = new Map<number, number>();

  const remember = (): void => {
    for (let i = 0; i < sim.events.length; i++) {
      const event = sim.events[i];
      if (event?.kind === 'died') deaths.set(event.character, sim.tick);
      else if (event?.kind === 'ended') ending = { at: sim.tick, winner: event.winner };
    }
  };

  /** The commands of this tick: the input's, then those played to the duel. */
  const commandsOfTick = (): readonly Command[] => {
    const given = input?.commands(sim) ?? none;
    if (played.length === 0) return given;
    both.length = 0;
    both.push(...given, ...played);
    played.length = 0;
    return both;
  };

  return {
    get sim() {
      return sim;
    },
    get seed() {
      return runningSeed;
    },
    get ending() {
      return ending;
    },
    diedAt: (id) => deaths.get(id) ?? null,
    tick: () => {
      const commands = commandsOfTick();
      record(sim, before);
      step(sim, commands);
      remember();
      for (const listener of listeners) listener.ticked?.(sim);
    },
    play: (commands) => {
      played.push(...commands);
    },
    restart: (next = runningSeed) => {
      runningSeed = next;
      sim = createFight(room, runningSeed, world);
      record(sim, before);
      played.length = 0;
      ending = null;
      deaths.clear();
      input?.reset();
      for (const listener of listeners) listener.restarted?.(sim);
    },
    listen: (listener) => {
      listeners.push(listener);
    },
    poseBetween: (id, part, out) => {
      const from = before[id];
      const to = sim.characters[id];
      if (!from || !to) throw new Error(`There is no character ${String(id)}`);
      const { position, facing } = to;
      // Written so that 1 gives where it is now, bit for bit.
      const rest = 1 - part;
      out.x = from.x * rest + position.x * part;
      out.y = from.y * rest + position.y * part;
      out.z = from.z * rest + position.z * part;
      // Nothing turns half a circle in one tick, so the two never cancel out.
      const x = from.facingX * rest + facing.x * part;
      const z = from.facingZ * rest + facing.z * part;
      const length = Math.hypot(x, z);
      out.facingX = x / length;
      out.facingZ = z / length;
      return out;
    },
  };
}
