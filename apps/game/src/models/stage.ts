// The room that the model browser shows a figure in: a real run, in which nobody is told anything
// and the simulation decides every light. No engine, so that tests run it in Node.
import type { Room } from '@mastema/contracts';
import type { Setup } from '@mastema/sim';

import { entry, ROOMS } from '../content';
import type { Model } from './catalogue';
import { type Lamp, LAMP, lampPlace, lampSource, presetNamed, STAGE_FACING } from './lighting';

/** The room `models` with this figure alone in its middle. */
export function stageOf({ id }: Model): Room {
  return {
    ...entry(ROOMS, 'models'),
    spawns: [
      {
        character: id,
        // So that no brain moves it.
        control: 'player',
        personality: 'training-dummy',
        position: { x: 0, y: 0, z: 0 },
        facing: STAGE_FACING,
      },
    ],
  };
}

/**
 * What a run of the stage begins with: the lights of the preset lit, and the lamp where one is. A
 * run takes it at each restart (`adapt` of the duel), so a change of light is a restart.
 */
export function adaptOf({
  light,
  lamp,
}: {
  readonly light: string;
  readonly lamp: Lamp | null;
}): (setup: Setup) => Setup {
  const { lit } = presetNamed(light);
  return (setup) => ({
    ...setup,
    lights: setup.lights.map((placement, at) => {
      if (at !== LAMP.at) return { ...placement, lit: lit.includes(at) };
      if (!lamp) return { ...placement, lit: false };
      return { ...placement, lit: true, source: lampSource(lamp), position: lampPlace(lamp) };
    }),
  });
}
