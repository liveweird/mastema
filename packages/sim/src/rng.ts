/** A seeded generator, the only source of chance in a run. */
export interface Rng {
  /** The next number, from 0 up to but not including 1. */
  next(): number;
  /** Where the sequence has got to, for `restore`. */
  state(): number;
  restore(state: number): void;
}

/** How many seeds there are, and how many numbers `next` can give. */
export const SEED_RANGE = 4294967296;

/** The mulberry32 generator. `seed` is a whole number; only its low 32 bits count. */
export function createRng(seed: number): Rng {
  let s = seed >>> 0;
  return {
    next() {
      s |= 0;
      s = (s + 0x6d2b79f5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / SEED_RANGE;
    },
    state: () => s >>> 0,
    restore(state) {
      s = state >>> 0;
    },
  };
}
