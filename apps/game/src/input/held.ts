// What a key does to the page by the browser's own doing, and how one that is held does it only once.
// The title loads this file at once, so it brings nothing of the simulation along.

/** What of the window, and of the canvas, is listened to. */
export interface Listening {
  addEventListener(type: string, listener: (event: Event) => void): void;
}

/** What of a key's event is read here. */
interface Key {
  readonly code: string;
  readonly repeat?: boolean;
  readonly target: EventTarget | null;
}

export const tagOf = ({ target }: Pick<Key, 'target'>): string | undefined =>
  (target as { tagName?: string } | null)?.tagName;

/** Space and Enter press a button of the page that has the focus, as on the end screen. */
export function pressesButton(event: Key): boolean {
  return ['Space', 'Enter', 'NumpadEnter'].includes(event.code) && tagOf(event) === 'BUTTON';
}

/**
 * Keeps a key that is held from acting twice on the page: from pressing a button that has the focus
 * only since the key went down, as the menu of the halt has, and from closing one dialog after
 * another. For the whole page, and once.
 */
export function ignoreHeldKeys(keys: Listening): void {
  keys.addEventListener('keydown', (event) => {
    const key = event as Event & Key;
    if (key.repeat !== true) return;
    if (key.code === 'Escape' || pressesButton(key)) key.preventDefault();
  });
}
