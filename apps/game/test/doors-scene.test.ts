import type { Room, RoomDoorway } from '@mastema/contracts';
import { type Box, doorOf, type Point } from '@mastema/sim';
import { FakeWorld } from '@mastema/sim/testing';
import * as pc from 'playcanvas';
import { describe, expect, it, vi } from 'vitest';

import { BURNABLES, entry, FEEL, PIECES, ROOMS } from '../src/content';
import { createDuel, type Duel } from '../src/duel';
import { createDoorView, leafStandings } from '../src/scene/doors';
import { addShadowProxies, castingBoxes, LIT_LAYERS } from '../src/scene/shadow-proxies';
import { boxesOf, type SolidBox } from '../src/world/pieces';
import { headlessApp } from './headless';
import { withoutBrains } from './rooms';

const DOORS = withoutBrains(entry(ROOMS, 'doors'));
/** The doorway of the room that has a door. */
const [DOORWAY] = DOORS.doorways;
const WARRIOR = 0;
/** The box of the model of a leaf. */
const MODEL = entry(PIECES, 'door-leaf').boxes[0] as Box;
/** 0.25 s. */
const SLIDE = 15;

function built(
  room: Room = DOORS,
  numbers = { ...entry(FEEL, 'standard').door },
  solid: readonly SolidBox[] = [],
) {
  const app = headlessApp();
  const merge = addShadowProxies(app, solid, room.areas);
  const lamp = new pc.Entity();
  lamp.addComponent('light', { type: 'omni', layers: LIT_LAYERS });
  app.root.addChild(lamp);
  const duel = createDuel({
    room,
    seed: 1,
    world: new FakeWorld(boxesOf(room, PIECES, BURNABLES)),
  });
  const leaves = leafStandings(room.doorways).map(() => {
    const place = new pc.Entity();
    app.root.addChild(place);
    return { place, setOpacity: vi.fn() };
  });
  const view = createDoorView(app, duel, room.doorways, leaves, numbers);
  view.follow(1);
  return { app, duel, leaves, view, numbers, merge };
}

/** The bounds of the model of a leaf where it has been put. */
function boundsOf(place: pc.Entity): { low: Point; high: Point } {
  const { centre, size } = MODEL;
  const low = { x: Infinity, y: Infinity, z: Infinity };
  const high = { x: -Infinity, y: -Infinity, z: -Infinity };
  const out = new pc.Vec3();
  for (let corner = 0; corner < 8; corner++) {
    out.set(
      centre.x + (corner & 1 ? size.x : -size.x) / 2,
      centre.y + (corner & 2 ? size.y : -size.y) / 2,
      centre.z + (corner & 4 ? size.z : -size.z) / 2,
    );
    place.getWorldTransform().transformPoint(out, out);
    for (const axis of ['x', 'y', 'z'] as const) {
      low[axis] = Math.min(low[axis], out[axis]);
      high[axis] = Math.max(high[axis], out[axis]);
    }
  }
  return { low, high };
}

/** Where the model's +x end, at which the ring is, points to. */
function ringSide(place: pc.Entity): Point {
  const way = place.getWorldTransform().transformVector(new pc.Vec3(1, 0, 0));
  way.normalize();
  return { x: way.x, y: way.y, z: way.z };
}

const ticks = (duel: Duel, count: number): void => {
  for (let tick = 0; tick < count; tick++) duel.tick();
};

/** The Warrior works the door until it has opened or shut, and gives the tick on which it did. */
function work(duel: Duel): number {
  const before = doorOf(duel.sim, 0)?.shut;
  duel.play([{ kind: 'interact', character: WARRIOR }]);
  for (let tick = 0; tick < 100; tick++) {
    duel.tick();
    if (doorOf(duel.sim, 0)?.shut !== before) return duel.sim.tick;
  }
  throw new Error('The door did not change');
}

const castsAs = (app: pc.AppBase, { centre, size }: Box): boolean =>
  castingBoxes(app).some((box) =>
    (['x', 'y', 'z'] as const).every(
      (axis) =>
        Math.abs(box.centre[axis] - centre[axis]) < 1e-5 &&
        Math.abs(box.size[axis] - size[axis]) < 1e-5,
    ),
  );

const doorway = (): RoomDoorway => {
  if (!DOORWAY) throw new Error('The room of the doors has no doorway');
  return DOORWAY;
};

describe('the leaves of a door', () => {
  it('stand for each doorway with a door, two of them, and for none without', () => {
    expect(DOORS.doorways.map(({ door }) => door)).toEqual(['shut', 'none']);
    const standings = leafStandings(DOORS.doorways);

    expect(standings.map(({ piece }) => piece)).toEqual(['door-leaf', 'door-leaf']);
  });

  it('fill its doorway when it is shut', () => {
    const { leaves } = built();
    const { centre, size } = doorway();
    const [near, far] = leaves.map(({ place }) => boundsOf(place));
    if (!near || !far) throw new Error('There are two leaves');

    expect(leaves.map(({ place }) => place.enabled)).toEqual([true, true]);
    // Along the doorway: from one end to the other, meeting in the middle.
    expect(near.low.z).toBeCloseTo(centre.z - size.z / 2, 5);
    expect(near.high.z).toBeCloseTo(centre.z, 5);
    expect(far.low.z).toBeCloseTo(centre.z, 5);
    expect(far.high.z).toBeCloseTo(centre.z + size.z / 2, 5);
    for (const { low, high } of [near, far]) {
      // As high as the box, or a hair under it, so that the head lies in no wall's top.
      expect(high.y).toBeLessThanOrEqual(centre.y + size.y / 2);
      expect(high.y).toBeGreaterThan(centre.y + size.y / 2 - 0.01);
      expect(low.y).toBeLessThanOrEqual(centre.y - size.y / 2);
      expect(low.y).toBeGreaterThan(centre.y - size.y / 2 - 0.01);
      // In the middle of the thickness of the wall, as thick as the model is.
      expect((low.x + high.x) / 2).toBeCloseTo(centre.x, 5);
      expect(high.x - low.x).toBeCloseTo(MODEL.size.z, 5);
    }
  });

  it('show their rings to each other', () => {
    const [near, far] = built().leaves.map(({ place }) => ringSide(place));

    expect(near?.z).toBeCloseTo(1, 5);
    expect(far?.z).toBeCloseTo(-1, 5);
  });

  it('lie within the walls beside it once open, and are not drawn', () => {
    const { duel, leaves, view } = built();
    work(duel);
    ticks(duel, SLIDE);
    view.follow(1);

    expect(leaves.map(({ place }) => place.enabled)).toEqual([false, false]);
    const { centre, size } = doorway();
    const walls = DOORS.boxes.filter((box) => box.stone === 'wall');
    for (const { place } of leaves) {
      const { low, high } = boundsOf(place);
      // Clear of the gap, but for nothing.
      const before = high.z <= centre.z - size.z / 2 + 1e-5;
      expect(before || low.z >= centre.z + size.z / 2 - 1e-5).toBe(true);
      const inWall = walls.some((wall) =>
        (['x', 'z'] as const).every(
          (axis) =>
            low[axis] >= wall.centre[axis] - wall.size[axis] / 2 - 0.06 &&
            high[axis] <= wall.centre[axis] + wall.size[axis] / 2 + 0.06,
        ),
      );
      expect(inWall).toBe(true);
    }
  });

  it('slide for the seconds of the feel, from the tick on which the door changed', () => {
    const { duel, view, leaves } = built();
    const changed = work(duel);
    const at = (tick: number, part: number): number | undefined => {
      ticks(duel, tick - duel.sim.tick);
      view.follow(part);
      return view.shown()[0]?.share;
    };
    const along = (): number => boundsOf(leaves[0]?.place as pc.Entity).high.z;
    const { centre, size } = doorway();

    expect(at(changed, 1)).toBe(0);
    expect(along()).toBeCloseTo(centre.z, 5);
    expect(at(changed + 8, 0.5)).toBeCloseTo(0.5, 9);
    // Half of its own length back.
    expect(along()).toBeCloseTo(centre.z - size.z / 4, 5);
    expect(at(changed + SLIDE, 1)).toBe(1);
    expect(along()).toBeCloseTo(centre.z - size.z / 2, 5);
  });

  it('slide back when it shuts', () => {
    const { duel, view, leaves } = built();
    work(duel);
    ticks(duel, 30);
    const changed = work(duel);

    view.follow(1);
    expect(view.shown()).toEqual([{ shut: true, share: 1 }]);
    expect(leaves[0]?.place.enabled).toBe(true);
    ticks(duel, changed + SLIDE - duel.sim.tick);
    view.follow(1);

    expect(view.shown()).toEqual([{ shut: true, share: 0 }]);
  });

  it('take a changed number of the feel at once', () => {
    const { duel, view, numbers } = built();
    const changed = work(duel);
    ticks(duel, changed + SLIDE - duel.sim.tick);
    view.follow(1);
    expect(view.shown()[0]?.share).toBe(1);

    numbers.slide = 0.5;
    view.follow(1);

    expect(view.shown()[0]?.share).toBe(0.5);
  });

  it('are at rest for a door that has stood since the start', () => {
    const shut = built();
    expect(shut.view.shown()).toEqual([{ shut: true, share: 0 }]);

    const open = built({
      ...DOORS,
      doorways: DOORS.doorways.map((one) => ({ ...one, door: 'open' as const })),
    });
    expect(open.view.shown()).toEqual([
      { shut: false, share: 1 },
      { shut: false, share: 1 },
    ]);
    expect(open.leaves.map(({ place }) => place.enabled)).toEqual([false, false, false, false]);
  });

  it('are shut at once in a new fight', () => {
    const { duel, view, app } = built();
    work(duel);
    view.follow(1);

    duel.restart();
    view.follow(1);

    expect(view.shown()).toEqual([{ shut: true, share: 0 }]);
    expect(castsAs(app, doorway())).toBe(true);
  });

  it('are written only when the share has changed', () => {
    const { duel, view, leaves } = built();
    const moved = vi.spyOn(leaves[0]?.place as pc.Entity, 'setLocalPosition');

    view.follow(0.5);
    ticks(duel, 5);
    view.follow(1);
    expect(moved).not.toHaveBeenCalled();

    work(duel);
    ticks(duel, 3);
    view.follow(1);
    view.follow(1);
    expect(moved).toHaveBeenCalledTimes(1);
  });

  // The same two boxes, one with its long side along x and one along z.
  it('are drawn for a door along z as for one along x, turned', () => {
    const middle = { x: 2, y: 1.35, z: 3 };
    const room = (along: 'x' | 'z'): Room => ({
      ...DOORS,
      doorways: [
        {
          centre: middle,
          size: along === 'x' ? { x: 2.1, y: 3.3, z: 0.3 } : { x: 0.3, y: 3.3, z: 2.1 },
          between: [0, 1],
          door: 'shut',
        },
      ],
    });
    const offsets = (along: 'x' | 'z') =>
      built(room(along)).leaves.map(({ place }) => {
        const { low, high } = boundsOf(place);
        const ring = ringSide(place);
        return {
          from: { x: low.x - middle.x, y: low.y, z: low.z - middle.z },
          to: { x: high.x - middle.x, y: high.y, z: high.z - middle.z },
          ring,
        };
      });
    const turned = offsets('x').map(({ from, to, ring }) => ({
      // A quarter turn that brings +x to +z, and so +z to -x.
      from: { x: -to.z, y: from.y, z: from.x },
      to: { x: -from.z, y: to.y, z: to.x },
      ring: { x: -ring.z, y: ring.y, z: ring.x },
    }));

    offsets('z').forEach((leaf, i) => {
      for (const part of ['from', 'to', 'ring'] as const) {
        for (const axis of ['x', 'y', 'z'] as const) {
          expect(leaf[part][axis], `${String(i)} ${part} ${axis}`).toBeCloseTo(
            turned[i]?.[part][axis] ?? NaN,
            5,
          );
        }
      }
    });
  });

  it('are stretched to a doorway that is longer and lower than the model', () => {
    const centre = { x: 0, y: 1.2, z: 0 };
    const size = { x: 3, y: 3, z: 0.3 };
    const { leaves } = built({
      ...DOORS,
      doorways: [{ centre, size, between: [0, 1], door: 'shut' }],
    });
    const [near, far] = leaves.map(({ place }) => boundsOf(place));

    expect(near?.low.x).toBeCloseTo(-1.5, 5);
    expect(far?.high.x).toBeCloseTo(1.5, 5);
    // And 5 mm down, as every leaf.
    expect(near?.low.y).toBeCloseTo(-0.305, 5);
    expect(near?.high.y).toBeCloseTo(2.695, 5);
  });
});

describe('the shadow of a door', () => {
  it('is a box of its doorway while it is shut, and none once it is open', () => {
    const { app, duel, view } = built();
    expect(castsAs(app, doorway())).toBe(true);
    // One proxy for the one door, and nothing for the doorway without one.
    expect(castingBoxes(app)).toHaveLength(1);

    const changed = work(duel);
    view.follow(1);

    // At once, while the leaves have not yet moved.
    expect(duel.sim.tick).toBe(changed);
    expect(view.shown()[0]?.share).toBe(0);
    expect(castingBoxes(app)).toEqual([]);

    ticks(duel, 30);
    work(duel);
    view.follow(1);
    expect(castsAs(app, doorway())).toBe(true);
  });

  it('is cast by a proxy of its own, which no mesh of the room holds', () => {
    const { app, duel, view, merge } = built(DOORS, undefined, boxesOf(DOORS, PIECES, BURNABLES));
    const all = castingBoxes(app).length;
    expect(all).toBeGreaterThan(1);
    for (const merged of [false, true]) {
      merge(merged);
      expect(castingBoxes(app)).toHaveLength(all);
    }

    work(duel);
    view.follow(1);

    // The one box that is gone is the door's.
    expect(castingBoxes(app)).toHaveLength(all - 1);
    expect(castsAs(app, doorway())).toBe(false);
  });
});

// A proxy casts by the faces that look away from the light: by itself, only by the far face of the
// box. Light from behind would then reach the floor and the wall between a leaf and the near face.
it('casts from the middle of its leaves, so that no light comes round one', () => {
  const { app } = built();
  const proxy = app.root.findByName('shadow proxy') as pc.Entity;
  const positions: number[] = [];
  proxy.render?.meshInstances[0]?.mesh?.getPositions(positions);
  const { size } = doorway();
  const away = [...new Set(positions.filter((_, i) => i % 3 === 0).map((x) => Math.abs(x)))];
  // Behind the thinnest plank of a leaf, on either side of the middle.
  const [core, face] = away.sort((a, b) => a - b);

  expect(face).toBeCloseTo(size.x / 2, 6);
  expect(core).toBeGreaterThan(0);
  expect(core).toBeLessThan(0.04);
});

describe('a door that hides', () => {
  it('is faded as a wall is, both leaves by the box of its doorway', () => {
    const { view, leaves } = built();
    const [thing, ...rest] = view.walls;

    expect(rest).toEqual([]);
    expect(thing?.boxes).toEqual([doorway()]);
    thing?.setOpacity(0.25);
    for (const { setOpacity } of leaves) expect(setOpacity).toHaveBeenLastCalledWith(0.25);
  });
});
