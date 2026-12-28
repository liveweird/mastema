// Generated from schemas/save.schema.json by `make contracts`. Do not edit.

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
