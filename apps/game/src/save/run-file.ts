// A run of a dungeon as a file: it names the seed and the class, and carries no setup, which is built
// again from the content. No engine here, so that tests run it in Node.
import type { RunFile } from '@mastema/contracts';
import { GENERATOR_VERSION } from '@mastema/dungeon-gen';
import { type Recording, RECORDING_FORMAT, type Setup } from '@mastema/sim';

import { CLASSES, type PlayerClass } from '../classes';
import { setupOf } from '../duel';
import { dungeonOf, KIND } from '../dungeon';
import { decodeCommands, encodeCommands } from './codec';
import { fingerprintOf } from './fingerprint';

/** The version of the shape of a file and of its chunks. Raise it with every change of either. */
export const RUN_FORMAT = 1;

/** Ticks between two checkpoints of a file. A recording has more of them than a file needs. */
const CHECK_EVERY = 600;

/** What a recording does not say of its run. */
export type RunFacts = Pick<RunFile, 'build' | 'dungeon' | 'playerClass' | 'id' | 'began'>;

/** The file of the run of a dungeon that `recording` is of. */
export function runFileOf(
  recording: Recording,
  { build, dungeon, playerClass, id, began }: RunFacts,
): RunFile {
  const { rulesVersion, setup, ticks, commands, checkpoints } = recording;
  return {
    format: RUN_FORMAT,
    build,
    rulesVersion,
    generatorVersion: GENERATOR_VERSION,
    kind: KIND,
    dungeon,
    seed: setup.seed,
    playerClass,
    fingerprint: fingerprintOf(setup),
    ticks,
    commands: [encodeCommands(commands)],
    checkpoints: checkpoints.filter(({ tick }) => tick % CHECK_EVERY === 0 || tick === ticks),
    id,
    began,
  };
}

/** What a run begins with. */
export interface Start {
  /** The id of the room. */
  readonly room: string;
  readonly setup: Setup;
}

/** Builds it again from the content as it is now. Throws for a class that there is not. */
export function startOf({
  dungeon,
  seed,
  playerClass,
}: Pick<RunFile, 'dungeon' | 'seed' | 'playerClass'>): Start {
  const classes: Readonly<Record<string, PlayerClass>> = CLASSES;
  const chosen = Object.hasOwn(classes, playerClass) ? classes[playerClass] : undefined;
  if (!chosen) throw new Error(`There is no class '${playerClass}'`);
  const { room } = dungeonOf(dungeon, chosen);
  // A recording has its own numbers: what changes the content later does not touch them.
  return { room: room.id, setup: structuredClone(setupOf(room, seed)) };
}

/**
 * The run of a file as a recording, for `checkRecording` and `replay` to check. It does not ask
 * whether the content is still that of the file: `readRunFile` does. Throws for a broken chunk.
 */
export function recordingOf(file: RunFile, { room, setup }: Start = startOf(file)): Recording {
  return {
    format: RECORDING_FORMAT,
    rulesVersion: file.rulesVersion,
    room,
    setup,
    ticks: file.ticks,
    commands: file.commands.flatMap((chunk) => decodeCommands(chunk)),
    checkpoints: file.checkpoints,
  };
}
