/** What a layout does with its generator of chance. */
import type { CountRange } from '@mastema/contracts';

import type { Rng } from './rng';

/**
 * The seed of the stream that one attempt of a seed draws from (decision 40 of
 * docs/milestones/m4.md). For one attempt, no two seeds share a stream.
 */
export function streamSeed(seed: number, attempt: number): number {
  let h = Math.imul((seed >>> 0) ^ 0x9e3779b9, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13) ^ attempt, 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

/** A whole number from the least to the most, both counted. */
export const between = (rng: Rng, { least, most }: CountRange): number =>
  least + Math.floor(rng.next() * (most - least + 1));

/** The same items in a drawn order. */
export function shuffled<T>(rng: Rng, items: readonly T[]): T[] {
  return items
    .map((item) => ({ item, place: rng.next() }))
    .sort((a, b) => a.place - b.place)
    .map(({ item }) => item);
}
