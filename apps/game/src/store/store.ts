// What the game keeps in the browser from one page to the next: texts by key, in `localStorage`.
// Every key goes through here.

/**
 * Before every key: an origin can serve other projects too, as GitHub Pages and a port of
 * `localhost` do.
 */
const PREFIX = 'mastema.';

export interface Store {
  /** The text at the key, or `null` where there is none or it cannot be read. */
  read(key: string): string | null;
  /** Whether the text is stored: a browser may have no room left, or keep a page from storing. */
  write(key: string, value: string): boolean;
  remove(key: string): void;
}

/** What of `localStorage` the store uses. */
export type Backing = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/**
 * The store over `backing`, which never throws. The storage is asked for at each use, for to ask
 * for the window's `localStorage` can itself throw.
 */
export function createStore(backing: () => Backing = () => localStorage): Store {
  return {
    read(key) {
      try {
        return backing().getItem(PREFIX + key);
      } catch {
        return null;
      }
    },
    write(key, value) {
      try {
        backing().setItem(PREFIX + key, value);
        return true;
      } catch {
        return false;
      }
    },
    remove(key) {
      try {
        backing().removeItem(PREFIX + key);
      } catch {
        // What cannot be reached cannot be read back either.
      }
    },
  };
}

/**
 * The store, until it is sealed: from then on it writes and removes nothing, whoever asks. For a page
 * that has failed, whose game can no longer be trusted with what is saved.
 */
export function sealable(store: Store): Store & { readonly seal: () => void } {
  let sealed = false;
  return {
    read: (key) => store.read(key),
    write: (key, value) => !sealed && store.write(key, value),
    remove: (key) => {
      if (!sealed) store.remove(key);
    },
    seal: () => {
      sealed = true;
    },
  };
}

/**
 * Makes a change that is whole or not at all. Where `change` returns `false`, as at a write that a
 * full store does not take, every key that it wrote or removed through the store it is given holds
 * again what it held before.
 */
export function allOrNothing(store: Store, change: (through: Store) => boolean): boolean {
  const before = new Map<string, string | null>();
  const note = (key: string): void => {
    if (!before.has(key)) before.set(key, store.read(key));
  };
  const through: Store = {
    read: (key) => store.read(key),
    write: (key, value) => {
      note(key);
      return store.write(key, value);
    },
    remove: (key) => {
      note(key);
      store.remove(key);
    },
  };
  if (change(through)) return true;
  // All of them go first, so that there is room again for what was there.
  for (const key of before.keys()) store.remove(key);
  // The last touched comes back first: a save's head, which is removed first, comes back last.
  for (const [key, value] of [...before].reverse()) if (value !== null) store.write(key, value);
  return false;
}
