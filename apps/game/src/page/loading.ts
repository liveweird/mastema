// What a loading page says and how far its bar is. The bar never runs backwards. No DOM, so that
// tests run it in Node.

/**
 * The steps of a loading in their order, each with its line and what it costs, in ms: measured once
 * in the container on the production build, a dungeon at 1280x720 drawn by the processor
 * (SwiftShader). A graphics card draws the first frames far sooner: there the bar jumps over much of
 * its last step.
 */
export const STEPS = {
  game: { line: 'Fetching the game', cost: 250 },
  device: { line: 'Starting the graphics and the physics', cost: 450 },
  room: { line: 'Building the room', cost: 200 },
  figures: { line: 'Bringing in the figures', cost: 300 },
  shaders: { line: 'Building the shaders', cost: 2800 },
  frames: { line: 'Drawing the first frames', cost: 11_000 },
} as const;

export type Step = keyof typeof STEPS;

/** What one tick of a saved run costs to run again, in ms, measured with the steps. */
const PER_TICK = 0.2;

export interface Loading {
  /** `step` has begun, or is `share` of the way through, from 0 to 1. */
  readonly at: (step: Step, share?: number) => void;
  /** The saved run is `share` of the way run again, and `line` says so. */
  readonly catchUp: (share: number, line: string) => void;
  readonly done: () => void;
}

const within = (share: number): number => Math.min(1, Math.max(0, share));

/** The panes of the bar (assets/ui/loading/). */
const PANES = 30;

/** How much of the bar is lit at this share: whole panes, so that none shows in part. */
export const litOf = (share: number): number =>
  // A share that just reaches a pane may fall a hair short of it in binary.
  Math.floor(within(share) * PANES + 1e-9) / PANES;

/** `ticks` is the length of the saved run that is run again after the steps: 0 where none is. */
export function createLoading(show: (line: string, share: number) => void, ticks = 0): Loading {
  const order = Object.keys(STEPS) as Step[];
  const costOf = (steps: readonly Step[]): number =>
    steps.reduce((sum, step) => sum + STEPS[step].cost, 0);
  const steps = costOf(order);
  const all = steps + ticks * PER_TICK;
  let far = 0;
  const reach = (line: string, share: number): void => {
    far = Math.max(far, share);
    show(line, far);
  };
  let line = '';
  return {
    at: (step, share = 0) => {
      const before = costOf(order.slice(0, order.indexOf(step)));
      ({ line } = STEPS[step]);
      reach(line, (before + within(share) * STEPS[step].cost) / all);
    },
    catchUp: (share, said) => {
      line = said;
      reach(line, (steps + within(share) * (all - steps)) / all);
    },
    done: () => {
      reach(line, 1);
    },
  };
}
