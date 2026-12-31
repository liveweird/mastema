// The time of the act that is shown: it counts the ticks of the stage's run while it plays, and
// stands or steps where the player wants it. Its `posed` and `gaitOf` are what the figures are built
// with in place of the fight's (render/characters). No engine, so that tests run it in Node.
import type { Gait } from '../render/characters/gait';
import { createPosed } from '../render/characters/posed';
import type { Posed } from '../render/characters/stance';
import type { Act } from './acts';

export interface ActClock {
  readonly act: Act;
  /** How far into the act it is, in ticks: from 0 to one under its length. */
  readonly at: number;
  readonly playing: boolean;
  readonly play: () => void;
  readonly pause: () => void;
  /** Stops and goes on by so many ticks, or back where that is below 0, round both ends. */
  readonly step: (by: number) => void;
  /** Begins another act from its start. It plays or stands as before. */
  readonly pick: (act: Act) => void;
  /** A tick of the stage's run: `duel.listen(clock)`. A restart, as for a light, leaves it be. */
  readonly ticked: () => void;
  /** What the figure does, `part` of the way through the last tick. Stopped, it is on the tick. */
  readonly posed: (id: number, part: number) => Posed;
  /** And how its legs go. Both give the same object, filled again, on every call. */
  readonly gaitOf: (id: number, part: number) => Gait;
}

/** It plays `first` from its start. */
export function createActClock(first: Act): ActClock {
  let act = first;
  let at = 0;
  let playing = true;
  /** What is asked for, and what an act writes beside it, which nobody reads. */
  const doing = createPosed();
  const gait: Gait = { stride: null, time: 0, twist: 0 };
  const unread = { doing: createPosed(), gait: { ...gait } };

  const go = (by: number): void => {
    at = (((at + by) % act.ticks) + act.ticks) % act.ticks;
  };

  return {
    get act() {
      return act;
    },
    get at() {
      return at;
    },
    get playing() {
      return playing;
    },
    play: () => {
      playing = true;
    },
    pause: () => {
      playing = false;
    },
    step: (by) => {
      playing = false;
      go(by);
    },
    pick: (next) => {
      act = next;
      at = 0;
    },
    ticked: () => {
      if (playing) go(1);
    },
    posed: (_id, part) => {
      act.pose(at, playing ? part : 1, doing, unread.gait);
      return doing;
    },
    gaitOf: (_id, part) => {
      act.pose(at, playing ? part : 1, unread.doing, gait);
      return gait;
    },
  };
}
