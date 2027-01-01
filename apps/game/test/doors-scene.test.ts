import type { Room, RoomDoorway } from '@mastema/contracts';
import {
  type Box,
  burnableOf,
  type Command,
  doorOf,
  type Point,
  secondsToTicks,
} from '@mastema/sim';
import { FakeWorld } from '@mastema/sim/testing';
import * as pc from 'playcanvas';
import { describe, expect, it, vi } from 'vitest';

import { BURNABLES, entry, FEEL, PIECES, ROOMS } from '../src/content';
import { createDuel, type Duel } from '../src/duel';
import { catchUp } from '../src/save/catch-up';
import { createDoorView, type DoorLeaf, leafStandings } from '../src/scene/doors';
import { fireOnDoor } from '../src/scene/light-looks';
import { lentStands } from '../src/scene/lights';
import { addShadowProxies, castingBoxes, LIT_LAYERS } from '../src/scene/shadow-proxies';
import { boxesOf, type SolidBox } from '../src/world/pieces';
import { headlessApp } from './headless';
import { withoutBrains } from './rooms';

const DOORS = withoutBrains(entry(ROOMS, 'doors'));
/** The doorway of the room that has a door. */
const [DOORWAY] = DOORS.doorways;
const WARRIOR = 0;
/** The place of the second of the room's two, the goblin's. */
const ROGUE = 1;
/** The box of the model of a leaf. */
const MODEL = entry(PIECES, 'door-leaf').boxes[0] as Box;
/** 0.25 s. */
const SLIDE = 15;

function built(
  room: Room = DOORS,
  numbers = { ...entry(FEEL, 'standard').door },
  solid: readonly SolidBox[] = [],
  fire?: Parameters<typeof createDoorView>[5],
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
    const mesh = { setParameter: vi.fn() };
    const surface = { whole: { diffuse: new pc.Color(1, 1, 1) } };
    return {
      place,
      setOpacity: vi.fn(),
      parts: [{ mesh, surface }] as unknown as NonNullable<DoorLeaf['parts']>,
      mesh,
    };
  });
  const view = createDoorView(app, duel, room.doorways, leaves, numbers, fire);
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

const AIM: Command = { kind: 'aim', character: WARRIOR, x: 0.1, z: -3 };
const GUARD: Command = { kind: 'guard', character: WARRIOR, up: true };
const LASTS = secondsToTicks(entry(BURNABLES, 'door').lasts);

/** The door with its flames and embers, as the lights ask for them at this tick. */
function burning(room: Room = DOORS) {
  const rig = built(room);
  const { duel, view } = rig;
  const flames = { add: vi.fn() };
  const specks = { add: vi.fn() };
  const draw = (): void => {
    view.follow(1);
    view.add(flames as never, specks as never, duel.sim.tick, 1);
  };
  /** The Warrior holds his torch to the door with his guard up, until it burns. */
  const light = (): void => {
    duel.play([AIM, GUARD]);
    duel.tick();
    duel.play([{ kind: 'interact', character: WARRIOR }]);
    for (let i = 0; i < 200; i++) {
      duel.tick();
      if (burnableOf(duel.sim, 0)?.stage === 'burning') return;
    }
    throw new Error('The door did not catch');
  };
  /** The last numbers that a mesh of a leaf was given under this name. */
  const given = (name: string, leaf = 0): number[] => {
    const calls = rig.leaves[leaf]?.mesh.setParameter.mock.calls ?? [];
    const last = calls.findLast(([of]) => of === name);
    return [...((last?.[1] ?? []) as Float32Array)];
  };
  return { ...rig, flames, specks, draw, light, given };
}

/** With a pyre by the near face of the door, on the side of the Warrior. */
const BY_A_PYRE: Room = {
  ...DOORS,
  lights: DOORS.lights.map((light, i) =>
    i === 1 ? { ...light, source: 'pyre', position: { x: 1.1, y: 1.3, z: -3.5 } } : light,
  ),
};

/** The door by the pyre, warm, with the switch `char` off, and its embers as they are asked for. */
function warm() {
  const numbers = entry(FEEL, 'standard').burnable;
  const rig = built(BY_A_PYRE, undefined, [], { numbers, spreads: () => false });
  const { duel, view } = rig;
  const specks = { add: vi.fn() };
  const run = (ticks: number): void => {
    for (let i = 0; i < ticks; i++) duel.tick();
    specks.add.mockClear();
    view.follow(1);
    view.add(null, specks as never, duel.sim.tick, 1);
  };
  run(90);
  return { ...rig, specks, run };
}

describe('a door that warms', () => {
  it('smoulders at itself, whether or not its patch spreads', () => {
    const { specks } = warm();
    const { centre, size } = doorway();

    expect(specks.add).toHaveBeenCalled();
    for (const [x, , z] of specks.add.mock.calls as [number, number, number][]) {
      expect(Math.abs(x - centre.x)).toBeLessThan(1);
      expect(Math.abs(z - centre.z)).toBeLessThan(size.z);
    }
  });

  it('smoulders no more once it is opened', () => {
    const { duel, specks, run } = warm();

    duel.play([AIM, { kind: 'interact', character: WARRIOR }]);
    run(45);

    expect(doorOf(duel.sim, 0)?.shut).toBe(false);
    expect(burnableOf(duel.sim, 0)?.warmth).toBeGreaterThan(0);
    expect(specks.add).not.toHaveBeenCalled();
  });
});

describe('a door that burns', () => {
  it('casts no shadow while it does, and is no other door until it catches', () => {
    const { app, view, light, draw, flames } = burning();
    draw();
    expect(castsAs(app, doorway())).toBe(true);
    expect(view.shown()).toStrictEqual([{ shut: true, share: 0 }]);
    expect(flames.add).not.toHaveBeenCalled();

    light();
    draw();

    expect(castsAs(app, doorway())).toBe(false);
    expect(view.shown()[0]).toMatchObject({ shut: true, share: 0 });
  });

  it('stands in flames along both its faces, and throws up embers', () => {
    const { duel, view, light, draw, flames, specks } = burning();
    light();
    for (let i = 0; i < 60; i++) duel.tick();
    flames.add.mockClear();
    draw();

    const { centre, size } = doorway();
    const places = flames.add.mock.calls.map(
      ([tongue, flame]) => (flame as Point).x + (tongue as { at: Point }).at.x,
    );
    expect(places.length).toBe(view.most);
    expect(places.some((x) => x < centre.x - 0.1)).toBe(true);
    expect(places.some((x) => x > centre.x + 0.1)).toBe(true);
    // None farther from its face than a hand reaches in.
    for (const x of places) expect(Math.abs(x - centre.x)).toBeLessThan(size.x / 2 + 0.25);
    expect(view.shown()[0]?.fire).toMatchObject({ stage: 'burning', flames: view.most });
    expect(specks.add).toHaveBeenCalled();
    expect(view.specks).toBeGreaterThan(0);
  });

  it('turns black as it burns, and its leaves are left as stumps once it is burnt', () => {
    const { app, duel, view, leaves, light, draw, given, flames } = burning();
    draw();
    expect(given('material_diffuse')).toEqual([1, 1, 1]);
    light();
    for (let i = 0; i < 400; i++) duel.tick();
    draw();
    const black = entry(FEEL, 'standard').burnable.charred;
    given('material_diffuse').forEach((part, i) => {
      expect(part).toBeCloseTo(black[i] ?? NaN, 5);
    });

    for (let i = 0; i < LASTS; i++) duel.tick();
    flames.add.mockClear();
    draw();

    expect(doorOf(duel.sim, 0)).toMatchObject({ shut: false, burned: true });
    expect(view.shown()[0]).toMatchObject({ shut: false, share: 0.85 });
    expect(view.shown()[0]?.fire).toMatchObject({ stage: 'burnt', charred: 1, flames: 0 });
    expect(flames.add).not.toHaveBeenCalled();
    expect(castingBoxes(app)).toEqual([]);
    const { centre, size } = doorway();
    const [near, far] = leaves.map(({ place }) => boundsOf(place));
    expect(leaves.map(({ place }) => place.enabled)).toEqual([true, true]);
    // A stump at each jamb, and all between is open.
    expect(near?.high.z).toBeCloseTo(centre.z - size.z / 2 + size.z * 0.075, 5);
    expect(far?.low.z).toBeCloseTo(centre.z + size.z / 2 - size.z * 0.075, 5);
  });

  it('is drawn the same after a run is taken up again, and whole after a restart', async () => {
    const saved = burning();
    saved.light();
    for (let i = 0; i < 100; i++) saved.duel.tick();
    const late = burning();

    const wrong = await catchUp({
      duel: late.duel,
      recording: saved.duel.recording(),
      now: () => 0,
      breathe: () => Promise.resolve(),
      progress: () => undefined,
    });
    saved.draw();
    late.draw();

    expect(wrong).toBeNull();
    expect(saved.flames.add).toHaveBeenCalled();
    expect(late.view.shown()).toStrictEqual(saved.view.shown());
    expect(late.flames.add.mock.calls).toStrictEqual(saved.flames.add.mock.calls);

    saved.duel.restart();
    saved.draw();

    expect(saved.view.shown()).toStrictEqual([{ shut: true, share: 0 }]);
    expect(saved.given('material_diffuse')).toEqual([1, 1, 1]);
  });

  it('is put out by Snuff as a charred door, shut, that casts its shadow until it burns again', () => {
    // A Rogue in the goblin's place, on the Warrior's side of the door.
    const room: Room = {
      ...DOORS,
      spawns: DOORS.spawns.map((spawn, i) =>
        i === ROGUE ? { ...spawn, character: 'rogue', position: { x: 3, y: 0, z: -3 } } : spawn,
      ),
    };
    const { app, duel, view, light, draw, flames } = burning(room);
    light();
    for (let i = 0; i < 200; i++) duel.tick();
    const { flame } = burnableOf(duel.sim, 0) ?? expect.fail();

    duel.play([{ kind: 'aim', character: ROGUE, x: flame.x, z: flame.z }]);
    duel.tick();
    duel.play([{ kind: 'use', character: ROGUE, skill: 'snuff' }]);
    for (let i = 0; i < 90; i++) duel.tick();
    flames.add.mockClear();
    draw();

    expect(view.shown()[0]).toMatchObject({ shut: true, share: 0, fire: { stage: 'whole' } });
    expect(view.shown()[0]?.fire?.charred).toBeGreaterThan(0);
    expect(flames.add).not.toHaveBeenCalled();
    expect(castsAs(app, doorway())).toBe(true);

    light();
    draw();

    expect(castsAs(app, doorway())).toBe(false);
    expect(flames.add).toHaveBeenCalled();
  });

  it('lends a light that the cut takes to lie over the floor of its doorway', () => {
    const { duel, light } = burning();
    light();
    const { light: lent, flame } = burnableOf(duel.sim, 0) ?? expect.fail();
    const { centre, size } = doorway();
    const under = { x: 0, y: 0, z: 0 };

    expect(lentStands(lent, DOORS)(duel.sim, under)).toBe('lies');
    expect(under).toEqual({ x: flame.x, y: centre.y - size.y / 2, z: flame.z });
  });

  it('draws nothing of its fire while all of it is cut', () => {
    const { view, light, draw, flames } = burning();
    light();
    const [thing] = view.walls;
    expect(view.drawnThing(0)).toBe(true);

    thing?.setOpacity(0);
    flames.add.mockClear();
    draw();

    expect(view.drawnThing(0)).toBe(false);
    expect(flames.add).not.toHaveBeenCalled();
  });

  it('chars from the side of the fire while it warms', () => {
    const { duel, view, leaves } = built(BY_A_PYRE);
    for (let i = 0; i < 90; i++) duel.tick();
    view.follow(1);
    view.add(null, null, duel.sim.tick, 1);

    const calls = leaves[0]?.mesh.setParameter.mock.calls ?? [];
    const [x = 0, , , far = 0] = [...(calls.findLast(([of]) => of === 'charAt')?.[1] as number[])];
    expect(x).toBeGreaterThan(doorway().centre.x);
    expect(far).toBeGreaterThan(0.2);
    expect(view.shown()[0]?.fire).toMatchObject({ stage: 'whole' });
    expect(view.shown()[0]?.fire?.glow).toBeGreaterThan(0);
  });
});

it('stands the flames of a door on its floor, whichever way it runs', () => {
  for (const along of ['x', 'z'] as const) {
    const size = along === 'x' ? { x: 2, y: 2.95, z: 0.3 } : { x: 0.3, y: 2.95, z: 2 };
    const box = { centre: { x: 0, y: 1.175, z: 0 }, size };
    const { tongues, embers } = fireOnDoor(box, box.centre, 0, []);
    const across = along === 'x' ? 'z' : 'x';

    for (const { at, height } of tongues) expect(at.y - height / 2).toBeGreaterThan(-1.3);
    expect(Math.min(...tongues.map(({ at, height }) => at.y - height / 2))).toBeCloseTo(-1.175, 5);
    for (const side of [-1, 1]) {
      const here = tongues.filter(({ at }) => Math.sign(at[across]) === side);
      expect(here).toHaveLength(tongues.length / 2);
      // Spread along the door, and none past its ends.
      const places = here.map(({ at }) => at[along]);
      expect(Math.max(...places) - Math.min(...places)).toBeGreaterThan(1);
      for (const place of places) expect(Math.abs(place)).toBeLessThan(1);
    }
    expect(embers.space.from).toBeCloseTo(-1.175, 5);
  }
});
