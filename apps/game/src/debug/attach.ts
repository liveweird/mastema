// Brings the debug tools in when their key is first pressed. The game carries this, not them.
import { listenForPanel } from '../input/input';
import { KEYS } from '../input/keys';
import type { DebugTools, DebugToolsOptions } from './index';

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
