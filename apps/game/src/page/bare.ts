// The page without its interface, for a picture: a key hides all that lies over the scene, the menu
// of a halt too, and brings it back. The scene's own marks go with it. It is not stored: a page
// begins with its interface.
import { labelOf } from '../input/keys';
import { type Bindings, listenForInterface } from '../input/input';
import type { Listening } from '../input/held';
import type { Game } from './game';

export interface Bare {
  /** Hands it the game, once its run has begun. */
  readonly connect: (game: Pick<Game, 'bare'>) => void;
  /** Call as a halt begins: with the menu hidden nothing else would say so. */
  readonly halted: () => void;
  /** The free camera begins or ends: under it nothing but its own help shows. */
  readonly camera: (shown: boolean) => void;
}

/**
 * `hint` says which key brings the interface back, for a moment. While `elsewhere` says so, a dialog
 * lies over the menu and the key is not heard. `back` is told as the interface comes back.
 */
export function attachBare(
  window: Listening,
  bindings: Bindings,
  {
    body,
    hint,
    elsewhere,
    back,
  }: {
    readonly body: HTMLElement;
    readonly hint: HTMLElement;
    readonly elsewhere: () => boolean;
    readonly back: () => void;
  },
): Bare {
  let game: Pick<Game, 'bare'> | undefined;
  let hidden = false;
  let camera = false;
  const code = Object.entries(bindings).find(([, { act }]) => act === 'interface')?.[0] ?? '';
  hint.textContent = `${labelOf(code)} brings the interface back`;
  const say = (): void => {
    // Its fading begins anew only if it was gone in between.
    hint.hidden = true;
    hint.getBoundingClientRect();
    hint.hidden = !hidden;
  };
  const follow = (): void => {
    // The styles of index.html go by the two.
    body.toggleAttribute('data-bare', hidden);
    body.toggleAttribute('data-camera', camera);
    game?.bare(hidden || camera);
  };
  listenForInterface(
    window,
    bindings,
    () => {
      hidden = !hidden;
      follow();
      say();
      if (!hidden) back();
    },
    elsewhere,
  );
  return {
    connect: (made) => {
      game = made;
      if (hidden || camera) follow();
    },
    halted: () => {
      // Without the focus somebody may be taking the picture with another program.
      if (hidden && document.hasFocus()) say();
    },
    camera: (shown) => {
      camera = shown;
      follow();
    },
  };
}
