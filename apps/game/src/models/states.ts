// The states of a thing that the run cannot be begun in: a web that is cut or burnt, what burns or
// is charred, and a door that burns, was put out or has burnt through. The picture is told of them
// in place of the run (`reads` of scene/room.ts), which has the thing whole for good. No engine, so
// that tests run it in Node.
import {
  type BurnableState,
  burnableOf,
  doorOf,
  flaskOf,
  secondsToTicks,
  webOf,
} from '@mastema/sim';

import { BURNABLES, entry } from '../content';
import { WOODEN_DOOR } from '../duel';
import { poolAt, SPILT } from '../oil';
import type { Reads } from '../scene/reads';

/** The states that only a pool has, or shares with what burns, which has no flask. */
const POOL_STATES: ReadonlySet<string> = new Set(['dark', 'burning', 'burnt']);
/** A tick long before the run, as of what has not changed since its start. */
const LONG_AGO = -1000;
/** For how long what burns has burnt as it is shown, and how long it still would, in seconds. */
const BURNT_FOR = 2;
const LEFT_TO_BURN = 10;
/** For how long a door had burnt that was put out: long enough to be black all over. */
const PUT_OUT_AFTER = 10;
/** Where the flask of a pool that is shown has broken. */
const MIDDLE = { x: 0, y: 0, z: 0 };

/**
 * What the picture reads, by the state that `clip` names at each reading. `fire` is the place among
 * the lights of the one that what burns burns by (models/stage.ts).
 */
export function readsOf(clip: () => string, fire: number): Required<Reads> {
  /** What things are read into as a pool is looked for: nothing is made on a frame. */
  const looked: BurnableState = {
    kind: '',
    flame: MIDDLE,
    stage: 'whole',
    since: 0,
    fuel: 0,
    burned: 0,
    light: -1,
    scattered: false,
    warmth: 0,
    from: null,
  };
  /** The flame of a pool that is shown. The run's own stays as it is. */
  const flame = { x: 0, y: 0, z: 0 };
  return {
    // A pool is shown by a state of its own: it lies in the middle, as though its flask had broken
    // there. The flask alone has no such state, and is where the run has it.
    flaskOf: (sim, place, out) => {
      const shown = clip();
      const thing = poolAt(sim, place, looked);
      if (thing < 0 || !POOL_STATES.has(shown)) return flaskOf(sim, place, out);
      const flask = out ?? { item: '', position: { x: 0, y: 0, z: 0 }, flying: false, thing: -1 };
      Object.assign(flask.position, MIDDLE);
      flask.flying = false;
      flask.thing = thing;
      return flask;
    },
    burnableOf: (sim, thing, out) => {
      const state = burnableOf(sim, thing, out);
      if (!state) return state;
      const shown = clip();
      const spilt = SPILT.has(state.kind);
      if (spilt) {
        // The run has it nowhere, so neither its place nor its flame.
        flame.y = entry(BURNABLES, state.kind).light.above;
        state.flame = flame;
        state.stage = 'whole';
      }
      if (shown === 'burning') {
        state.stage = 'burning';
        state.since = sim.tick - secondsToTicks(BURNT_FOR);
        state.fuel = secondsToTicks(LEFT_TO_BURN);
        state.burned = secondsToTicks(BURNT_FOR);
        state.light = fire;
      } else if (shown === 'charred' && state.kind === WOODEN_DOOR) {
        // A door that was put out: it stands, shut and black.
        state.burned = secondsToTicks(PUT_OUT_AFTER);
      } else if (
        shown === 'charred' ||
        (shown === 'burnt' && (spilt || state.kind === WOODEN_DOOR))
      ) {
        state.stage = 'burnt';
        state.since = LONG_AGO;
      }
      return state;
    },
    // Of a web across a way, and of a door that has burnt through: a door is begun open or shut by
    // the run itself.
    doorOf: (sim, door, out) => {
      const state = doorOf(sim, door, out);
      const shown = clip();
      if (state && (shown === 'burnt' || (state.web && shown === 'cut'))) {
        state.shut = false;
        state.burned = shown === 'burnt';
        state.since = LONG_AGO;
      }
      return state;
    },
    webOf: (sim, web, out) => {
      const state = webOf(sim, web, out);
      const shown = clip();
      if (state && (shown === 'cut' || shown === 'burnt')) {
        state.whole = false;
        state.burned = shown === 'burnt';
        state.since = LONG_AGO;
      }
      return state;
    },
  };
}
