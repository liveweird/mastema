// The size at which the picture is drawn where nobody names one.

/** In pixels. */
export interface Size {
  readonly width: number;
  readonly height: number;
}

/** The most that the game draws of itself, and what a picture or a measurement is taken at. */
export const LARGEST: Size = { width: 2560, height: 1440 };
const LEAST: Size = { width: 1280, height: 720 };

/** The sides of the smallest picture of the shape that every size here has. */
const SHAPE: Size = { width: 16, height: 9 };

/**
 * The largest 16:9 size that fits the screen, given in device pixels, from 720p to 1440p. Always
 * 16:9: how much of the room one sees must not depend on the screen.
 */
export function automaticSize(screen: Size): Size {
  // To whole pixels first: a scale of the system can leave a side a hair off.
  const fits = Math.floor(
    Math.min(Math.round(screen.width) / SHAPE.width, Math.round(screen.height) / SHAPE.height),
  );
  const steps = Math.min(LARGEST.width / SHAPE.width, Math.max(LEAST.width / SHAPE.width, fits));
  return { width: steps * SHAPE.width, height: steps * SHAPE.height };
}
