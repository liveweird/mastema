/** Switches chosen in the URL, e.g. `?width=640&height=360&paused=1&seed=7`. */
export interface Options {
  /** Render resolution. The canvas is then scaled to fit the window. */
  readonly width: number;
  readonly height: number;
  /** Draw only when asked through `window.__mastema.frame`. */
  readonly paused: boolean;
  /** The seed of the run: the same seed and tick give the same light. */
  readonly seed: number;
}

/** Only the low 32 bits of a seed count, so a larger one would stand for a smaller one. */
const LARGEST_SEED = 0xffff_ffff;

export function readOptions(query: string): Options {
  const params = new URLSearchParams(query);
  const pixels = (key: string, fallback: number): number => {
    const value = Number(params.get(key) ?? fallback);
    return Number.isInteger(value) && value > 0 ? value : fallback;
  };
  const seed = params.get('seed') ?? '';
  return {
    width: pixels('width', 2560),
    height: pixels('height', 1440),
    paused: params.get('paused') === '1',
    seed: /^\d+$/.test(seed) && Number(seed) <= LARGEST_SEED ? Number(seed) : 1,
  };
}
