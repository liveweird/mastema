// What the player is shown of the others: how much of each body, and what is left of one he sees no
// more. It is handed what his character knows of each on every tick, and has no rule of its own for
// sight or hearing (docs/design/senses.md). Every answer follows from the ticks alone. No engine
// here, so that tests run it in Node.
import type { Feel } from '@mastema/contracts';
import { type Awareness, secondsToTicks } from '@mastema/sim';

import type { Pose } from '../../duel';

/** What of a record of the senses the view reads. */
export type Noticed = Pick<Awareness, 'seen' | 'heard' | 'sense' | 'tick' | 'place' | 'facing'>;

/** The numbers of `view` in content/feel, in ticks. */
export interface ViewTimes {
  readonly fadeIn: number;
  readonly fadeOut: number;
  readonly lastSeen: number;
  readonly ringEvery: number;
  readonly ringLasts: number;
}

/** Each time is read from `numbers` when it is asked for: the debug panel changes them. */
export function viewTimes(numbers: Feel['view']): ViewTimes {
  return {
    get fadeIn() {
      return Math.max(1, secondsToTicks(numbers.fadeIn));
    },
    get fadeOut() {
      return Math.max(1, secondsToTicks(numbers.fadeOut));
    },
    get lastSeen() {
      return secondsToTicks(numbers.lastSeen);
    },
    get ringEvery() {
      return secondsToTicks(numbers.ring.every);
    },
    get ringLasts() {
      return secondsToTicks(numbers.ring.lasts);
    },
  };
}

/** Something on the floor that stands for one who is not seen. */
export interface FloorMark {
  x: number;
  y: number;
  z: number;
  /** How far it is through its time, from 0 to below 1. */
  age: number;
  /** How much the body leaves to it, from 0 to 1: it comes as the body goes. */
  strength: number;
}

export interface LimitedView {
  /**
   * Takes what is known of a character after a tick. Call it once a tick for each. One who is
   * `shown` is drawn as he is, seen or not: the dead, and everyone once the player's own is dead.
   */
  notice(id: number, tick: number, known: Noticed, shown: boolean): void;
  /**
   * No ring opens any more, and those that are open run out: nothing sounds in a run that is left,
   * though the senses, which stand still with it, hold what was heard on its last tick. Until
   * `clear`.
   */
  hush(): void;
  /** Forgets everything: a new fight has begun. */
  clear(): void;
  /** How much of a body is drawn, from 0 to 1, `part` of the way through the last tick. */
  share(id: number, part: number): number;
  /** Whether it is drawn as it is now. Otherwise it is drawn as it was when it was last seen. */
  live(id: number): boolean;
  /** Where it was last seen, and how it faced. Writes into `out` and returns it. */
  lastSight(id: number, out: Pose): Pose;
  /** How many rings one character can have at once. */
  readonly ringSlots: number;
  /** Writes into `out` a ring where it was heard. False when the slot shows none. */
  ring(id: number, slot: number, part: number, out: FloorMark): boolean;
  /** Writes into `out` the mark where it was last noticed. False when there is none. */
  remembered(id: number, part: number, out: FloorMark): boolean;
}

/** A ring that opened. `born` is -1 for one that never did. */
interface Ring {
  born: number;
  x: number;
  y: number;
  z: number;
}

/** What is kept of one character. */
interface Kept {
  tick: number;
  /** How much is drawn after the last tick and after the one before it, in steps (`whole`). */
  now: number;
  before: number;
  live: boolean;
  readonly sight: Pose;
  /** Whether it has been seen since the last mark of it was gone. */
  known: boolean;
  /** Whether it was seen or heard on the last tick. */
  noticed: boolean;
  /** The place and the tick of the last contact. */
  readonly place: { x: number; y: number; z: number };
  contact: number;
  readonly rings: readonly Ring[];
  nextRing: number;
  /** The first tick on which another ring may open. */
  ringDue: number;
}

export function createLimitedView(times: ViewTimes, characters: number): LimitedView {
  // Whole steps, so that a fade ends on its tick and not a rounding error later.
  let whole = times.fadeIn * times.fadeOut;
  // Once: rings are drawn with so many marks. A longer ring set later is cut short by the next.
  const ringSlots = Math.floor(times.ringLasts / times.ringEvery) + 1;
  const start = (): Kept[] =>
    Array.from({ length: characters }, () => ({
      tick: 0,
      now: 0,
      before: 0,
      live: false,
      sight: { x: 0, y: 0, z: 0, facingX: 0, facingZ: 1 },
      known: false,
      noticed: false,
      place: { x: 0, y: 0, z: 0 },
      contact: 0,
      rings: Array.from({ length: ringSlots }, () => ({ born: -1, x: 0, y: 0, z: 0 })),
      nextRing: 0,
      ringDue: 0,
    }));
  let all = start();
  let hushed = false;

  const of = (id: number): Kept => {
    const kept = all[id];
    if (!kept) throw new Error(`There is no character ${String(id)}`);
    return kept;
  };

  /** Counts in the steps of changed times, so that each body keeps as much of itself as it has. */
  const recount = (): void => {
    const next = times.fadeIn * times.fadeOut;
    if (next === whole) return;
    for (const kept of all) {
      kept.now = Math.round((kept.now * next) / whole);
      kept.before = Math.round((kept.before * next) / whole);
    }
    whole = next;
  };

  const openRing = (kept: Kept, tick: number): void => {
    const ring = kept.rings[kept.nextRing];
    if (!ring) return;
    kept.nextRing = (kept.nextRing + 1) % ringSlots;
    kept.ringDue = tick + times.ringEvery;
    ring.born = tick;
    ring.x = kept.place.x;
    ring.y = kept.place.y;
    ring.z = kept.place.z;
  };

  const shareOf = ({ before, now }: Kept, part: number): number =>
    (before + (now - before) * part) / whole;

  /** Writes a mark `since` a tick that lasts so many. False when nothing of it shows. */
  const mark = (
    kept: Kept,
    place: { readonly x: number; readonly y: number; readonly z: number },
    since: number,
    lasts: number,
    part: number,
    out: FloorMark,
  ): boolean => {
    out.age = Math.max(0, kept.tick - 1 + part - since) / lasts;
    out.strength = 1 - shareOf(kept, part);
    out.x = place.x;
    out.y = place.y;
    out.z = place.z;
    return out.age < 1 && out.strength > 0;
  };

  return {
    ringSlots,
    notice: (id, tick, known, shown) => {
      recount();
      const kept = of(id);
      kept.tick = tick;
      kept.live = shown || known.seen;
      kept.before = kept.now;
      kept.now = kept.live
        ? Math.min(whole, kept.now + times.fadeOut)
        : Math.max(0, kept.now - times.fadeIn);
      if (known.seen) {
        kept.known = true;
        kept.sight.x = known.place.x;
        kept.sight.y = known.place.y;
        kept.sight.z = known.place.z;
        kept.sight.facingX = known.facing.x;
        kept.sight.facingZ = known.facing.z;
      }
      kept.noticed = known.seen || known.heard;
      kept.contact = known.tick;
      kept.place.x = known.place.x;
      kept.place.y = known.place.y;
      kept.place.z = known.place.z;
      // One who is shown needs no mark. Of one long silent, or forgotten, nothing is left.
      // Nor of one that a sign alone speaks of: he has never noticed him there.
      const noticed = known.sense !== 'none' && known.sense !== 'sign';
      if (shown || !noticed || tick - known.tick >= times.lastSeen) kept.known = false;
      if (!hushed && known.heard && !known.seen && tick >= kept.ringDue) openRing(kept, tick);
    },
    hush: () => {
      hushed = true;
    },
    clear: () => {
      all = start();
      hushed = false;
    },
    share: (id, part) => shareOf(of(id), part),
    live: (id) => of(id).live,
    lastSight: (id, out) => {
      const { sight } = of(id);
      out.x = sight.x;
      out.y = sight.y;
      out.z = sight.z;
      out.facingX = sight.facingX;
      out.facingZ = sight.facingZ;
      return out;
    },
    ring: (id, slot, part, out) => {
      const kept = of(id);
      const ring = kept.rings[slot];
      if (!ring || ring.born < 0) return false;
      return mark(kept, ring, ring.born, times.ringLasts, part, out);
    },
    remembered: (id, part, out) => {
      const kept = of(id);
      if (!kept.known || kept.noticed) return false;
      return mark(kept, kept.place, kept.contact, times.lastSeen, part, out);
    },
  };
}
