/** The simulation advances in whole ticks. */
export const TICKS_PER_SECOND = 60;

/** Content states seconds; this gives the nearest whole number of ticks. */
export function secondsToTicks(seconds: number): number {
  return Math.round(seconds * TICKS_PER_SECOND);
}
