// The room that the model browser shows a figure or a thing in: a real run, in which nobody is told
// anything and the simulation decides every light. No engine, so that tests run it in Node.
import type { Room, RoomLight } from '@mastema/contracts';
import type { Point, Setup } from '@mastema/sim';

import { entry, LIGHT_SOURCES, ROOMS } from '../content';
import type { Model } from './catalogue';
import {
  type Around,
  DEFAULT_LAMP,
  type Lamp,
  LAMP,
  lampPlace,
  lampSource,
  presetNamed,
  STAGE_FACING,
} from './lighting';
import type { Bounds } from './sizes';
import { OWN_LIGHT, thingStage } from './things';

/** How high the floor lies that the figure stands on, in metres. */
export const STAGE_FLOOR = 0;

/** How far a thing reaches from the middle of its footprint, and how high it is. */
function extentOf({ min, max }: Bounds): { x: number; z: number; out: number; top: number } {
  return {
    x: (min.x + max.x) / 2,
    z: (min.z + max.z) / 2,
    out: Math.hypot(max.x - min.x, max.z - min.z) / 2,
    top: max.y,
  };
}

/** How far the lamp stands from a thing that reaches farther than a figure does, in metres. */
const LAMP_CLEAR = 0.6;

/** Where the lamp goes round: the figure's place, or the middle of the thing. */
export function aroundOf(model: Model): Around {
  if (model.kind === 'figure') return { x: 0, z: 0, far: LAMP.far };
  const { x, z, out } = extentOf(thingStage(model).bounds);
  return { x, z, far: Math.max(LAMP.far, out + LAMP_CLEAR) };
}

/** Which way the lights of a thing stand from it, in degrees from +z towards +x. */
const ARC = { torch: -35, brazier: 75, far: -22, fungus: -60 };
/** The same where stone stands behind it on two sides. */
const IN_A_CORNER: typeof ARC = { torch: 55, brazier: 62, far: 25, fungus: 5 };
/** How much farther to the side of a thing the shaft before it falls in, to light its walls too. */
const ASLANT = 2.4;

/**
 * The lights of the room `models`, moved for a thing: as they stand about a figure, but clear of
 * what is larger than one, and the shaft before it aslant.
 */
function placed(lights: readonly RoomLight[], model: Model & { kind: 'thing' }): RoomLight[] {
  const { bounds, corner } = thingStage(model);
  const { x, z, out, top } = extentOf(bounds);
  const arc = corner ? IN_A_CORNER : ARC;
  const round = (degrees: number, far: number, height: number): Point => {
    const angle = (degrees * Math.PI) / 180;
    return { x: x + far * Math.sin(angle), y: height, z: z + far * Math.cos(angle) };
  };
  const middle = { x, y: top / 2, z };
  // Over all that there is, and no farther off than about a figure: a shaft fades by its way.
  const above = (east: number, up: number, south: number): Pick<RoomLight, 'position'> => ({
    position: { x: x + east, y: middle.y + up, z: z + south },
  });
  const moved: Readonly<Record<number, Partial<RoomLight>>> = {
    0: { position: round(arc.torch, Math.max(2.08, out + 1.4), Math.min(3.5, Math.max(2.2, top))) },
    // A brazier's flame stands 1.35 m over its floor or higher.
    1: { position: round(arc.brazier, Math.max(2.16, out + 1.2), 1.35) },
    2: { position: round(arc.far, Math.max(6.69, out + 4.5), 2.4) },
    3: { position: round(arc.fungus, Math.max(1.1, out + 0.5), 0.3) },
    4: { ...above(ASLANT, 5.1, 1.7 * ASLANT), towards: middle },
    [LAMP.at]: { position: lampPlace(DEFAULT_LAMP, aroundOf(model)) },
    6: { ...above(-2.6, 6.6, -4.5), towards: middle },
  };
  return lights.map((light, at) => ({ ...light, ...moved[at] }));
}

/** The room `models` with this figure alone in its middle, or with this thing. */
export function stageOf(model: Model): Room {
  const room = entry(ROOMS, 'models');
  if (model.kind === 'thing') {
    const { pieces, finds, treasures, burnables, webs, doorways, areas, boxes, lights } =
      thingStage(model);
    return {
      ...room,
      pieces: [...pieces],
      finds: [...finds],
      treasures: [...treasures],
      burnables: [...burnables],
      webs: [...webs],
      doorways: [...doorways],
      areas: [...areas],
      boxes: [...room.boxes, ...boxes],
      lights: [...placed(room.lights, model), ...lights],
    };
  }
  return {
    ...room,
    spawns: [
      {
        character: model.id,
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
 * The light of what burns: that of a fire, which warms nothing of the run and has nothing drawn at
 * it, as nothing has at the light that the game lends such a thing.
 */
const fireSource = () => ({ ...entry(LIGHT_SOURCES, 'wood-fire'), id: 'lamp', burns: null });

/**
 * What a run of the stage begins with: the lights of the preset lit, the lamp where one is, and the
 * rest set aside; and of a thing its door as it is to be, or the light of its fire. A run takes it
 * at each restart (`adapt` of the duel), so a change of light or of state is a restart. `clip` is
 * read of a thing alone.
 */
export function adaptOf(
  model: Model,
  {
    light,
    lamp,
    clip,
  }: { readonly light: string; readonly lamp: Lamp | null; readonly clip: string },
): (setup: Setup) => Setup {
  const { lit } = presetNamed(light);
  const around = aroundOf(model);
  const stand = model.kind === 'thing' ? model.stand.as : null;
  return (setup) => ({
    ...setup,
    ...(stand === 'door' && {
      doorways: (setup.doorways ?? []).map((doorway) => ({
        ...doorway,
        door: clip === 'open' ? ('open' as const) : ('shut' as const),
      })),
    }),
    lights: setup.lights.map((placement, at) => {
      // A thing's own stays as its room has it, unless it burns.
      if (at >= OWN_LIGHT) {
        const fire = stand === 'burnable' || stand === 'door' || stand === 'pool';
        const burns = fire && clip === 'burning';
        return burns ? { ...placement, lit: true, source: fireSource() } : placement;
      }
      if (at !== LAMP.at) {
        return lit.includes(at) ? { ...placement, lit: true } : aside({ ...placement, lit: false });
      }
      if (!lamp) return aside({ ...placement, lit: false });
      const position = lampPlace(lamp, around);
      return { ...placement, lit: true, source: lampSource(lamp), position };
    }),
  });
}
