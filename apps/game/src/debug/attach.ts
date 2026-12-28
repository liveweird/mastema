// Attaches to the page what tells of the running game: the line top left, and the debug tools when
// their key is first pressed. The game carries this, not those tools.
import type * as pc from 'playcanvas';

import type { Duel } from '../duel';
import { listenForPanel } from '../input/input';
import { KEYS } from '../input/keys';
import type { DebugTools, DebugToolsOptions } from './index';
import { attachReadout } from './readout';

function readoutLine(): HTMLElement {
  const element = document.querySelector<HTMLElement>('#readout');
  if (!element) throw new Error('The page is missing its readout');
  return element;
}

/** Shows or hides the line top left, which is written only while the game runs by itself. */
export function showReadout(shown: boolean): void {
  readoutLine().hidden = !shown;
}

/**
 * Writes what a frame costs into that line, shown or not. Returns what runs a tick in place of
 * `tick`, which the line times.
 */
export function attachReadoutLine(app: pc.AppBase, duel: Duel, tick: () => void): () => void {
  return attachReadout(readoutLine(), app, duel, tick);
}

/**
 * The debug panel and its overlay, loaded on the first press of their key, so that the game does not
 * carry them. Returns a function that draws the overlay, to call once a frame.
 */
export function attachDebugTools(options: DebugToolsOptions): (part: number) => void {
  let tools: DebugTools | undefined;
  let loading = false;
  listenForPanel(window, KEYS, () => {
    if (tools) {
      tools.toggle();
      return;
    }
    if (loading) return;
    loading = true;
    void import('./index')
      .then(({ openDebugTools }) => {
        tools = openDebugTools(options);
      })
      .catch((error: unknown) => {
        // The next press tries again.
        loading = false;
        console.error(error);
      });
  });
  return (part) => {
    tools?.draw(part);
  };
}
