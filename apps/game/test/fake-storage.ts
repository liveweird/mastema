// A stand-in for `localStorage` that holds what is written in memory, so that the store can be
// tested in Node, and whoever keeps things in it.
import type { Backing } from '../src/store/store';

export interface FakeStorage extends Backing {
  /** What is held, by the whole key. */
  readonly items: Map<string, string>;
}

export function fakeStorage(held: Readonly<Record<string, string>> = {}): FakeStorage {
  const items = new Map(Object.entries(held));
  return {
    items,
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => {
      items.set(key, value);
    },
    removeItem: (key) => {
      items.delete(key);
    },
  };
}
