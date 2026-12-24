// How a shaft begins. Its light comes from one point in the air, and a beam drawn from there would
// hang in the room as a cone on its tip. So the beam comes out of the dark some way below. This
// changes what is seen in the air and nothing of the light on the floor.

/** The beam begins to show this far below its light, and is whole at the second, in metres. */
export const BEAM_SHOWS = { from: 0.6, whole: 3.4 } as const;

/** How much of the beam shows this far from its light, from 0 to 1. */
export function beamShare(along: number): number {
  const part = (along - BEAM_SHOWS.from) / (BEAM_SHOWS.whole - BEAM_SHOWS.from);
  const held = Math.min(1, Math.max(0, part));
  return held * held * (3 - 2 * held);
}
