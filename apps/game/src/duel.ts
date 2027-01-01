// One fight in a room: the simulation, the commands it is given and who hears what happens.
// No engine here, so that tests run it in Node.
import type { Character, Fight, Level, Room, Skill } from '@mastema/contracts';
import {
  type BurnablePlacement,
  type CharacterSpawn,
  type Checkpoint,
  type Command,
  createRecorder,
  type IWorldQuery,
  type LightPlacement,
  type Point,
  type Recording,
  type Setup,
  type Sim,
  simOf,
  type SimRules,
  step,
} from '@mastema/sim';

import type { PlayerClass } from './classes';
import { CONTENT, entry, PIECES, ROOMS, type Table } from './content';
import { DEFAULT_LEVEL, type LevelName } from './level';
import { isEnemy, onLevel } from './level-factors';
import { boxesOf, sizeOfPiece } from './world/pieces';

/** The tables of content that a fight is made of. */
export type FightContent = Pick<
  typeof CONTENT,
  | 'ammunition'
  | 'burnables'
  | 'characters'
  | 'combat'
  | 'effects'
  | 'groups'
  | 'items'
  | 'levels'
  | 'light-sources'
  | 'personalities'
  | 'senses'
  | 'skills'
>;

/** How far over his feet a torch begins, in metres. The run holds it in his hand from its first tick. */
const HELD = 1.5;

/** A lit torch in the hand of the spawn at this place of the list, as a light of a room. */
export function torchInHand(
  { x, y, z }: Room['spawns'][number]['position'],
  carriedBy: number,
): Room['lights'][number] {
  return {
    source: 'torch',
    position: { x, y: y + HELD, z },
    lit: true,
    mount: 'hand',
    towards: null,
    carriedBy,
  };
}

/**
 * The room of a fight, with those who take part in it in place of the room's own spawns, and after
 * its lights the torches that the fight hands them.
 */
export function roomOf({ id, room, spawns, torches }: Fight, rooms: Table<Room> = ROOMS): Room {
  const its = entry(rooms, room);
  if (torches.length === 0) return { ...its, spawns };
  const held = torches.map((place) => {
    const spawn = spawns[place];
    if (!spawn) throw new Error(`${id}: there is no spawn ${String(place)} to hold a torch`);
    return torchInHand(spawn.position, place);
  });
  return { ...its, lights: [...its.lights, ...held], spawns };
}

function lightsOf({ lights }: Room, content: FightContent): LightPlacement[] {
  return lights.map(({ source, position, lit, towards, carriedBy }) => ({
    source: entry(content['light-sources'], source),
    position,
    lit,
    towards,
    carriedBy,
  }));
}

/** The kind of thing that every wooden door is. It stands in no room: its doorway does. */
export const WOODEN_DOOR = 'door';

/** Whether a doorway has a door of wood, shut or open: a web is none. */
const isWooden = ({ door }: Room['doorways'][number]): boolean =>
  door === 'shut' || door === 'open';

/** The kind of a thing that burns with the light source of its fire, from these tables. */
function kindOf(id: string, content: FightContent): Pick<BurnablePlacement, 'kind' | 'source'> {
  const kind = entry(content.burnables, id);
  return { kind, source: entry(content['light-sources'], kind.light.source) };
}

/**
 * The things that burn in the room, as a run takes them: each with its kind, light and size, and
 * after them its wooden doors, in the order of their doorways.
 */
function burnablesOf({ burnables, doorways }: Room, content: FightContent): BurnablePlacement[] {
  const things = burnables.map(({ kind, position }) => {
    const found = kindOf(kind, content);
    return { ...found, position, ...sizeOfPiece(found.kind.piece, PIECES) };
  });
  const doors = doorways.flatMap((doorway, place): BurnablePlacement[] => {
    if (!isWooden(doorway)) return [];
    const { centre, size } = doorway;
    return [
      {
        ...kindOf(WOODEN_DOOR, content),
        position: { x: centre.x, y: centre.y - size.y / 2, z: centre.z },
        // Half the door's box, so that its flame is in the middle of it.
        height: size.y / 2,
        // Half a leaf: 0.5 m on a dungeon's door.
        radius: Math.max(size.x, size.z) / 4,
        doorway: place,
      },
    ];
  });
  return [...things, ...doors];
}

/**
 * The pools of the flasks that lie in the room or are carried, one for each: each is nowhere until its
 * flask has broken, and comes after all else that burns.
 */
function poolsOf(
  { finds }: Room,
  characters: readonly CharacterSpawn[],
  content: FightContent,
): BurnablePlacement[] {
  const items = [
    ...finds.map(({ item }) => item),
    ...characters.flatMap(({ carries }) => carries ?? []),
  ];
  return items.flatMap((id): BurnablePlacement[] => {
    const thrown = entry(content.items, id).throw;
    if (!thrown) return [];
    const found = kindOf(thrown.spills, content);
    // A pool is flat, and as wide as it burns.
    const radius = found.source.burns?.radius ?? 0;
    return [{ ...found, position: { x: 0, y: 0, z: 0 }, height: 0, radius, loose: true }];
  });
}

/** Whether a flask lies in the room or is carried into it. */
const hasFlask = (
  room: Room,
  carries: readonly string[],
  content: Pick<FightContent, 'items'>,
): boolean =>
  [...room.finds.map(({ item }) => item), ...carries].some(
    (id) => entry(content.items, id).throw !== null,
  );

/**
 * Whose spawn is the player's, for what he carries: the one under his control, or where his bot has
 * them all, the first that is no enemy. `undefined` for a room with nobody of his side.
 */
function carrierOf(room: Room, content: FightContent): number | undefined {
  const first = room.spawns.findIndex(
    ({ character }) => !isEnemy(entry(content.characters, character)),
  );
  return playerOf(room) ?? (first < 0 ? undefined : first);
}

/**
 * A character's id in the run is the place of its spawn in this list. Only a run with a fire has its
 * characters' fear of one.
 */
function spawnsOf(room: Room, content: FightContent, level: Level): CharacterSpawn[] {
  const carrier = carrierOf(room, content);
  const burning = hasFire(room, content) || hasFlask(room, level.carries, content);
  return room.spawns.map(({ character, control, personality, position, facing }, id) => {
    const its = onLevel(
      level,
      entry(content.characters, character),
      entry(content.personalities, personality),
    );
    const { fearsFire, ...without } = its.character;
    return {
      character: { ...without, ...(burning && { fearsFire }) },
      skills: its.character.skills.map((id) => entry(content.skills, id)),
      personality: its.personality,
      control,
      position,
      facing,
      // Left out where there is nothing, so that the setup is as before there were such levels.
      ...(id === carrier && level.carries.length > 0 && { carries: [...level.carries] }),
    };
  });
}

/** The skills that the weapons among the items give, by their ids. */
function skillsOfWeapons({ items, skills }: FightContent): Table<Skill> {
  return Object.fromEntries(
    Object.values(items)
      .flatMap(({ wield }) => wield?.skills ?? [])
      .map(({ skill }) => [skill, entry(skills, skill)]),
  );
}

/**
 * The rules of a run that are the same for every character, from these tables. Only a run with an
 * exit has those of leaving, only one with a web those of a web, only one with a fire those of fire
 * and what one who burns shines with, and only one with finds, or in which somebody carries an item,
 * those of the items and of their weapons' skills, so that the setup of one without, and what is kept
 * of it, are as before.
 */
export function rulesOf(
  content: FightContent,
  exits = false,
  items = false,
  webs = false,
  burning = false,
): SimRules {
  const { exit, web, fire, ...without } = entry(content.combat, 'rules');
  const { light } = fire.catches;
  return {
    combat: { ...without, ...(exits && { exit }), ...(webs && { web }), ...(burning && { fire }) },
    senses: entry(content.senses, 'rules'),
    effects: content.effects,
    ammunition: content.ammunition,
    groups: entry(content.groups, 'rules'),
    ...(items && { items: content.items, skills: skillsOfWeapons(content) }),
    ...(burning && { bodyFire: entry(content['light-sources'], light) }),
  };
}

/**
 * Whether there is a fire in the room, or can be one: a light that burns, or a thing that does, a
 * wooden door among them.
 */
export const hasFire = (
  { lights, burnables, doorways }: Room,
  content: Pick<FightContent, 'light-sources'> = CONTENT,
): boolean =>
  burnables.length > 0 ||
  doorways.some(isWooden) ||
  lights.some(({ source }) => entry(content['light-sources'], source).burns !== null);

/**
 * What a fight in the room is made from: all that a recording needs to run it again. Its characters
 * are as they are on the level, and the player carries what the level gives him.
 */
export function setupOf(
  room: Room,
  seed: number,
  content: FightContent = CONTENT,
  level: LevelName = DEFAULT_LEVEL,
): Setup {
  const characters = spawnsOf(room, content, entry(content.levels, level));
  const items = room.finds.length > 0 || characters.some(({ carries }) => carries !== undefined);
  const webs = room.webs.length > 0 || room.doorways.some(({ door }) => door === 'web');
  const pools = poolsOf(room, characters, content);
  const burnables = [...burnablesOf(room, content), ...pools];
  const burning = hasFire(room, content) || pools.length > 0;
  return {
    seed,
    boxes: boxesOf(room, PIECES, content.burnables),
    lights: lightsOf(room, content),
    rules: rulesOf(content, room.exits.length > 0, items, webs, burning),
    characters,
    // A room without doorways, exits, treasure, finds, webs over things or things that burn has none
    // of their keys, for the same reason.
    ...(room.doorways.length > 0 && { areas: room.areas, doorways: room.doorways }),
    ...(room.exits.length > 0 && { exits: room.exits }),
    ...(room.treasures.length > 0 && { treasures: room.treasures }),
    ...(room.finds.length > 0 && { finds: room.finds }),
    ...(room.webs.length > 0 && { webs: room.webs }),
    ...(burnables.length > 0 && { burnables }),
  };
}

/**
 * The simulation of a fight in the room, at tick 0, made of the game's content unless other tables
 * are given. It throws for content that makes no fight, as when two would start inside each other.
 */
export function createFight(
  room: Room,
  seed: number,
  world: IWorldQuery,
  content: FightContent = CONTENT,
  level: LevelName = DEFAULT_LEVEL,
): Sim {
  return simOf(setupOf(room, seed, content, level), world);
}

/** The id of the character that the player controls, if the room has one. */
export function playerOf({ spawns }: Room): number | undefined {
  const id = spawns.findIndex(({ control }) => control === 'player');
  return id < 0 ? undefined : id;
}

/** The room with the character and the bot of this class in the place of its player. */
export function withClass(room: Room, { character, personality }: PlayerClass): Room {
  const player = playerOf(room);
  const spawns = room.spawns.map((spawn, id) =>
    id === player ? { ...spawn, character, personality } : spawn,
  );
  return { ...room, spawns };
}

/** Where the commands of a tick come from: the keys and the mouse in the game. */
export interface CommandSource {
  /** The commands for the next tick. The list and what is in it are only good until the next call. */
  commands(sim: Sim): readonly Command[];
  /** A new fight has begun: what was given before counts no more. */
  reset(): void;
  /** A saved run has been taken up: the keys go on from what its character was doing. */
  takeUp?(sim: Sim): void;
}

/** Someone who wants to know what happens in a fight. */
export interface DuelListener {
  /**
   * That `ticked` only draws, and `takenUp` can make up for all of it: a saved run that is run again
   * then leaves `ticked` out, which would take long.
   */
  readonly drawsOnly?: boolean;
  /**
   * One tick has run. `sim.events` holds what happened in it, until the next one, and `commands`
   * what it was given for it. The list and what is in it are only good until the next call.
   */
  ticked?(sim: Sim, commands: readonly Command[]): void;
  /** A new fight has begun, in a new simulation. */
  restarted?(sim: Sim): void;
  /** The fight is left for good, for another page. */
  abandoned?(): void;
  /** A saved run has been run again to where it was left: what was felt on the way is over. */
  takenUp?(sim: Sim): void;
}

/** A point that can be written to. */
export interface Place {
  x: number;
  y: number;
  z: number;
}

/** Where a character stands and which way it faces. */
export interface Pose extends Place {
  facingX: number;
  facingZ: number;
}

/** How and when a fight ended. */
export interface Ending {
  /** The tick on which it did. */
  readonly at: number;
  /** The side that is left; `null` when the last of both fell at once. */
  readonly winner: Character['side'] | null;
  /** Whether one of that side left by an exit, rather than outlived the others. */
  readonly escaped: boolean;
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
  /**
   * Takes the commands for one tick, steps, and tells the listeners. With `given`, those are all of
   * them: neither the input nor what was played is asked, as for a saved run that is run again.
   * `check` says whether the recording has a checkpoint on it. Left out, it has one each full second.
   */
  tick(given?: readonly Command[], check?: boolean): void;
  /** Commands for the next tick, on top of those of the input. They have the last word. */
  play(commands: readonly Command[]): void;
  /**
   * Builds the fight again on the same world, with the seed it had unless one is given. Returns
   * `null`, or why no fight could be built from the content as it is now; then nothing has changed.
   */
  restart(seed?: number): string | null;
  /** Tells the listeners that the fight is given up for another page. */
  abandon(): void;
  /** Call once a saved run has been run again to where it was left. */
  takenUp(): void;
  listen(listener: DuelListener): void;
  /**
   * The fight that runs now, from its first tick to its last so far, for a file. A tick that has
   * thrown is its last, so that it throws again where it is run again.
   */
  recording(): Recording;
  /**
   * The checkpoint of the last tick, which the recording may have worked out already (`tick`).
   * It throws at tick 0, which has none.
   */
  lastCheckpoint(): Checkpoint;
  /**
   * Writes into `out` where a character is to be drawn: `part` of the way from where it was before
   * the last tick, at 0, to where it is now, at 1. Returns `out`.
   */
  poseBetween(id: number, part: number, out: Pose): Pose;
  /**
   * The same for a light: a carried one moves as its carrier does, one in flight or lent to things
   * that burn goes its way, any other stays. `index` is its place among the lights of the simulation.
   * Writes into `out` and returns it.
   */
  lightBetween(index: number, part: number, out: Place): Place;
}

export interface DuelOptions {
  readonly room: Room;
  readonly seed: number;
  /** How hard each fight is. Left out, Normal. */
  readonly level?: LevelName | undefined;
  readonly world: IWorldQuery;
  /** Left out, no key or mouse commands anyone. */
  readonly input?: CommandSource | undefined;
  /** Changes what each fight begins with. A shot does. */
  readonly adapt?: ((setup: Setup) => Setup) | undefined;
}

/** Where everything was before the last tick. The simulation moves things in place. */
interface Before {
  /** By id. */
  readonly poses: Pose[];
  /** In the order of the lights, with whom each burned on. */
  readonly lights: (Place & { burnsOn: number | null })[];
}

function keepPlaces(sim: Sim, { poses, lights }: Before): void {
  for (let index = 0; index < sim.lights.length; index++) {
    const light = sim.lights[index];
    if (!light) continue;
    const at = light.position;
    const place = (lights[index] ??= { x: 0, y: 0, z: 0, burnsOn: null });
    place.burnsOn = light.burnsOn;
    place.x = at.x;
    place.y = at.y;
    place.z = at.z;
  }
  for (const { id, position, facing } of sim.characters) {
    const pose = (poses[id] ??= { x: 0, y: 0, z: 0, facingX: 0, facingZ: 0 });
    pose.x = position.x;
    pose.y = position.y;
    pose.z = position.z;
    pose.facingX = facing.x;
    pose.facingZ = facing.z;
  }
}

/**
 * The most that a light which nobody has carried moves in a tick and is drawn on its way, in metres.
 * The schema of the rules lets none glide faster.
 */
const GLIDES_AT_MOST = 0.25;

const isNear = (a: Point, b: Point): boolean =>
  Math.abs(a.x - b.x) + Math.abs(a.y - b.y) + Math.abs(a.z - b.z) <= GLIDES_AT_MOST;

/** Writes the point `part` of the way between two. At 1 it is `to`, bit for bit. */
function between(from: Point, to: Point, part: number, out: Place): void {
  const rest = 1 - part;
  out.x = from.x * rest + to.x * part;
  out.y = from.y * rest + to.y * part;
  out.z = from.z * rest + to.z * part;
}

export function createDuel({
  room,
  seed,
  level,
  world,
  input,
  adapt = (setup) => setup,
}: DuelOptions): Duel {
  let runningSeed = seed;
  let setup = adapt(setupOf(room, runningSeed, CONTENT, level));
  let sim = simOf(setup, world);
  let recorder = createRecorder(room.id, setup);
  const before: Before = { poses: [], lights: [] };
  keepPlaces(sim, before);
  const listeners: DuelListener[] = [];
  const played: Command[] = [];
  const both: Command[] = [];
  const none: readonly Command[] = [];
  /** The commands of a tick that has begun and not ended, so of one that has thrown. */
  let unended: readonly Command[] | null = null;
  // The simulation says these once, in the events of one tick. The picture asks on every frame.
  let ending: Ending | null = null;
  const deaths = new Map<number, number>();

  const remember = (): void => {
    for (let i = 0; i < sim.events.length; i++) {
      const event = sim.events[i];
      if (event?.kind === 'died') deaths.set(event.character, sim.tick);
      else if (event?.kind === 'ended') {
        const escaped = sim.events.some(({ kind }) => kind === 'left');
        ending = { at: sim.tick, winner: event.winner, escaped };
      }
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
    tick: (given, check) => {
      const commands = given ?? commandsOfTick();
      keepPlaces(sim, before);
      unended = commands;
      step(sim, commands);
      recorder.note(sim, commands, check);
      unended = null;
      remember();
      for (const listener of listeners) {
        if (given === undefined || !listener.drawsOnly) listener.ticked?.(sim, commands);
      }
    },
    play: (commands) => {
      played.push(...commands);
    },
    restart: (next = runningSeed) => {
      let made: Setup;
      let fight: Sim;
      try {
        made = adapt(setupOf(room, next, CONTENT, level));
        fight = simOf(made, world);
      } catch (error) {
        return error instanceof Error ? error.message : String(error);
      }
      runningSeed = next;
      setup = made;
      sim = fight;
      recorder = createRecorder(room.id, setup);
      keepPlaces(sim, before);
      played.length = 0;
      unended = null;
      ending = null;
      deaths.clear();
      input?.reset();
      for (const listener of listeners) listener.restarted?.(sim);
      return null;
    },
    abandon: () => {
      for (const listener of listeners) listener.abandoned?.();
    },
    takenUp: () => {
      input?.takeUp?.(sim);
      for (const listener of listeners) listener.takenUp?.(sim);
    },
    listen: (listener) => {
      listeners.push(listener);
    },
    recording: () => recorder.file(sim, unended),
    lastCheckpoint: () => {
      const last = recorder.file(sim).checkpoints.at(-1);
      if (last?.tick !== sim.tick) throw new Error('There is no checkpoint of tick 0');
      return last;
    },
    poseBetween: (id, part, out) => {
      const from = before.poses[id];
      const to = sim.characters[id];
      if (!from || !to) throw new Error(`There is no character ${String(id)}`);
      const { position, facing } = to;
      between(from, position, part, out);
      const rest = 1 - part;
      // Nothing turns half a circle in one tick, so the two never cancel out.
      const x = from.facingX * rest + facing.x * part;
      const z = from.facingZ * rest + facing.z * part;
      const length = Math.hypot(x, z);
      out.facingX = x / length;
      out.facingZ = z / length;
      return out;
    },
    lightBetween: (index, part, out) => {
      const from = before.lights[index];
      const to = sim.lights[index];
      if (!from || !to) throw new Error(`There is no light ${String(index)}`);
      // What nobody has ever carried only glides, a little each tick, or goes with the one on whom it
      // burns, however fast. One that is lent anew is at once where it burns, and is not drawn on its
      // way there.
      const goesAlong = to.burnsOn !== null && to.burnsOn === from.burnsOn;
      const jumped = to.lastCarrier === null && !goesAlong && !isNear(from, to.position);
      between(from, to.position, jumped ? 1 : part, out);
      return out;
    },
  };
}
