// The sparks of a flint that strikes at a light (docs/design/look.md, "The flint"): a small burst of
// specks at the light for each strike. They go by the ticks, so that the same run gives the same
// picture.
import type { Feel } from '@mastema/contracts';
import { secondsToTicks, type Sim } from '@mastema/sim';
import * as pc from 'playcanvas';

import type { Duel, Place } from '../duel';
import { addBurst, type SpeckView } from '../render/speck-view';

export interface FlintSparks {
  /** How many specks it needs room for: only one who is no brain strikes, and he one light. */
  readonly specks: number;
  /**
   * Adds the sparks of the last strike at the light in this place, while they fly, at `at`, `part` of
   * the way through the last tick. It allocates nothing.
   */
  readonly add: (view: SpeckView, index: number, at: Place, tick: number, part: number) => void;
}

export function createFlintSparks(duel: Pick<Duel, 'listen'>, numbers: Feel['flint']): FlintSparks {
  /** For each light, by its place, the tick of the last strike at it. */
  const struck: number[] = [];
  const clear = (): void => {
    struck.length = 0;
  };
  duel.listen({
    ticked: (sim: Sim) => {
      for (let i = 0; i < sim.events.length; i++) {
        const event = sim.events[i];
        if (event?.kind === 'sparked') struck[event.light] = sim.tick;
      }
    },
    restarted: clear,
    takenUp: clear,
  });
  // Read at each use: the debug panel changes these while the game runs.
  const burst = {
    count: 0,
    reach: 0,
    top: 0,
    seed: 0,
    at: { x: 0, y: 0, z: 0 },
    colour: new pc.Color(),
    share: 1,
  };
  return {
    specks: numbers.sparks,
    add: (view, index, at, tick, part) => {
      const born = struck[index];
      if (born === undefined) return;
      const past = Math.max(0, tick - 1 + part - born) / secondsToTicks(numbers.life);
      if (past >= 1) return;
      burst.count = numbers.sparks;
      burst.reach = numbers.reach;
      burst.top = numbers.reach;
      // No two strikes throw theirs the same way.
      burst.seed = born;
      burst.at.x = at.x;
      burst.at.y = at.y;
      burst.at.z = at.z;
      burst.colour.set(...numbers.colour);
      addBurst(view, burst, past);
    },
  };
}
