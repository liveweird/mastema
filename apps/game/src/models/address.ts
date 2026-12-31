// The address of the model browser: which figure, under which light, doing what. `models=` makes a
// page one of it, and every other key holds as on any page (options.ts). The title reads it, so it
// takes nothing of the simulation. No DOM, so that tests run it in Node.
import { modelNamed } from './catalogue';
import { type Lamp, LAMP, presetNamed } from './lighting';

export interface ModelsState {
  /** The id of the figure (`models=`). */
  readonly model: string;
  /** The id of the preset of lights (`light=`). */
  readonly light: string;
  /** The lamp (`lamp=round,height,rrggbb,percent`), or `null` while it is out. */
  readonly lamp: Lamp | null;
  /** The id of the figure's act (`clip=`), as written: `actNamed` of acts.ts knows which there are. */
  readonly clip: string;
}

const NUMBER = /^-?\d+(\.\d+)?$/;
const COLOUR = /^[0-9a-f]{6}$/i;

const within = (value: number, { least, most }: { least: number; most: number }): number =>
  Math.min(most, Math.max(least, value));

/** The lamp of what is written, within what it can do, or `null` for anything else. */
function lampOf(written: string | null): Lamp | null {
  const [round = '', height = '', colour = '', percent = '', ...more] = written?.split(',') ?? [];
  const read = [round, height, percent].every(
    (one) => NUMBER.test(one) && Number.isFinite(Number(one)),
  );
  if (!read || !COLOUR.test(colour) || more.length > 0) return null;
  return {
    round: ((Number(round) % 360) + 360) % 360,
    height: within(Number(height), LAMP.height),
    colour: colour.toLowerCase(),
    percent: within(Number(percent), LAMP.percent),
  };
}

/** What an address shows. A name that there is not gives the first figure or light. */
export function readModels(query: string | URLSearchParams): ModelsState {
  const params = new URLSearchParams(query);
  return {
    model: modelNamed(params.get('models')).id,
    light: presetNamed(params.get('light')).id,
    lamp: lampOf(params.get('lamp')),
    clip: params.get('clip') ?? 'idle',
  };
}

/** The address that shows this, with every other key of `query` as it is. */
export function writeModels(query: string, { model, light, lamp, clip }: ModelsState): string {
  const params = new URLSearchParams(query);
  params.set('models', model);
  params.set('light', light);
  params.set('clip', clip);
  if (lamp) {
    const { round, height, colour, percent } = lamp;
    params.set('lamp', [round, height, colour, percent].join(','));
  } else {
    params.delete('lamp');
  }
  return `?${params.toString()}`;
}
