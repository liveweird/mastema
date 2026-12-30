// The camera mode: over the halted game, a dialog as large as the page that shows nothing but a line
// of help and takes the mouse and the keys for the free camera (render/free-camera.ts). Closed, the
// camera is where the run has it.
import { CAMERAS, entry } from '../content';
import type { Bindings } from '../input/input';
import { labelOf } from '../input/keys';
import { createFreeCamera } from '../render/free-camera';
import { find } from './find';
import type { HeldCamera } from './game';
import { turnedBy } from './zoom';

export interface CameraMode {
  /** Hands it the camera, once the run has begun. `opener` can open it from then on. */
  readonly connect: (camera: HeldCamera) => void;
  readonly close: () => void;
  /** Whether it is open, and so Escape is its own. */
  readonly shown: () => boolean;
}

/** The longest that a frame counts for a walk, in seconds, so that a slow one makes no leap. */
const LONGEST_FRAME = 0.1;

const keysOf = (bindings: Bindings, act: string): string =>
  Object.entries(bindings)
    .flatMap(([code, action]) => (action.act === act ? [labelOf(code)] : []))
    .join(' ');

/** `changed` is told as it opens and closes. */
export function attachCameraMode(
  dialog: HTMLDialogElement,
  opener: HTMLButtonElement,
  bindings: Bindings,
  changed: (shown: boolean) => void,
): CameraMode {
  const free = createFreeCamera(entry(CAMERAS, 'standard').free);
  let camera: HeldCamera | undefined;
  /** The keys of a walk that are down, and which way they lead together. */
  const down = new Set<string>();
  const way = { right: 0, up: 0 };
  let walking = 0;
  let before = 0;
  const show = (): void => {
    camera?.hold(free.view);
  };

  for (const [name, act] of [
    ['[data-walk]', 'move'],
    ['[data-hide]', 'interface'],
  ] as const) {
    find(dialog, name, HTMLElement).textContent = keysOf(bindings, act);
  }

  /** Walks frame by frame for as long as a key of it is down. */
  const walk = (now: number): void => {
    // The time of a frame may lie before that of the key which began the walk.
    const seconds = Math.max(0, now - before) / 1000;
    before = now;
    free.walk(way.right, way.up, Math.min(LONGEST_FRAME, seconds));
    show();
    walking = requestAnimationFrame(walk);
  };
  const lead = (): void => {
    way.right = 0;
    way.up = 0;
    for (const code of down) {
      const action = bindings[code];
      if (action?.act !== 'move') continue;
      way.right += action.right;
      way.up += action.up;
    }
  };
  const stand = (): void => {
    down.clear();
    cancelAnimationFrame(walking);
  };
  // On the window: with the help hidden nothing in the dialog has the focus.
  window.addEventListener('keydown', (event) => {
    if (!dialog.open) return;
    // While Cmd is down, macOS tells nobody that a key came up.
    if (event.code.startsWith('Meta')) stand();
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (bindings[event.code]?.act !== 'move') return;
    event.preventDefault();
    if (down.size === 0) {
      before = performance.now();
      walking = requestAnimationFrame(walk);
    }
    down.add(event.code);
    lead();
  });
  window.addEventListener('keyup', ({ code }) => {
    if (!down.delete(code)) return;
    if (down.size === 0) stand();
    else lead();
  });
  window.addEventListener('blur', stand);

  /** Where the drag was last. */
  const last = { x: 0, y: 0 };
  dialog.addEventListener('pointerdown', (event) => {
    if (event.target !== dialog) return;
    dialog.setPointerCapture(event.pointerId);
    last.x = event.clientX;
    last.y = event.clientY;
  });
  dialog.addEventListener('pointermove', (event) => {
    if (!dialog.hasPointerCapture(event.pointerId)) return;
    const right = (event.clientX - last.x) / dialog.clientHeight;
    const up = (last.y - event.clientY) / dialog.clientHeight;
    last.x = event.clientX;
    last.y = event.clientY;
    // The left button turns, unless Shift is held: a trackpad has no good right one.
    if (event.buttons === 1 && !event.shiftKey) free.turn(right, up);
    else free.drag(right, up);
    show();
  });
  dialog.addEventListener('contextmenu', (event) => {
    event.preventDefault();
  });
  dialog.addEventListener(
    'wheel',
    (event) => {
      free.further(turnedBy(event));
      show();
    },
    { passive: true },
  );

  find(dialog, 'button[data-close]', HTMLButtonElement).addEventListener('click', () => {
    dialog.close();
  });
  dialog.addEventListener('close', () => {
    stand();
    camera?.hold(null);
    changed(false);
    opener.focus();
  });
  opener.disabled = true;
  opener.addEventListener('click', () => {
    if (!camera) return;
    free.begin(camera.view);
    changed(true);
    dialog.showModal();
    show();
  });

  return {
    connect: (made) => {
      camera = made;
      opener.disabled = false;
    },
    close: () => {
      dialog.close();
    },
    shown: () => dialog.open,
  };
}
