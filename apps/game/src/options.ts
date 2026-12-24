import { ROOMS } from './content';
import { type Switch, switchesIn } from './debug/picture';

/** Switches chosen in the URL, e.g. `?width=640&height=360&paused=1&hud=1&seed=7&room=practice&figures=shapes`. */
export interface Options {
  /** Render resolution. The canvas is then scaled to fit the window. */
  readonly width: number;
  readonly height: number;
  /** Draw only when asked through `window.__mastema.frame`. */
  readonly paused: boolean;
  /** Show the bars, the skills and the end screen: always, but paused only with `hud=1`. */
  readonly hud: boolean;
  /** The seed of the run: the same seed and tick give the same light. */
  readonly seed: number;
  /** The room to play, as named in content/rooms/. */
  readonly room: string;
  /** Draw for measuring: each place as bright as its light, with nothing laid over the picture. */
  readonly calibration: boolean;
  /** The effects of the picture to leave out, e.g. `off=fog,bloom`. */
  readonly off: readonly Switch[];
  /** The side of the shadow texture in pixels, or `null` for that of the atmosphere. */
  readonly atlas: number | null;
  /** How the characters are drawn: with models, or with plain shapes. */
  readonly figures: 'models' | 'shapes';
}

/** Only the low 32 bits of a seed count, so a larger one would stand for a smaller one. */
const LARGEST_SEED = 0xffff_ffff;

/** The room of a URL that names none, or one that content does not have. */
const DEFAULT_ROOM = 'duel';

export function readOptions(query: string): Options {
  const params = new URLSearchParams(query);
  const pixels = <T>(key: string, fallback: T): number | T => {
    const value = Number(params.get(key));
    return Number.isInteger(value) && value > 0 ? value : fallback;
  };
  const seed = params.get('seed') ?? '';
  const room = params.get('room') ?? '';
  const paused = params.get('paused') === '1';
  return {
    width: pixels('width', 2560),
    height: pixels('height', 1440),
    paused,
    hud: !paused || params.get('hud') === '1',
    seed: /^\d+$/.test(seed) && Number(seed) <= LARGEST_SEED ? Number(seed) : 1,
    room: Object.hasOwn(ROOMS, room) ? room : DEFAULT_ROOM,
    calibration: params.get('calibration') === '1',
    off: switchesIn(params.get('off') ?? ''),
    atlas: pixels('atlas', null),
    figures: params.get('figures') === 'shapes' ? 'shapes' : 'models',
  };
}
