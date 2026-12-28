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
