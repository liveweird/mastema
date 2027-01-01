// Many fights of the bot against its foes, and what each says. The bot is the brain of the player's
// class: it learns what his senses show and gives the commands that a player could. A script may have
// him for the start of a fight, or for all of it.
import type { Character, Room } from '@mastema/contracts';
import {
  arrowsOf,
  type Command,
  commandsOf,
  createRecorder,
  describeCombat,
  type IWorldQuery,
  type Recording,
  type Sim,
  simOf,
  step,
  TICKS_PER_SECOND,
} from '@mastema/sim';

import { BURNABLES, PIECES } from '../../src/content';
import { createFight, type FightContent, playerOf, setupOf } from '../../src/duel';
import type { LevelName } from '../../src/level';
import { worldBoxesOf } from '../../src/world/pieces';
import { createWorld } from '../../src/world/world';

/** A duel that is not over by then counts as not won, in ticks. A fight of content says its own. */
export const TIME_OUT = 90 * TICKS_PER_SECOND;

/** What a fighter can do besides its skills. */
export const VERBS = ['block', 'parry', 'dodge', 'feint'] as const;
export type Verb = (typeof VERBS)[number];

/** What can happen to a fighter besides, that rules of their own govern. */
export const MOMENTS = ['guardBroken', 'hitFromBehind', 'searched'] as const;
export type Moment = (typeof MOMENTS)[number];

/** What one fighter did in one fight. */
export interface Deeds {
  readonly character: string;
  /** How often it did each. A block that broke the guard counts as one. */
  readonly verbs: Record<Verb, number>;
  /** For each of its skills, how often it was committed to it, hit with it, and the health it took. */
  readonly skills: Record<string, { uses: number; hits: number; damage: number }>;
  healthLeft: number;
  /** For each of its skills that looses: how many arrows left the bow, and how many a guard met. */
  readonly shots: Record<string, { loosed: number; blocked: number }>;
  /** For each kind of arrow that it begins with: what is left at the end, and whether it had none. */
  readonly quivers: Record<string, { left: number; ranDry: boolean }>;
  /** How many of its blows counted for more, on one who had not been alerted to it. */
  ambushes: number;
  /** The skill or the effect that last took its health, or `null`: of the dead, what killed it. */
  lastHarm: string | null;
  /** How many arrows it picked up. */
  took: number;
  /** How often it took flight. */
  fled: number;
  /** How often it came down from a fall. */
  landed: number;
  /** How often its hand opened a door. */
  opened: number;
  /** How often its guard was broken, it was hit from behind, and it went to look for one it lost. */
  readonly moments: Record<Moment, number>;
}

export interface FightRecord {
  readonly seed: number;
  /** The side that was left; `null` when time ran out, or when both fell on one tick. */
  readonly winner: Character['side'] | null;
  readonly timedOut: boolean;
  readonly ticks: number;
  /** The tick on which one of them first knew for sure of the other. */
  readonly metAt: number;
  /** By character id. */
  readonly deeds: readonly Deeds[];
  /** Whether the opening of a script came off. Left out where no script opens with a blow. */
  readonly cameOff?: boolean;
}

/** The bot of the Warrior: the file that `bot-file.test.ts` pins. */
const BOT = 'average-player';

/** Throws unless the player of the room has this personality, that of the bot that is measured. */
export function demandBot(room: Room, bot: string): void {
  const player = room.spawns.find(({ control }) => control === 'player');
  if (player?.personality !== bot) {
    throw new Error(`The player of the room '${room.id}' needs the personality '${bot}'`);
  }
}

/** The room with the bot in the player's place: the Warrior's, or that of another class. */
export function withBot(room: Room, bot = BOT): Room {
  demandBot(room, bot);
  return { ...room, spawns: room.spawns.map((spawn) => ({ ...spawn, control: 'brain' })) };
}

function emptyDeeds({ stats, skills }: Sim['characters'][number]): Deeds {
  return {
    character: stats.id,
    verbs: { block: 0, parry: 0, dodge: 0, feint: 0 },
    skills: Object.fromEntries(skills.map(({ id }) => [id, { uses: 0, hits: 0, damage: 0 }])),
    healthLeft: 0,
    shots: Object.fromEntries(
      skills.flatMap(({ id, ammunition }) =>
        ammunition === null ? [] : [[id, { loosed: 0, blocked: 0 }]],
      ),
    ),
    quivers: Object.fromEntries(
      stats.supplies.ammunition.map(({ kind, count }) => [kind, { left: count, ranDry: false }]),
    ),
    ambushes: 0,
    lastHarm: null,
    took: 0,
    fled: 0,
    landed: 0,
    opened: 0,
    moments: { guardBroken: 0, hitFromBehind: 0, searched: 0 },
  };
}

/** Adds what happened in the last tick to what each has done. */
function count(sim: Sim, deeds: readonly Deeds[]): void {
  const skillOf = (id: number, skill: string) => {
    const found = deeds[id]?.skills[skill];
    if (!found) throw new Error(`Character ${String(id)} has no skill '${skill}'`);
    return found;
  };
  const did = (id: number, verb: Verb): void => {
    const its = deeds[id];
    if (its) its.verbs[verb] += 1;
  };
  const befell = (id: number, moment: Moment): void => {
    const its = deeds[id];
    if (its) its.moments[moment] += 1;
  };
  /** A guard met it: it counts where it was an arrow. */
  const metGuard = (by: number, skill: string): void => {
    const shot = deeds[by]?.shots[skill];
    if (shot) shot.blocked += 1;
  };
  const loosed = (id: number, skill: string): void => {
    const its = deeds[id];
    const shot = its?.shots[skill];
    if (shot) shot.loosed += 1;
    const kind = sim.characters[id]?.skills.find((one) => one.id === skill)?.ammunition;
    const quiver = kind ? its?.quivers[kind] : undefined;
    if (kind && quiver && arrowsOf(sim, id, kind) === 0) quiver.ranDry = true;
  };
  const harmed = (id: number, by: string): void => {
    const its = deeds[id];
    if (its) its.lastHarm = by;
  };
  for (const event of sim.events) {
    switch (event.kind) {
      case 'committed':
        skillOf(event.character, event.skill).uses += 1;
        break;
      case 'hit': {
        const skill = skillOf(event.by, event.skill);
        skill.hits += 1;
        skill.damage += event.damage;
        if (event.rear) befell(event.character, 'hitFromBehind');
        if (event.damage > 0) harmed(event.character, event.skill);
        const its = deeds[event.by];
        if (its && event.ambush) its.ambushes += 1;
        break;
      }
      case 'hurt':
        harmed(event.character, event.effect);
        break;
      case 'guardBroken':
        befell(event.character, 'guardBroken');
        did(event.character, 'block');
        metGuard(event.by, event.skill);
        break;
      case 'blocked':
        did(event.character, 'block');
        metGuard(event.by, event.skill);
        break;
      case 'loosed':
        loosed(event.character, event.skill);
        break;
      case 'noticed':
        if (event.stage === 'searching') befell(event.character, 'searched');
        break;
      case 'parried':
        did(event.character, 'parry');
        metGuard(event.by, event.skill);
        break;
      case 'dodged':
        did(event.character, 'dodge');
        break;
      case 'feinted':
        did(event.character, 'feint');
        break;
      case 'fled': {
        const its = deeds[event.character];
        if (its) its.fled += 1;
        break;
      }
      case 'opened': {
        const its = deeds[event.character];
        if (its) its.opened += 1;
        break;
      }
      case 'landed': {
        const its = deeds[event.character];
        if (its) its.landed += 1;
        break;
      }
      case 'took': {
        const its = deeds[event.character];
        if (its && event.item === 'arrow') its.took += 1;
        break;
      }
      default:
        break;
    }
  }
}

/** How a fight begins, where that is not as content and the room state it, and who looks on. */
export interface Beginning {
  /** The tables that it is made of. */
  readonly content?: FightContent;
  /** How hard it is. Left out, Normal. */
  readonly level?: LevelName | undefined;
  /** Called with the simulation before its first tick. */
  readonly begin?: (sim: Sim) => void;
  /** Called after each tick, also after the last. */
  readonly seen?: ((sim: Sim) => void) | undefined;
}

/**
 * One fight to its end, or until its time-out. `player`, if given, commands whoever no brain does.
 */
export function fightOut(
  room: Room,
  seed: number,
  world: IWorldQuery,
  player: Player = () => [],
  timeOut = TIME_OUT,
  { content, level, begin, seen }: Beginning = {},
): FightRecord {
  const sim = createFight(room, seed, world, content, level);
  begin?.(sim);
  const deeds = sim.characters.map(emptyDeeds);
  let metAt = 0;
  let winner: Character['side'] | null = null;
  let over = false;
  while (!over && sim.tick < timeOut) {
    step(sim, player(sim));
    count(sim, deeds);
    seen?.(sim);
    for (const event of sim.events) {
      if (event.kind === 'noticed' && event.stage === 'alerted' && metAt === 0) metAt = sim.tick;
      if (event.kind !== 'ended') continue;
      over = true;
      winner = event.winner;
    }
  }
  for (const [id, its] of deeds.entries()) {
    its.healthLeft = describeCombat(sim, id).health;
    for (const [kind, quiver] of Object.entries(its.quivers)) quiver.left = arrowsOf(sim, id, kind);
  }
  return { seed, winner, timedOut: !over, ticks: sim.tick, metAt, deeds };
}

/** The seeds of a batch: each from the first to the last, both included. */
export interface Seeds {
  readonly from: number;
  readonly to: number;
}

/** A fight for each seed, all on one world. A `script` is made anew for each. */
export async function runBatch(
  room: Room,
  { from, to }: Seeds,
  {
    player,
    timeOut,
    script,
    level,
  }: {
    player?: Player;
    timeOut?: number;
    script?: () => Script;
    level?: LevelName | undefined;
  } = {},
): Promise<FightRecord[]> {
  const world = await createWorld(worldBoxesOf(room, PIECES, BURNABLES));
  const fight = (seed: number): FightRecord => {
    const its = script?.();
    const beginning = { level, seen: its?.seen };
    const record = fightOut(room, seed, world, its?.player ?? player, timeOut, beginning);
    const cameOff = its?.cameOff?.();
    return cameOff === undefined ? record : { ...record, cameOff };
  };
  try {
    return Array.from({ length: to - from + 1 }, (_, index) => fight(from + index));
  } finally {
    world.destroy();
  }
}

/** What a player gives for the next tick, going by the simulation after the last one. */
export type Player = (sim: Sim) => readonly Command[];

/** One who has the player of one fight for its start, or for all of it. */
export interface Script {
  readonly player: Player;
  /** Called after each tick, also after the last, for what happened in it. */
  readonly seen?: (sim: Sim) => void;
  /**
   * Whether the blow that it opens with struck one who had not been alerted to him. Left out, it
   * opens with none.
   */
  readonly cameOff?: () => boolean;
}

/** The bot as a player: it fights in a simulation of its own, which has to run in step. */
export function createBotPlayer(room: Room, seed: number, world: IWorldQuery): Player {
  const player = playerOf(room);
  if (player === undefined) throw new Error(`The room '${room.id}' has no player to stand in for`);
  const bot = createFight(withBot(room), seed, world);
  return () => {
    step(bot);
    return commandsOf(bot, player);
  };
}

/** A fight written down with the commands of `player`: in the recording no brain controls him. */
export function recordFight(
  room: Room,
  seed: number,
  world: IWorldQuery,
  player: Player = createBotPlayer(room, seed, world),
): Recording {
  const setup = setupOf(room, seed);
  const sim = simOf(setup, world);
  const recorder = createRecorder(room.id, setup);
  let over = false;
  while (!over && sim.tick < TIME_OUT) {
    const given = player(sim);
    step(sim, given);
    recorder.note(sim, given);
    over = sim.events.some(({ kind }) => kind === 'ended');
  }
  return recorder.file(sim);
}
