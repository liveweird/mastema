// What `measure-physics.mjs` times. Node runs this file as it is; Chromium runs a bundle of it.
import room from '../../../content/rooms/torch-room.json' with { type: 'json' };
import { FakeWorld } from '../../../packages/sim/src/testing/fake-world.ts';
import { createRng } from '../../../packages/sim/src/rng.ts';
import { boxesOf } from '../src/world/pieces.ts';
import { createJoltWorld, loadJolt } from '../src/world/jolt-world.ts';

const WARM_UP_BATCHES = 5;
const BATCHES = 20;

/** The room of ADR 0004's figures: M0's. */
const ROOM_BOXES = boxesOf(room, {});

const point = (x, y, z) => ({ x, y, z });

/** Loads Jolt, builds the room and casts one ray, timing from `start`. */
export async function startUp(start) {
  await loadJolt();
  const loaded = performance.now();
  const world = await createJoltWorld(ROOM_BOXES);
  world.lineOfSight(point(1, 1.7, 0.6), point(3, 0.5, 2));
  const end = performance.now();
  return { load: loaded - start, world: end - loaded, total: end - start };
}

/** 25 by 40 square pillars, 3 m apart: about as many boxes as a large dungeon floor. */
function hall() {
  return Array.from({ length: 1000 }, (_, i) => ({
    centre: point((i % 25) * 3, 1.5, Math.floor(i / 25) * 3),
    size: point(1, 3, 1),
  }));
}

const SCENES = [
  {
    name: 'the room, 4 boxes',
    boxes: ROOM_BOXES,
    lines: 10_000,
    // Anywhere in the room to anywhere in the room.
    line: (next) => {
      const somewhere = () => point(next() * 13 - 6.5, next() * 3, next() * 11 - 5.5);
      return [somewhere(), somewhere()];
    },
  },
  {
    name: 'a hall, 1000 boxes',
    boxes: hall(),
    lines: 2000,
    // Lines no longer than a creature might see: up to 10 m along x and along z.
    line: (next) => {
      const from = point(next() * 72, next() * 3, next() * 117);
      return [from, point(from.x + next() * 20 - 10, next() * 3, from.z + next() * 20 - 10)];
    },
  },
];

/** Microseconds per ray for each batch, after a warm-up. */
function time(world, lines) {
  const batches = [];
  let blocked = 0;
  for (let batch = -WARM_UP_BATCHES; batch < BATCHES; batch++) {
    blocked = 0;
    const start = performance.now();
    for (const [from, to] of lines) if (!world.lineOfSight(from, to)) blocked += 1;
    if (batch >= 0) batches.push(((performance.now() - start) * 1000) / lines.length);
  }
  return { batches, blocked: blocked / lines.length };
}

export async function rayCosts() {
  const jolt = await loadJolt();
  const free = () => jolt.JoltInterface.prototype.sGetFreeMemory();
  // Jolt registers its types with its first world.
  (await createJoltWorld([])).destroy();

  const results = [];
  for (const { name, boxes, lines: count, line } of SCENES) {
    const rng = createRng(1);
    const lines = Array.from({ length: count }, () => line(() => rng.next()));
    const before = free();
    const world = await createJoltWorld(boxes);
    const bytes = before - free();
    results.push({
      scene: name,
      lines: count,
      worldMegabytes: bytes / 1024 / 1024,
      jolt: time(world, lines),
      fake: time(new FakeWorld(boxes), lines),
    });
    world.destroy();
  }
  return results;
}
