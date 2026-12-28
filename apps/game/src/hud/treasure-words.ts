// What is said of the treasure of a run, on the end screen and in "Your runs". It imports nothing, so
// that the title can take it without the simulation.

/**
 * Such as `Treasure 2 of 3, worth 350`. A worth of 0 is not named, nor is that of a run from before
 * treasure had one.
 */
export function treasureWords({
  taken,
  treasures,
  worth,
}: {
  readonly taken: number;
  readonly treasures: number;
  readonly worth?: number | undefined;
}): string {
  const counted = `Treasure ${String(taken)} of ${String(treasures)}`;
  return worth ? `${counted}, worth ${String(worth)}` : counted;
}
