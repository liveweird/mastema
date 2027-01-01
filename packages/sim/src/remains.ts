// What a barrel or a crate leaves (docs/design/light.md#things-that-burn, ADR 0014): it is solid by
// the boxes of its piece while it stands, and on the tick on which it is burnt they leave the world
// for good. What is left is nothing to the rules. Only `fallApart` takes them. The paths are built
// with all of them standing and never change.
import type { BurnablePlacement } from './burnables';
import { letDownTorches } from './carried';
import { copyOf } from './characters';
import { fallThrough } from './combat/fall';
import { letDownPools } from './flasks';
import { shakeLoose } from './projectiles';
import type { RunningSim } from './sim';
import type { Box } from './world-query';

export interface Remains {
  /** The boxes of all the things that leave remains, in the order of the things. None moves. */
  readonly standing: readonly Box[];
  /**
   * By box of `standing`: that box while its thing stands, a gap once it has fallen apart. The world
   * of a run reads it. It follows the stages of the things, so the hash leaves it out.
   */
  readonly live: (Box | undefined)[];
  /** By thing: the places of its boxes in `standing`, none for one that leaves nothing. */
  readonly of: readonly (readonly number[])[];
}

/** The remains of the things of a new run, or `null` where none leaves any. */
export function createRemains(things: readonly BurnablePlacement[] = []): Remains | null {
  const standing: Box[] = [];
  const of = things.map(({ solid = [] }) => solid.map((box) => standing.push(copyOf(box)) - 1));
  return standing.length === 0 ? null : { standing, live: [...standing], of };
}

/** Scratch: the boxes that went on this tick. */
const gone: Box[] = [];

/**
 * Takes the boxes of each thing that is burnt out of the world, tells of it and then lets down what
 * they held up, all of them together. After all have moved and every hit and arrow of the tick is
 * dealt, as for a door that burns through: nothing gets through it on the tick on which it goes.
 */
export function fallApart(sim: RunningSim): void {
  const { remains, burnables, rules } = sim;
  if (!remains || !burnables || !rules) return;
  const { standing, live, of } = remains;
  const { order, stage, places } = burnables;
  gone.length = 0;
  // By where they stand, so that the order of the room's list decides nothing.
  for (let at = 0; at < order.length; at += 1) {
    const thing = order[at] ?? 0;
    const own = of[thing];
    const first = own?.[0];
    if (!own || first === undefined || !live[first] || stage[thing] !== 'burnt') continue;
    for (const place of own) {
      live[place] = undefined;
      gone.push(standing[place] as Box);
    }
    const position = places[thing]?.position;
    if (position) sim.events.push({ kind: 'fellApart', thing, at: { ...position } });
  }
  if (gone.length === 0) return;
  for (const box of gone) shakeLoose(sim, box);
  fallThrough(sim, rules);
  letDownTorches(sim, rules);
  letDownPools(sim);
}
