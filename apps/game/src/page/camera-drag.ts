// The mouse over a picture that a free camera looks at (render/free-camera.ts): a drag turns it, a
// drag with the right button or with Shift moves it, and the wheel brings it closer and takes it
// further off.
import type { FreeCamera } from '../render/free-camera';
import { turnedBy } from './zoom';

/**
 * Listens on `surface`, where only what begins on it, and on nothing that it holds, is a drag.
 * `moved` is called after each change of the camera.
 */
export function attachCameraDrag(
  surface: HTMLElement,
  camera: Pick<FreeCamera, 'turn' | 'drag' | 'further'>,
  moved: () => void,
): void {
  /** Where the drag was last. */
  const last = { x: 0, y: 0 };
  surface.addEventListener('pointerdown', (event) => {
    if (event.target !== surface) return;
    surface.setPointerCapture(event.pointerId);
    last.x = event.clientX;
    last.y = event.clientY;
  });
  surface.addEventListener('pointermove', (event) => {
    if (!surface.hasPointerCapture(event.pointerId)) return;
    const right = (event.clientX - last.x) / surface.clientHeight;
    const up = (last.y - event.clientY) / surface.clientHeight;
    last.x = event.clientX;
    last.y = event.clientY;
    // The left button turns, unless Shift is held: a trackpad has no good right one.
    if (event.buttons === 1 && !event.shiftKey) camera.turn(right, up);
    else camera.drag(right, up);
    moved();
  });
  surface.addEventListener('contextmenu', (event) => {
    event.preventDefault();
  });
  surface.addEventListener(
    'wheel',
    (event) => {
      camera.further(turnedBy(event));
      moved();
    },
    { passive: true },
  );
}
