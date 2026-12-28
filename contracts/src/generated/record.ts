// Generated from schemas/record.schema.json by `make contracts`. Do not edit.

/**
 * The runs that have ended, the last 200 of them, the latest last. It holds each id once.
 *
 * @maxItems 200
 */
export type RunRecord = RecordedRun[];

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
