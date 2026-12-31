// A template as a room of its own, with one who stands still in it and one who comes for him: what
// `dais.test.ts` and `blows-reach.test.ts` ask of the rooms.
import type { Room, Template } from '@mastema/contracts';
import { actionOf, awareness, type Point, type Sim, step, vitalsOf } from '@mastema/sim';
import { FakeWorld } from '@mastema/sim/testing';

import { BURNABLES, DUNGEONS, entry, PIECES } from '../apps/game/src/content';
import { createFight } from '../apps/game/src/duel';
import { boxesOf } from '../apps/game/src/world/pieces';

/**
 * He looks towards +x, the side that the foe comes from: with his back to it the foe goes for him in
 * another way, and was not held off.
 */
const FACING = 0;
/** A minute: the foe has crossed the room many times over. */
export const TICKS = 3600;
/** How far over his feet the torch begins, in metres: the run holds it in his hand. */
const HELD = 1.5;
/** One that has not noticed him by then, both standing, never does. */
const UNAWARE = 900;

/** The template as a room of its own, every socket plugged, with one who stands and one who comes. */
export function arena(template: Template, stands: Point, from: Point, foe: string): Room {
  const { sockets } = template;
  return {
    id: template.id,
    atmosphere: entry(DUNGEONS, 'catacombs').atmosphere,
    boxes: [...template.boxes, ...sockets.flatMap(({ plug }) => plug.boxes)],
    pieces: [...template.pieces, ...sockets.flatMap(({ plug }) => plug.pieces)],
    lights: [
      {
        source: 'torch',
        position: { x: stands.x, y: stands.y + HELD, z: stands.z },
        lit: true,
        mount: 'hand',
        towards: null,
        carriedBy: 0,
      },
      ...template.lights,
    ],
    spawns: [
      // Nobody commands him.
      {
        character: 'warrior',
        control: 'player',
        personality: 'average-player',
        position: stands,
        facing: FACING,
      },
      {
        character: foe,
        control: 'brain',
        personality: foe,
        position: from,
        facing: (Math.atan2(stands.z - from.z, stands.x - from.x) * 180) / Math.PI,
      },
    ],
    areas: [],
    doorways: [],
    exits: [],
    treasures: [],
    finds: [],
    burnables: [],
    webs: [],
  };
}

export interface Outcome {
  readonly noticed: boolean;
  /** Whether he lost health, or the foe never noticed him. */
  readonly fair: boolean;
  /** Whether the foe fell on the way. */
  readonly fell: boolean;
  /** Whether a blow of the foe ran its time with something between the middles of the two. */
  readonly stopped: boolean;
}

/** Whether something stands between the middles of the two bodies, as the hit asks. */
function parted(world: FakeWorld, { characters }: Sim): boolean {
  const [one, other] = characters.map(({ position: { x, y, z }, stats }) => ({
    x,
    y: y + stats.height / 2,
    z,
  }));
  return !!one && !!other && !world.lineOfSight(one, other);
}

/** One who stands still at `stands` against a foe that starts at `from`, until he is hit. */
export function fight(template: Template, stands: Point, from: Point, foe: string): Outcome {
  const room = arena(template, stands, from, foe);
  const world = new FakeWorld(boxesOf(room, PIECES, BURNABLES));
  const sim = createFight(room, 1, world);
  const full = vitalsOf(sim, 0).health;
  let noticed = false;
  let fell = false;
  let striking = false;
  let line = false;
  let stopped = false;
  while (sim.tick < TICKS && vitalsOf(sim, 0).health === full) {
    step(sim);
    noticed ||= awareness(sim, 1, 0).stage !== 'unaware';
    fell ||= sim.events.some((event) => event.kind === 'fell' && event.character === 1);
    const { kind, phase } = actionOf(sim, 1);
    const strikes = kind === 'attack' && phase === 'active';
    // A leap may gain the line on its way, so the whole of its time is looked at.
    if (strikes) line = (striking && line) || !parted(world, sim);
    else if (striking) stopped ||= !line;
    striking = strikes;
    if (!noticed && sim.tick === UNAWARE) return { noticed, fair: true, fell, stopped };
  }
  return { noticed, fair: !noticed || vitalsOf(sim, 0).health < full, fell, stopped };
}
