// No floor of a room of two storeys is a trap. Over any of its rims a dodge carries a body down, and
// from wherever it comes down it walks back up: by the paths, with the movement itself. A leap goes
// over a rim as a dodge does (`packages/sim/src/stride.ts`). docs/milestones/m4-rooms.md, step 19c.
import type { Room, Template } from '@mastema/contracts';
import { actionOf, type Point, type Sim, STEP, step } from '@mastema/sim';
import { FakeWorld } from '@mastema/sim/testing';
import { describe, expect, it } from 'vitest';

import { BURNABLES, CHARACTERS, DUNGEONS, entry, PIECES } from '../apps/game/src/content';
import { createFight } from '../apps/game/src/duel';
import { boxesOf } from '../apps/game/src/world/pieces';
import { walkedFrom } from '../apps/game/test/standing';
import { walkTo } from '../apps/game/test/walker';
import { EVERY_TEMPLATE } from './every-template';

/** The height of the upper floor. */
const UPPER = entry(DUNGEONS, 'catacombs').storey;
/** The places along the rims from which a body dodges are so far apart, in metres. */
const APART = 0.5;
/** So far from a place, in metres, a floor that ends is asked for. */
const NEAR = 0.8;
/** Two places where a body comes down so near to each other are asked once, in metres. */
const ALIKE = 0.5;
/** More ticks than a dodge and the fall after it take. */
const DOWN = 600;

const WAYS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  // Aslant he comes down along a wall: held off the face of the upper one, he must not hang on the
  // top of the one under it.
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
] as const;

/** The template as a room of its own, every socket plugged, with one body that a player moves. */
function alone(template: Template, character: string, position: Point): Room {
  const { sockets } = template;
  return {
    id: template.id,
    atmosphere: entry(DUNGEONS, 'catacombs').atmosphere,
    boxes: [...template.boxes, ...sockets.flatMap(({ plug }) => plug.boxes)],
    pieces: [...template.pieces, ...sockets.flatMap(({ plug }) => plug.pieces)],
    lights: [...template.lights],
    spawns: [{ character, control: 'player', personality: 'average-player', position, facing: 0 }],
    areas: [],
    doorways: [],
    exits: [],
    treasures: [],
    finds: [],
    burnables: [],
    webs: [],
  };
}

/** The dodge of the body from `position` along x, z, run until it can do something again. */
function dodge(sim: Sim, x: number, z: number): void {
  step(sim, [
    { kind: 'move', character: 0, x, z, pace: 'walk' },
    { kind: 'dodge', character: 0 },
  ]);
  step(sim, [{ kind: 'move', character: 0, x: 0, z: 0, pace: 'walk' }]);
  while (sim.tick < DOWN && actionOf(sim, 0).kind !== 'free') step(sim);
}

describe.each(
  EVERY_TEMPLATE.filter(
    ({ kind, sockets }) => kind === 'room' && sockets.some(({ storey }) => storey > 0),
  ),
)('the rims of the template $name', (template) => {
  const post = template.marks.find(({ position }) => position.y === UPPER)?.position;

  it.each(Object.values(CHARACTERS))(
    'are no trap for the $id, which walks back up from wherever a dodge carries it',
    (body) => {
      if (!post) throw new Error(`${template.id} has no mark upstairs`);
      const room = alone(template, body.id, post);
      const world = new FakeWorld(boxesOf(room, PIECES, BURNABLES));
      const rims = walkedFrom(world, body, [post]).flatMap((place) => {
        const { x, y, z } = place;
        if (y !== UPPER || x % APART !== 0 || z % APART !== 0) return [];
        const ends = (dx: number, dz: number): boolean =>
          world.ground(0, { x: x + NEAR * dx, y, z: z + NEAR * dz }) < y - STEP;
        return WAYS.filter(([dx, dz]) => ends(dx, 0) || ends(0, dz)).map(([dx, dz]) => ({
          place,
          dx,
          dz,
        }));
      });
      const asked = new Set<string>();
      const trapped: string[] = [];
      for (const { place, dx, dz } of rims) {
        const sim = createFight(alone(template, body.id, place), 1, world);
        dodge(sim, dx, dz);
        const { x, y, z } = sim.characters[0]?.position ?? place;
        const key = [x, y, z].map((each) => Math.round(each / ALIKE)).join();
        if (y > UPPER - STEP || asked.has(key)) continue;
        asked.add(key);
        if (!walkTo(sim, post).arrived) trapped.push(JSON.stringify({ x, y, z }));
      }

      expect(asked.size).toBeGreaterThan(8);
      expect(trapped).toEqual([]);
    },
  );
});
