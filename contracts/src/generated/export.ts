// Generated from schemas/export.schema.json by `make contracts`. Do not edit.

/**
 * The runs that have ended, the last 200 of them, the latest last. It holds each id once.
 *
 * @maxItems 200
 */
export type RunRecord = RecordedRun[];

/**
 * The file that a player takes his runs away in: the record of those that have ended, and the one that is saved. It carries no settings.
 */
export interface ExportFile {
  /**
   * The version of the shape of this file.
   */
  format: number;
  record: RunRecord;
  /**
   * The run in progress, or null where none is saved.
   */
  run: ExportedRun | null;
}
/**
 * One run that has ended: it cannot be taken up again.
 */
export interface RecordedRun {
  /**
   * The id of the run, as in its file.
   */
  id: string;
  /**
   * The name of the player's class.
   */
  playerClass: string;
  /**
   * The seed of the dungeon.
   */
  dungeon: number;
  /**
   * How hard the run is. Only a run that is not Normal states it: one without is Normal, as is every run from before there were levels.
   */
  level?: 'easy' | 'hard';
  /**
   * How it ended: he left by the exit, he died, or the player gave it up.
   */
  outcome: 'escaped' | 'died' | 'givenUp';
  /**
   * How many treasures he took.
   */
  taken: number;
  /**
   * How many treasures the run had.
   */
  treasures: number;
  /**
   * What the treasures that he took were worth together. Left out by a run from before treasure had a worth.
   */
  worth?: number;
  /**
   * How long it was played, in ticks, 60 a second.
   */
  ticks: number;
  /**
   * When the run began, as an ISO 8601 time in UTC.
   */
  began: string;
}
/**
 * The saved run, whole: its file, and what the save knows of it beside that.
 */
export interface ExportedRun {
  file: RunFile;
  /**
   * How many treasures he has taken.
   */
  taken: number;
  /**
   * How many treasures the run has.
   */
  treasures: number;
  /**
   * What the treasures that he has taken are worth together. Left out by a run from before treasure had a worth.
   */
  worth?: number;
}
/**
 * A run of a dungeon as it is kept: what it was made from, the commands it was given and what came of them. It carries no setup, which is built again from the content.
 */
export interface RunFile {
  /**
   * The version of the shape of this file and of its chunks of commands.
   */
  format: number;
  /**
   * The version of the game that wrote it, for whoever reads the file.
   */
  build: string;
  /**
   * The version of the rules that the run was played by.
   */
  rulesVersion: number;
  /**
   * The version of the generator that made the dungeon.
   */
  generatorVersion: number;
  /**
   * The id of the kind of dungeon.
   */
  kind: string;
  /**
   * The seed of the dungeon.
   */
  dungeon: number;
  /**
   * The seed of the run.
   */
  seed: number;
  /**
   * The name of the player's class.
   */
  playerClass: string;
  /**
   * How hard the run is. Only a run that is not Normal states it: one without is Normal, as is every run from before there were levels.
   */
  level?: 'easy' | 'hard';
  /**
   * FNV-1a of 32 bits over the JSON of the setup that the run was made from.
   */
  fingerprint: number;
  /**
   * How long the run is, in ticks, 60 a second.
   */
  ticks: number;
  /**
   * The commands of the run in chunks, in their order. Each chunk is base64 of the bytes that apps/game/src/save/codec.ts writes.
   */
  commands: string[];
  /**
   * One every 600 ticks and one on the last tick.
   */
  checkpoints: RunCheckpoint[];
  /**
   * A name of this run alone, drawn as it began.
   */
  id: string;
  /**
   * When the run began, as an ISO 8601 time in UTC.
   */
  began: string;
}
/**
 * What the state of the run came to after a tick.
 */
export interface RunCheckpoint {
  /**
   * The tick, counted from 1.
   */
  tick: number;
  /**
   * What hashSim said after it.
   */
  hash: number;
}
