/** What the browser tests reach on `window.__mastema`. */
export interface DebugHook {
  /**
   * Resolves when the GPU has finished the first frame, with the milliseconds since the page
   * started to load.
   */
  readonly ready: Promise<number>;
  readonly backend: string;
  /** Renders exactly one frame for tick `tick` and resolves when the GPU has finished it. */
  readonly frame: (tick: number) => Promise<void>;
  /** How many frames have been drawn since the page loaded. */
  readonly framesDrawn: () => number;
}

declare global {
  interface Window {
    __mastema?: DebugHook;
  }
}

export function createDebugHook(
  backend: string,
  renderFrame: () => Promise<void>,
  framesDrawn: () => number,
): DebugHook {
  return {
    ready: renderFrame().then(() => performance.now()),
    backend,
    // Nothing in the room changes with time yet, so every tick draws the same picture.
    frame: () => renderFrame(),
    framesDrawn,
  };
}
