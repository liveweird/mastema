// A fight written down: what it was made from, the commands it was given and what came of them. The
// same rules run it again, tick for tick. docs/design/simulation.md says the same in words.
import type {
  RoomArea,
  RoomDoorway,
  RoomExit,
  RoomFind,
  RoomTreasure,
  RoomWeb,
} from '@mastema/contracts';

import type { BurnablePlacement } from './burnables';
import { type CharacterSpawn, copyOf } from './characters';
import type { Command } from './commands';
import { hashSim, RULES_VERSION } from './hash';
import {
  createSim,
  type LightPlacement,
  type RunningSim,
  type Sim,
  type SimRules,
  step,
} from './sim';
import { TICKS_PER_SECOND } from './time';
import type { Box, IWorldQuery } from './world-query';

/** All that a fight is made from, but for the world, which the boxes describe. Plain data. */
export interface Setup {
  readonly seed: number;
  /** What is solid. Whoever runs the fight builds the world from these. */
  readonly boxes: readonly Box[];
  readonly lights: readonly LightPlacement[];
  readonly rules: SimRules;
  readonly characters: readonly CharacterSpawn[];
  /** Only a place with doorways has these two. */
  readonly areas?: readonly RoomArea[];
  readonly doorways?: readonly RoomDoorway[];
  /** Only a place that can be left has this. */
  readonly exits?: readonly RoomExit[];
  /** Only a place with treasure has this. */
  readonly treasures?: readonly RoomTreasure[];
  /** And only one with finds, this. */
  readonly finds?: readonly RoomFind[];
  /** And only one with webs over things, this. */
  readonly webs?: readonly RoomWeb[];
  /** And only one with things that burn, this. */
  readonly burnables?: readonly BurnablePlacement[];
}

/** The commands given for one tick, in their order. */
export interface Given {
  readonly tick: number;
  readonly given: readonly Command[];
}

/** What `hashSim` said after a tick. */
export interface Checkpoint {
  readonly tick: number;
  readonly hash: number;
}

/** A fight as a file holds it. It has its own numbers, so a change of content/ does not touch it. */
export interface Recording {
  /** `RECORDING_FORMAT` when it was written. */
  readonly format: number;
  /** `RULES_VERSION` when it was written. */
  readonly rulesVersion: number;
  /** The id of the room, for whoever reads the file. A replay goes by the setup alone. */
  readonly room: string;
  readonly setup: Setup;
  /** How long it is. */
  readonly ticks: number;
  /** Only the ticks for which there were any. */
  readonly commands: readonly Given[];
  /** One for each second, unless the recorder was told otherwise, and one for the last tick. */
  readonly checkpoints: readonly Checkpoint[];
}

/** The version of the shape of a file. Raise it with every change of `Recording`. */
export const RECORDING_FORMAT = 1;

/** The longest fight that is replayed, an hour. A broken file must not run for ever. */
const MOST_TICKS = 3600 * TICKS_PER_SECOND;

/** Ticks between two checkpoints, unless the recorder is told which ticks are to be one. */
const CHECK_EVERY = 60;

/** The simulation of a setup, at tick 0. `world` has to be that of its boxes. */
export function simOf(setup: Setup, world: IWorldQuery): Sim {
  return createSim({ ...setup, world });
}

export interface Recorder {
  /**
   * Writes down the tick that `sim` has just run and the commands that it was given for it. `check`
   * says whether it is a checkpoint. Left out, each full second is one.
   */
  note(sim: Sim, commands: readonly Command[], check?: boolean): void;
  /**
   * The recording up to the last tick of `sim`. What follows does not change it. `unended` are the
   * commands of a tick that has thrown, in the middle of which `sim` stands. It is then the last of
   * the recording, with the hash of now: run again it throws before anyone compares it.
   */
  file(sim: Sim, unended?: readonly Command[] | null): Recording;
}

/** Writes down one fight in a room from its first tick on. It copies what it is given. */
export function createRecorder(room: string, setup: Setup): Recorder {
  const kept = copyOf(setup);
  const commands: Given[] = [];
  const checkpoints: Checkpoint[] = [];
  let last = 0;
  const copyOfAll = (given: readonly Command[]): Command[] =>
    given.map((command) => ({ ...command }));
  return {
    note: (sim, given, check = sim.tick % CHECK_EVERY === 0) => {
      const { tick } = sim;
      last += 1;
      if (tick !== last) throw new Error(`The recording is missing tick ${String(last)}`);
      if (given.length > 0) commands.push({ tick, given: copyOfAll(given) });
      if (check) checkpoints.push({ tick, hash: hashSim(sim) });
    },
    file: (sim, unended) => {
      const tick = unended ? last + 1 : last;
      const isChecked = tick === 0 || checkpoints.at(-1)?.tick === tick;
      return {
        format: RECORDING_FORMAT,
        rulesVersion: RULES_VERSION,
        room,
        setup: kept,
        ticks: tick,
        commands: unended?.length
          ? [...commands, { tick, given: copyOfAll(unended) }]
          : [...commands],
        checkpoints: isChecked ? [...checkpoints] : [...checkpoints, { tick, hash: hashSim(sim) }],
      };
    },
  };
}

export interface Replayed {
  /** The simulation after the last tick. */
  readonly sim: Sim;
  /**
   * The tick of the first checkpoint that came out otherwise, or `null`. The runs parted on it or
   * after the checkpoint before it.
   */
  readonly differsAt: number | null;
}

/** Throws unless the ticks rise and lie within the fight. */
function checkOrder(what: string, marks: readonly { readonly tick: number }[], ticks: number) {
  let last = 0;
  for (const { tick } of marks) {
    if (!Number.isSafeInteger(tick) || tick <= last || tick > ticks) {
      throw new Error(
        `This fight has a ${what} on tick ${String(tick)}, after tick ${String(last)} of ` +
          String(ticks),
      );
    }
    last = tick;
  }
}

/**
 * Throws when a file cannot be replayed: it is of another format or of other rules, or its ticks make
 * no sense. Without this a broken file would seem to run without a fault. It reads the versions first
 * and needs no world, so ask it before you build one.
 */
export function checkRecording(file: Recording): void {
  const { format, rulesVersion, ticks, commands, checkpoints } = file;
  if (format !== RECORDING_FORMAT) {
    throw new Error(
      `This fight is a file of format ${String(format)}, and only format ` +
        `${String(RECORDING_FORMAT)} can be read`,
    );
  }
  if (rulesVersion !== RULES_VERSION) {
    throw new Error(
      `This fight was recorded with version ${String(rulesVersion)} of the rules, and these are ` +
        `version ${String(RULES_VERSION)}`,
    );
  }
  if (!Number.isSafeInteger(ticks) || ticks < 1 || ticks > MOST_TICKS) {
    throw new Error(
      `This fight has a length of ${String(ticks)} ticks, and not 1 to ${String(MOST_TICKS)}`,
    );
  }
  checkOrder('command', commands, ticks);
  checkOrder('checkpoint', checkpoints, ticks);
  if (checkpoints.at(-1)?.tick !== ticks) {
    throw new Error(`This fight has no checkpoint on its last tick, ${String(ticks)}`);
  }
}

/**
 * Runs a recorded fight again in `world`, which has to be that of its boxes, and compares it at each
 * checkpoint. `ticked` is called after every tick. It throws for a file that `checkRecording` refuses.
 */
export function replay(file: Recording, world: IWorldQuery, ticked?: (sim: Sim) => void): Replayed {
  checkRecording(file);
  const { setup, ticks, commands, checkpoints } = file;
  const sim = simOf(setup, world);
  let differsAt: number | null = null;
  let nextGiven = 0;
  let nextCheck = 0;
  while (sim.tick < ticks) {
    const due = commands[nextGiven];
    if (due?.tick === sim.tick + 1) {
      nextGiven += 1;
      step(sim, due.given);
    } else {
      step(sim);
    }
    const check = checkpoints[nextCheck];
    if (check?.tick === sim.tick) {
      nextCheck += 1;
      if (differsAt === null && check.hash !== hashSim(sim)) differsAt = sim.tick;
    }
    ticked?.(sim);
  }
  if (nextGiven < commands.length || nextCheck < checkpoints.length) {
    throw new Error('The replay has not used every command and checkpoint of the file');
  }
  return { sim, differsAt };
}

/**
 * The commands that the brain of a character gave on the last tick, as copies: what a player would
 * have to give for the same fight.
 */
export function commandsOf(sim: Sim, character: number): Command[] {
  const { orders } = sim as RunningSim;
  return orders
    .filter((order) => order.character === character)
    .map((order): Command => ({ ...order }));
}
