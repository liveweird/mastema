/** What the browser tests reach on `window.__mastema`. */
export interface DebugHook {
  /**
   * Resolves when the GPU has finished the first frame, with the milliseconds since the page
   * started to load.
   */
  readonly ready: Promise<number>;
  readonly backend: string;
  /**
   * Brings the simulation to exactly tick `tick`, draws one frame of it and resolves when the GPU
   * has finished. A run only goes forward: for an earlier tick it rejects and changes nothing.
   * Reload the page to start again. The same tick can be drawn twice.
   */
  readonly frame: (tick: number) => Promise<void>;
  /** How many frames have been drawn since the page loaded. */
  readonly framesDrawn: () => number;
  /** The tick the simulation is at. */
  readonly tick: number;
  /** The light level at a point, in metres, as the simulation computes it now. */
  readonly lightLevelAt: (x: number, y: number, z: number) => number;
}

declare global {
  interface Window {
    __mastema?: DebugHook;
  }
}

/** What the game gives the hook. */
export interface DebugParts {
  readonly backend: string;
  readonly renderFrame: () => Promise<void>;
  readonly framesDrawn: () => number;
  readonly tick: () => number;
  /** Steps the simulation to `tick` and brings the drawn lights up to it. */
  readonly advanceTo: (tick: number) => void;
  readonly lightLevelAt: DebugHook['lightLevelAt'];
}

export function createDebugHook(parts: DebugParts): DebugHook {
  return {
    ready: parts.renderFrame().then(() => performance.now()),
    backend: parts.backend,
    // Async, so that a refused tick rejects the promise rather than throwing.
    frame: async (tick) => {
      parts.advanceTo(tick);
      await parts.renderFrame();
    },
    framesDrawn: parts.framesDrawn,
    get tick() {
      return parts.tick();
    },
    lightLevelAt: parts.lightLevelAt,
  };
}
