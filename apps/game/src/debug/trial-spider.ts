// The trial of a spider (step 1 of version 0.4): one that is drawn and nothing else, for nobody
// fights it (`spider=`). What it does follows from the tick alone. No engine here, so that tests run
// it in Node.
import type { Room } from '@mastema/contracts';

import type { Place } from '../render/spider/gait';
import { STRIKE } from '../render/spider/strike';

/** `lurk` is `stand` with every light out but the Warrior's torch, and him at the edge of it. */
export const SPIDER_ACTS = ['stand', 'walk', 'run', 'strike', 'turn', 'lurk'] as const;
export type SpiderAct = (typeof SPIDER_ACTS)[number];

export const spiderAct = (named: string | null): SpiderAct | null =>
  SPIDER_ACTS.find((act) => act === named) ?? null;

/** Where it stands, on an open part of the floor of the catacomb. */
export const STAGE = { x: 7.7, z: -0.3 } as const;
/** The metres a second of a walk and of a run. */
export const SPIDER_SPEED = { walk: 1.5, run: 5 } as const;
/** The ticks after which an act begins again. */
export const SPIDER_LOOP = { walk: 180, run: 132, strike: 156 } as const;
/** In a strike, the ticks for which it stands before it rears. */
export const STRIKE_AT = 30;
/** Where a walk and a run begin, along x, and the line that they take. */
export const PATH = { walk: -3.4, run: -8.1, z: 4.9 } as const;
/** How far it turns in a second, in radians. */
const TURNING = Math.PI / 2;

const towards = (x: number, z: number): number => Math.atan2(x, z);

/** Writes where the spider is at this tick, and gives the tick its strike began, or `null`. */
export function spiderAt(act: SpiderAct, tick: number, out: Place): number | null {
  out.x = STAGE.x;
  out.z = STAGE.z;
  // A little towards the Warrior and the camera, to be seen from the front quarter.
  out.heading = towards(-0.35, 0.94);
  if (act === 'turn') out.heading += (TURNING * tick) / 60;
  if (act === 'walk' || act === 'run') {
    out.x = PATH[act] + (SPIDER_SPEED[act] * (tick % SPIDER_LOOP[act])) / 60;
    out.z = PATH.z;
    out.heading = towards(1, 0);
  }
  if (act !== 'strike') return null;
  const began = Math.floor(tick / SPIDER_LOOP.strike) * SPIDER_LOOP.strike + STRIKE_AT;
  // A strike faces the Warrior.
  out.heading = towards(-0.8, 0.6);
  return tick >= began && tick < began + STRIKE.over ? began : null;
}

/** Where the Warrior and the goblin stand beside it: by what it does, out of its way. */
const BESIDE: Readonly<
  Record<'still' | 'moving' | 'dark', readonly [{ x: number; z: number }, { x: number; z: number }]>
> = {
  still: [
    { x: 6.1, z: 0.9 },
    { x: 9.3, z: -1.5 },
  ],
  moving: [
    { x: 0.6, z: 3.6 },
    { x: -3.7, z: 2.3 },
  ],
  dark: [
    { x: 2, z: 3.8 },
    { x: 9.3, z: -1.5 },
  ],
};

/** The heading in degrees, as a spawn of a room has it, of one at `from` who looks at `to`. */
const facing = (from: { x: number; z: number }, to: { x: number; z: number }): number =>
  (Math.round((Math.atan2(to.z - from.z, to.x - from.x) * 180) / Math.PI) + 360) % 360;

/** What the two look at: where it stands, or the middle of the way that it takes. */
const WATCHED = { still: STAGE, moving: { x: -1.2, z: PATH.z }, dark: STAGE } as const;

/**
 * The room with its first two, the Warrior and a goblin, put beside the spider's stage for scale,
 * the goblin with no brain at work. As it is without a trial.
 */
export function withTrialSpider(room: Room, act: SpiderAct | null): Room {
  if (act === null) return room;
  const moving = act === 'walk' || act === 'run';
  const kind = moving ? 'moving' : act === 'lurk' ? 'dark' : 'still';
  const places = BESIDE[kind];
  return {
    ...room,
    spawns: room.spawns.map((spawn, id) => {
      const place = places[id === 0 ? 0 : 1];
      if (id > 1) return spawn;
      const moved = {
        ...spawn,
        position: { x: place.x, y: 0, z: place.z },
        facing: facing(place, WATCHED[kind]),
      };
      // No brain at all: a training dummy still strikes and lunges, which would carry him off.
      return id === 0 ? moved : { ...moved, control: 'player' as const };
    }),
    // His torch goes with him. In the dark it is the only one.
    lights: room.lights.map((light) =>
      light.carriedBy === 0
        ? { ...light, position: { x: places[0].x, y: light.position.y, z: places[0].z } }
        : { ...light, lit: light.lit && act !== 'lurk' },
    ),
  };
}
