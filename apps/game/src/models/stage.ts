// The room that the model browser shows a figure in: a real run, in which nobody is told anything
// and the simulation decides every light. No engine, so that tests run it in Node.
import type { Room } from '@mastema/contracts';
import type { Setup } from '@mastema/sim';

import { entry, ROOMS } from '../content';
import type { Model } from './catalogue';
import { type Lamp, LAMP, lampPlace, lampSource, presetNamed, STAGE_FACING } from './lighting';

/** How high the floor lies that the figure stands on, in metres. */
export const STAGE_FLOOR = 0;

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
        position: { x: 0, y: STAGE_FLOOR, z: 0 },
        facing: STAGE_FACING,
      },
    ],
  };
}

/**
 * How far down an unlit light is set aside, in metres: under the floor, where the stand of its torch
 * or a dead brazier is not seen about the figure.
 */
const ASIDE = 50;

const aside = <T extends { readonly position: { x: number; y: number; z: number } }>(
  placement: T,
): T => ({ ...placement, position: { ...placement.position, y: placement.position.y - ASIDE } });

/**
 * What a run of the stage begins with: the lights of the preset lit, the lamp where one is, and the
 * rest set aside. A run takes it at each restart (`adapt` of the duel), so a change of light is a
 * restart.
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
      if (at !== LAMP.at) {
        return lit.includes(at) ? { ...placement, lit: true } : aside({ ...placement, lit: false });
      }
      if (!lamp) return aside({ ...placement, lit: false });
      return { ...placement, lit: true, source: lampSource(lamp), position: lampPlace(lamp) };
    }),
  });
}
