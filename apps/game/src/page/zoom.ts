// The mouse wheel brings the camera closer and takes it further off, and what it was left at is kept
// for the next page. No DOM, so that tests run it in Node.
import type { Listening } from '../input/held';
import { zoomWithin } from '../render/camera';
import type { PageSettings } from '../store/settings';
import type { Live } from './game';

/** How much further off a pixel of the wheel takes the camera: one notch of 100 is about a tenth. */
const PER_PIXEL = 0.001;
/** The most pixels that one event counts for, for some wheels tell a whole spin at once. */
const MOST_PIXELS = 200;
/** What a line and a page of the wheel are in pixels, by `deltaMode`. */
const PIXELS: readonly number[] = [1, 33, MOST_PIXELS];

/** What of the wheel's event is read. */
export interface Turned {
  readonly deltaY: number;
  readonly deltaMode: number;
  readonly deltaX?: number;
  readonly shiftKey?: boolean;
  readonly ctrlKey?: boolean;
  readonly metaKey?: boolean;
}

/** How many times as far off the camera goes for a turn of the wheel: below 1 for one up. */
export function turnedBy({
  deltaX = 0,
  deltaY,
  deltaMode,
  shiftKey,
  ctrlKey,
  metaKey,
}: Turned): number {
  // The browser's own zoom. A pinch on a trackpad comes as such too.
  if (ctrlKey === true || metaKey === true) return 1;
  // With Shift, which runs, a Mac tells of the same turn as one to the side.
  const turn = shiftKey === true && deltaY === 0 ? deltaX : deltaY;
  const pixels = turn * (PIXELS[deltaMode] ?? 1);
  return Math.exp(PER_PIXEL * Math.max(-MOST_PIXELS, Math.min(MOST_PIXELS, pixels)));
}

/**
 * Listens to the wheel over the running game. Halted, the wheel is the menu's. The debug panel keeps
 * its own to itself. `percent` is the zoom that the game begins with.
 */
export function attachZoom(
  window: Listening,
  percent: number,
  {
    settings,
    halted,
    apply,
  }: {
    readonly settings: PageSettings;
    readonly halted: () => boolean;
    readonly apply: (live: Live) => void;
  },
): void {
  let share = zoomWithin(percent / 100);
  let told = Math.round(share * 100);
  window.addEventListener('wheel', (event) => {
    if (halted()) return;
    share = zoomWithin(share * turnedBy(event as Event & Turned));
    // In whole percent, as it is stored. The rest is kept, or a slow turn would never add up.
    const next = Math.round(share * 100);
    if (next === told) return;
    told = next;
    settings.change({ zoom: next });
    apply({ zoom: next });
  });
}
