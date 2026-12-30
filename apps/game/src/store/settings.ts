// What a player has chosen (contracts/schemas/settings.schema.json), read from the store and written
// to it. The guard is written by hand, so that no validator comes with the game.
import type { Settings } from '@mastema/contracts';
import { keyChoicesOf } from '../input/bindings';
import type { Store } from './store';

const KEY = 'settings';

/** What the game does where nothing is stored. */
export const DEFAULT_SETTINGS: Readonly<Settings> = {
  loudness: 100,
  resolution: null,
  quality: 'high',
  shake: 100,
  zoom: 100,
  readout: false,
};

/** The most pixels of a side: the widest texture that every WebGPU device makes. */
const LARGEST_SIDE = 8192;

/** The least and the most percent of a zoom that are kept. The camera takes what content allows. */
const ZOOMS = [10, 200] as const;

const QUALITIES: readonly Settings['quality'][] = ['high', 'medium', 'low'];

function isWhole(value: unknown, least: number, most: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= least && value <= most;
}

/** The fields of an object, or none for anything else. */
function fieldsOf(value: unknown): Partial<Record<string, unknown>> {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? { ...value } : {};
}

function percentOr(value: unknown, fallback: number): number {
  return isWhole(value, 0, 100) ? value : fallback;
}

/** A size with both its sides, or `null`: one side alone is no size. */
function resolutionOf(value: unknown): Settings['resolution'] {
  const { width, height } = fieldsOf(value);
  return isWhole(width, 1, LARGEST_SIDE) && isWhole(height, 1, LARGEST_SIDE)
    ? { width, height }
    : null;
}

function parsed(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/** Only what differs from the table of the keys is held: where nothing does, `keys` is left out. */
function withoutNoKeys(settings: Settings): Settings {
  if (settings.keys && Object.keys(settings.keys).length === 0) delete settings.keys;
  return settings;
}

/**
 * The stored settings. A field that is missing or broken takes its own default and the others are
 * kept, so that what an older version wrote survives a new field. What is unknown is dropped.
 */
export function readSettings(store: Store): Settings {
  const fields = fieldsOf(parsed(store.read(KEY) ?? ''));
  return withoutNoKeys({
    keys: keyChoicesOf(fieldsOf(fields['keys'])),
    loudness: percentOr(fields['loudness'], DEFAULT_SETTINGS.loudness),
    resolution: resolutionOf(fields['resolution']),
    quality: QUALITIES.find((one) => one === fields['quality']) ?? DEFAULT_SETTINGS.quality,
    shake: percentOr(fields['shake'], DEFAULT_SETTINGS.shake),
    zoom: isWhole(fields['zoom'], ...ZOOMS) ? fields['zoom'] : DEFAULT_SETTINGS.zoom,
    readout: typeof fields['readout'] === 'boolean' ? fields['readout'] : DEFAULT_SETTINGS.readout,
  });
}

/** Whether they are stored. */
export function writeSettings(store: Store, settings: Settings): boolean {
  return store.write(KEY, JSON.stringify(settings));
}

/** The settings as a page holds them: what the store refuses is kept until the page is closed. */
export interface PageSettings {
  readonly read: () => Settings;
  /** Takes the change, and stores it. Returns whether it is stored. */
  readonly change: (changed: Partial<Settings>) => boolean;
}

export function createPageSettings(store: Store): PageSettings {
  /** What the store refused, else `null`. */
  let kept: Settings | null = null;
  // Read at each use: another page of the game may have stored something since.
  const read = (): Settings => ({ ...(kept ?? readSettings(store)) });
  return {
    read,
    change: (changed) => {
      const next = withoutNoKeys({ ...read(), ...changed });
      const stored = writeSettings(store, next);
      kept = stored ? null : next;
      return stored;
    },
  };
}
