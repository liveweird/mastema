// The flames of a web that fire takes: tongues all over it that flare up and are gone. They are cards
// as any flame is and give no light, so that the picture keeps to the light level
// (docs/design/look.md, "Webs").
import { type Point, secondsToTicks } from '@mastema/sim';
import type * as pc from 'playcanvas';

import type { FlameView } from '../render/flame-view';
import type { Tongue } from './light-looks';

/** The tick of what fire has not taken. */
export const NEVER = Number.NEGATIVE_INFINITY;

/** What fire can take. */
export interface Fire {
  /** The tick on which fire took it, or `NEVER`. Its view writes it. */
  since: number;
  /** The share of it that is drawn, as of what burns. Its view writes it. */
  drawn: number;
  readonly at: Point;
  readonly tongues: readonly Tongue[];
}

export interface Blaze {
  /** The most tongues that it ever adds. */
  readonly most: number;
  /** Adds the tongues of all that burns, `part` of the way through this tick. It allocates nothing. */
  readonly add: (flames: FlameView, tick: number, part: number) => void;
}

/** The share of its time in which a blaze flares to its full. */
const FLARES = 0.15;

/**
 * How bright a blaze is, from 0 to 1, when `t` of its time is past: up at once, and then down.
 */
export const blazeAt = (t: number): number =>
  t <= 0 || t >= 1 ? 0 : t < FLARES ? t / FLARES : ((1 - t) / (1 - FLARES)) ** 0.8;

/** Draws the blaze of these, which lasts `seconds()`: read on each frame, for the debug panel. */
export function createBlaze(
  fires: readonly Fire[],
  seconds: () => number,
  colour: pc.Color,
): Blaze {
  return {
    most: fires.reduce((all, { tongues }) => all + tongues.length, 0),
    add: (flames, tick, part) => {
      const ticks = Math.max(1, secondsToTicks(seconds()));
      let seed = 0;
      for (let i = 0; i < fires.length; i++) {
        const fire = fires[i];
        if (!fire) continue;
        const t = (tick - 1 + part - fire.since) / ticks;
        const bright = blazeAt(t) * fire.drawn;
        for (let j = 0; j < fire.tongues.length; j++) {
          seed += 1;
          const tongue = fire.tongues[j];
          if (!tongue || bright <= 0) continue;
          // It shoots up as it flares, and each tongue at a height of its own.
          const stretch = 0.5 + 0.5 * Math.min(1, t / FLARES) + 0.12 * Math.sin(seed * 2.7);
          flames.add(tongue, fire.at, colour, stretch, 1, seed, 0, bright);
        }
      }
    },
  };
}
