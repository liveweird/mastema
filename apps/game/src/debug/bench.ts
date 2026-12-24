// The benchmark in the running game: it walks the player, times the frames and shows the result on
// the page. What it measures and how is in `measure.ts`. No DOM here, so that tests run it in Node.
import type * as pc from 'playcanvas';

import type { Duel } from '../duel';
import { createRecorder, lineOf, MEASURED_SECONDS, walkAt, WARM_UP_SECONDS } from './measure';
import type { Bench } from './reports';

/** What of the page the benchmark uses (`bench-page.ts`). */
export interface BenchPage {
  /** Puts this in the benchmark's line. */
  readonly show: (text: string) => void;
  /** Calls `hidden` each time the tab is hidden, and at once if it is. */
  readonly watch: (hidden: () => void) => void;
}

export interface BenchOptions {
  readonly app: pc.AppBase;
  readonly duel: Duel;
  /** The id of the character that the walk moves; left out, the picture stands still. */
  readonly player: number | undefined;
  /** Resolves when the GPU has finished all the work sent so far. */
  readonly finished: () => Promise<void>;
  readonly page: BenchPage;
}

/** Starts measuring. Returns what the hook's `bench()` answers. */
export function attachBench(options: BenchOptions): () => Bench | null {
  const { app, duel, player, finished, page } = options;
  page.show(
    `Measuring: ${String(WARM_UP_SECONDS)} s of warm-up, then ${String(MEASURED_SECONDS)} s`,
  );
  let result: Bench | null = null;
  const recorder = createRecorder({
    now: () => performance.now(),
    finished,
    done: (measured) => {
      result = measured;
      page.show(lineOf(measured));
    },
  });
  page.watch(recorder.hidden);
  // Not 'postrender', which the engine fires before it sends the frame to the GPU: the wait for the
  // GPU would then be that for the frame before. The game runs, so every tick of the engine draws.
  app.on('frameend', recorder.frame);
  if (player !== undefined) {
    const walk = ({ tick }: { readonly tick: number }): void => {
      const command = walkAt(player, tick);
      if (command) duel.play([command]);
    };
    walk(duel.sim);
    // A new fight starts at tick 0, where the walk starts.
    duel.listen({ ticked: walk, restarted: walk });
  }
  return () => result;
}
