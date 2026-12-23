/** Switches chosen in the URL, e.g. `?width=640&height=360&paused=1`. */
export interface Options {
  /** Render resolution. The canvas is then scaled to fit the window. */
  readonly width: number;
  readonly height: number;
  /** Draw only when asked through `window.__mastema.frame`. */
  readonly paused: boolean;
}

export function readOptions(query: string): Options {
  const params = new URLSearchParams(query);
  const pixels = (key: string, fallback: number): number => {
    const value = Number(params.get(key) ?? fallback);
    return Number.isInteger(value) && value > 0 ? value : fallback;
  };
  return {
    width: pixels('width', 2560),
    height: pixels('height', 1440),
    paused: params.get('paused') === '1',
  };
}
