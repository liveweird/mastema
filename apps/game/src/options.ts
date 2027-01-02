import type { Settings } from '@mastema/contracts';
import { CLASSES, DEFAULT_CLASS, type PlayerClass } from './classes';
import { entry, FIGHTS, ROOMS } from './content';
import { type Switch, SWITCHES, switchesIn } from './debug/picture';
import { type Shot, SHOTS } from './debug/shots';
import { type SpiderAct, spiderAct } from './debug/trial-spider';
import { bindingsOf } from './input/bindings';
import type { Bindings } from './input/input';
import { DEFAULT_LEVEL, type LevelName, levelNamed } from './level';
import { type ModelsState, readModels } from './models/address';
import { QUALITY } from './render/quality';
import { automaticSize, LARGEST, type Size } from './resolution';
import { DEFAULT_SETTINGS } from './store/settings';

/**
 * Switches chosen in the URL, e.g. `?width=640&height=360&paused=1&hud=1&seed=7&room=practice&figures=shapes`,
 * or `?fight=two-skirmishers`, which names its own room, or `?dungeon=1`, which makes one, each with
 * `class=` for the player's class and `level=` for how hard it is. A stored setting is the default of
 * an option, and the URL wins. `?models=orc-brute` is a page of the model browser.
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
  /**
   * How hard the run is (`level=`), as named in content/levels/. It is chosen for each run and never
   * stored. A shot is Normal.
   */
  readonly level: LevelName;
  /** Draw for measuring: each place as bright as its light, with nothing laid over the picture. */
  readonly calibration: boolean;
  /** The effects of the picture to leave out: those of `off=fog,bloom` and of the quality. */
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
  /** How loud the game is, in percent of what content sets. It has no key in the URL. */
  readonly loudness: number;
  /** How much the camera shakes, in percent of what content sets. It has no key in the URL. */
  readonly shake: number;
  /**
   * How far off the camera stands, in percent of where it stands of itself (`zoom=`). It takes what
   * content/cameras allows. The wheel changes it from there (page/zoom.ts).
   */
  readonly zoom: number;
  /**
   * How many spare fire lights wait dark (`fires=3`), for a test or the debug panel to light and put
   * out while the run goes (`debug/trial-fires.ts`); 0 for none. With any, the run is not saved.
   */
  readonly fires: number;
  /**
   * The trial of a spider (`spider=walk`): what one that is only drawn does beside the Warrior and a
   * goblin (`debug/trial-spider.ts`), or `null` for none. With it, the run is not saved.
   */
  readonly spider: SpiderAct | null;
  /** Show the line with the frame times (`readout=1`). Never paused, for no picture holds it. */
  readonly readout: boolean;
  /** Take up the saved run of this dungeon and class (`resume=1`). Only a run that is played has one. */
  readonly resume: boolean;
  /**
   * What the model browser shows (`models=`, `light=`, `lamp=`, `clip=`), or `null` for a page
   * that is none of it.
   */
  readonly models: ModelsState | null;
  /** The keys of the page: the table's, with those that are stored in their place. No key in the URL. */
  readonly bindings: Bindings;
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
  'level',
  'calibration',
  'off',
  'atlas',
  'figures',
  'shot',
  'bench',
  'crowd',
  'zoom',
  'fires',
  'spider',
  'readout',
  'resume',
  'models',
  'light',
  'lamp',
  'clip',
] as const;

/** The most spare fire lights that an address gets (`fires=`). */
export const MOST_SPARE_FIRES = 4;

/** Only the low 32 bits of a seed count, so a larger one would stand for a smaller one. */
const LARGEST_SEED = 0xffff_ffff;

/** The room of a URL that names none, or one that content does not have. */
const DEFAULT_ROOM = 'duel';

/** What the address is read against, beside itself. Each is the game's own where it is left out. */
export interface Given {
  /** What the player has stored: the default of an option. */
  readonly settings?: Readonly<Settings>;
  /** The screen, in device pixels. */
  readonly screen?: Size;
  readonly shots?: Readonly<Record<string, Shot>>;
  readonly classes?: Readonly<Record<string, PlayerClass>>;
}

export function readOptions(
  query: string,
  { settings = DEFAULT_SETTINGS, screen = LARGEST, shots = SHOTS, classes = CLASSES }: Given = {},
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
  // Pictures and measurements are the same whoever takes them, and on whatever screen: a shot,
  // `paused=1` and `bench=1` are held, and get nothing that is stored. Every option that a setting
  // feeds reads it from `own`.
  const held = paused || bench;
  const own = held ? DEFAULT_SETTINGS : settings;
  const quality = QUALITY[own.quality];
  const left = switchesIn(params.get('off') ?? '');
  const width = count('width', null);
  const height = count('height', null);
  // A URL that names one side takes nothing of the stored size or the screen's: the two would make a
  // shape that nobody chose.
  const size =
    held || width !== null || height !== null ? LARGEST : (own.resolution ?? automaticSize(screen));
  const line = params.get('readout');
  const resume = params.get('resume') === '1';
  const fires = Math.min(count('fires', 0), MOST_SPARE_FIRES);
  // A shot shows its room with those who stand in it, or the fight that it names.
  const asks = shot ? (shot.fight ?? '') : named;
  const fight = Object.hasOwn(FIGHTS, asks) ? asks : null;
  const spider = shot ? null : spiderAct(params.get('spider'));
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
    level: shot ? DEFAULT_LEVEL : levelNamed(params.get('level')),
    calibration: params.get('calibration') === '1',
    off: SWITCHES.filter(
      (one) => left.includes(one) || quality.off.includes(one) || shot?.off?.includes(one),
    ),
    atlas: count('atlas', quality.atlas),
    figures: params.get('figures') === 'shapes' ? 'shapes' : 'models',
    shot,
    bench,
    crowd: bench && !shot ? count('crowd', null) : null,
    loudness: own.loudness,
    shake: own.shake,
    zoom: count('zoom', own.zoom),
    fires,
    spider,
    readout: !paused && line !== '0' && (line === '1' || bench || own.readout),
    resume: resume && !held && dungeon !== null && fires === 0 && spider === null,
    models: params.has('models') ? readModels(params) : null,
    bindings: bindingsOf(own.keys),
  };
}
