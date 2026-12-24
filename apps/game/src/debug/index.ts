// What a developer sees on screen while the game runs. No DOM types here, so that tests run it in
// Node.

/** How often the text is written again, in seconds. */
const EVERY = 0.25;

/**
 * Returns a function to call once a frame, with the seconds the frame took and the tick. It writes
 * the tick and the mean time of a frame into the element.
 */
export function createReadout(element: {
  textContent: string | null;
}): (seconds: number, tick: number) => void {
  let seconds = 0;
  let frames = 0;
  return (frame, tick) => {
    seconds += frame;
    frames += 1;
    // A hair less, or a sum of frames could fall just short.
    if (seconds < EVERY - 1e-9) return;
    element.textContent = `tick ${String(tick)} | ${((seconds / frames) * 1000).toFixed(1)} ms a frame`;
    seconds = 0;
    frames = 0;
  };
}
