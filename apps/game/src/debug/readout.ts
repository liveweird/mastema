// What a running game shows of itself, top left: the tick, how long a frame takes, what the page
// does for it and how much is drawn. No DOM here, so that tests run it in Node.
import type * as pc from 'playcanvas';

import type { Duel } from '../duel';

/** How often the text is written again, in seconds. */
const EVERY = 0.25;
/** For how many writes a longest time stays: a second of them. */
const HELD = 4;

/**
 * Returns a function to call once a frame, with the seconds since the frame before it, the tick, the
 * milliseconds that the page worked on it, those of its longest tick and its draw calls. Four times
 * a second it writes into the element the mean frame and work since the last write, and the longest
 * frame, work and tick of the last second.
 */
export function createReadout(element: {
  textContent: string | null;
}): (seconds: number, tick: number, work: number, longestTick: number, draws: number) => void {
  let seconds = 0;
  let frames = 0;
  let worked = 0;
  // The longest of each write of the last second, that of the next one at `at`.
  const slowest = new Float64Array(HELD);
  const hardest = new Float64Array(HELD);
  const ticks = new Float64Array(HELD);
  let at = 0;
  const longest = (of: Float64Array): string => Math.max(...of).toFixed(1);

  return (frame, tick, work, longestTick, draws) => {
    seconds += frame;
    frames += 1;
    worked += work;
    slowest[at] = Math.max(slowest[at] ?? 0, frame * 1000);
    hardest[at] = Math.max(hardest[at] ?? 0, work);
    ticks[at] = Math.max(ticks[at] ?? 0, longestTick);
    // A hair less, or a sum of frames could fall just short.
    if (seconds < EVERY - 1e-9) return;
    element.textContent = [
      `tick ${String(tick)}`,
      `${((seconds / frames) * 1000).toFixed(1)} ms a frame, ${longest(slowest)} the longest`,
      `${(worked / frames).toFixed(1)} ms of work, ${longest(hardest)} the longest, ${longest(ticks)} the longest tick`,
      `${draws.toLocaleString('en-US')} draws`,
    ].join(' | ');
    seconds = 0;
    frames = 0;
    worked = 0;
    at = (at + 1) % HELD;
    slowest[at] = 0;
    hardest[at] = 0;
    ticks[at] = 0;
  };
}

/**
 * Writes the readout of a running game, frame by frame. The page's work for a frame is all from the
 * engine's `frameupdate` to its `frameend`: the ticks, the picture and the sending of it. The draws
 * are those of the frame before, as the engine counts them. Returns what runs a tick in place of
 * `tick`, and times it. `now` is in milliseconds.
 */
export function attachReadout(
  element: { textContent: string | null },
  app: Pick<pc.AppBase, 'on' | 'stats'>,
  duel: Pick<Duel, 'sim'>,
  tick: () => void,
  now: () => number = () => performance.now(),
): () => void {
  const write = createReadout(element);
  // By the clock: the time that the engine gives stops at a tenth of a second.
  let began = now();
  let seconds = 0;
  let longestTick = 0;
  app.on('frameupdate', () => {
    const at = now();
    seconds = (at - began) / 1000;
    began = at;
  });
  app.on('frameend', () => {
    write(seconds, duel.sim.tick, now() - began, longestTick, app.stats.drawCalls.total);
    longestTick = 0;
  });
  return () => {
    const from = now();
    tick();
    longestTick = Math.max(longestTick, now() - from);
  };
}
