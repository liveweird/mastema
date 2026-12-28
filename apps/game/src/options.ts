import type { Settings } from '@mastema/contracts';
import { CLASSES, DEFAULT_CLASS, type PlayerClass } from './classes';
import { entry, FIGHTS, ROOMS } from './content';
import { type Switch, SWITCHES, switchesIn } from './debug/picture';
import { type Shot, SHOTS } from './debug/shots';
import { DEFAULT_SETTINGS } from './store/settings';

/**
 * Switches chosen in the URL, e.g. `?width=640&height=360&paused=1&hud=1&seed=7&room=practice&figures=shapes`,
 * or `?fight=two-skirmishers`, which names its own room, or `?dungeon=1`, which makes one, each with
 * `class=` for the player's class. A stored setting is the default of an option, and the URL wins.
 */
export interface Options {
  /** Render resolution. The canvas is then scaled to fit the window. */
  readonly width: number;
  readonly height: number;
  /** Draw only when asked through `window.__mastema.frame`. Never with `bench`. */
  readonly paused: boolean;
  /** Show the bars, the skills and the end screen: always, but paused only with `hud=1`. */
  readonly hud: boolean;
  /** The seed of the run: the same seed and tick give the same light. */
  readonly seed: number;
  /** The room to play, as named in content/rooms/. */
  readonly room: string;
  /** The fight to play, as named in content/fights/, or `null` for those who stand in the room. */
  readonly fight: string | null;
  /** The seed of the dungeon to play in place of a room, or `null`. A fight takes its own room. */
  readonly dungeon: number | null;
  /**
   * The player's class (`class=`), as named in classes.ts. A shot takes none from the URL: it is the
   * Warrior's unless it names one.
   */
  readonly playerClass: string;
  /** Draw for measuring: each place as bright as its light, with nothing laid over the picture. */
  readonly calibration: boolean;
  /** The effects of the picture to leave out, e.g. `off=fog,bloom`. */
  readonly off: readonly Switch[];
  /** The side of the shadow texture in pixels, or `null` for that of the atmosphere. */
  readonly atlas: number | null;
  /** How the characters are drawn: with models, or with plain shapes. */
  readonly figures: 'models' | 'shapes';
  /**
   * The named shot to hold, or `null`. It sets the room, the seed and the pause, hides the HUD
   * unless it asks for it, and may leave effects out. With `bench` the game runs, and walks the
   * shot's way.
   */
  readonly shot: Shot | null;
  /**
   * Measure the time of a frame while a walk moves the player: round a square, or the way of `shot`.
   * The game then runs.
   */
  readonly bench: boolean;
  /**
   * With `bench=1`: how many figures the benchmark is to have, or `null` for those of the room or the
   * fight. What it lacks are copies of the others (`debug/crowd.ts`).
   */
  readonly crowd: number | null;
}

/** Every key of the address that `readOptions` reads. An address that names none is the title. */
export const OPTION_KEYS = [
  'width',
  'height',
  'paused',
  'hud',
  'seed',
  'room',
  'fight',
  'dungeon',
  'class',
  'calibration',
  'off',
  'atlas',
  'figures',
  'shot',
  'bench',
  'crowd',
] as const;

/** Only the low 32 bits of a seed count, so a larger one would stand for a smaller one. */
const LARGEST_SEED = 0xffff_ffff;

/** The room of a URL that names none, or one that content does not have. */
const DEFAULT_ROOM = 'duel';

/** The render resolution where no setting chooses one, and for the side that a URL leaves out. */
const AUTOMATIC = { width: 2560, height: 1440 };

export function readOptions(
  query: string,
  shots: Readonly<Record<string, Shot>> = SHOTS,
  classes: Readonly<Record<string, PlayerClass>> = CLASSES,
  settings: Readonly<Settings> = DEFAULT_SETTINGS,
): Options {
  const params = new URLSearchParams(query);
  /** A whole number above 0, else the fallback. */
  const count = <T>(key: string, fallback: T): number | T => {
    const value = Number(params.get(key));
    return Number.isInteger(value) && value > 0 ? value : fallback;
  };
  /** A seed, or `null` for anything else. */
  const seedOf = (key: string): number | null => {
    const value = params.get(key) ?? '';
    return /^\d+$/.test(value) && Number(value) <= LARGEST_SEED ? Number(value) : null;
  };
  const room = params.get('room') ?? '';
  const named = params.get('fight') ?? '';
  const name = params.get('shot') ?? '';
  const shot = (Object.hasOwn(shots, name) ? shots[name] : undefined) ?? null;
  const bench = params.get('bench') === '1';
  const paused = !bench && (shot !== null || params.get('paused') === '1');
  const off = switchesIn(params.get('off') ?? '');
  // Pictures and measurements are the same whoever takes them: a shot, `paused=1` and `bench=1` get
  // nothing that is stored. Every option that a setting feeds reads it from `own`.
  const own = paused || bench ? DEFAULT_SETTINGS : settings;
  const width = count('width', null);
  const height = count('height', null);
  // A URL that names one side takes nothing of the stored size: the two would make a shape that
  // nobody chose.
  const size = width === null && height === null ? (own.resolution ?? AUTOMATIC) : AUTOMATIC;
  // A shot shows its room with those who stand in it.
  const fight = !shot && Object.hasOwn(FIGHTS, named) ? named : null;
  // A fight names its room.
  const asked = fight === null ? room : entry(FIGHTS, fight).room;
  const dungeon = shot ? (shot.dungeon ?? null) : fight === null ? seedOf('dungeon') : null;
  const chosen = (shot ? shot.playerClass : params.get('class')) ?? '';
  const playerClass = Object.hasOwn(classes, chosen) ? chosen : DEFAULT_CLASS;
  return {
    width: width ?? size.width,
    height: height ?? size.height,
    paused,
    hud: shot ? shot.hud === true : !paused || params.get('hud') === '1',
    // In a dungeon the run has its seed too, so that `R` plays the same again.
    seed: shot?.seed ?? seedOf('seed') ?? dungeon ?? 1,
    room: shot?.room ?? (Object.hasOwn(ROOMS, asked) ? asked : DEFAULT_ROOM),
    fight,
    dungeon,
    playerClass,
    calibration: params.get('calibration') === '1',
    off: shot?.off ? SWITCHES.filter((one) => off.includes(one) || shot.off?.includes(one)) : off,
    atlas: count('atlas', null),
    figures: params.get('figures') === 'shapes' ? 'shapes' : 'models',
    shot,
    bench,
    crowd: bench && !shot ? count('crowd', null) : null,
  };
}
