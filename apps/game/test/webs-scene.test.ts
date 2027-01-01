import type { Room } from '@mastema/contracts';
import { type Box, doorOf, type Point } from '@mastema/sim';
import { FakeWorld } from '@mastema/sim/testing';
import * as pc from 'playcanvas';
import { describe, expect, it, vi } from 'vitest';

import { BURNABLES, entry, FEEL, PIECES, ROOMS } from '../src/content';
import { createDuel, type Duel } from '../src/duel';
import { NEVER } from '../src/scene/blaze';
import { leafStandings } from '../src/scene/doors';
import { addShadowProxies, castingBoxes, LIT_LAYERS } from '../src/scene/shadow-proxies';
import { createWebView, TATTER, webStandings } from '../src/scene/webs';
import { boxesOf } from '../src/world/pieces';
import { headlessApp } from './headless';
import { withoutBrains } from './rooms';

const WEB = withoutBrains(entry(ROOMS, 'web'));
/** The same, with a torch in his hand that does not burn: he cuts. */
const UNLIT: Room = {
  ...WEB,
  lights: WEB.lights.map((light, i) => (i === 0 ? { ...light, lit: false } : light)),
};
/** The doorway of the room that has the web. */
const [DOORWAY] = WEB.doorways;
const WARRIOR = 0;
/** 0.3 s. */
const FALLS = 18;
/** 0.6 s. */
const BURNS = 36;
/** The corners of the model of a half that the picture goes by: at the jamb and at the middle. */
const OUTER = -0.525;
const INNER = 0.525;

function built(room: Room = WEB, numbers = { ...entry(FEEL, 'standard').web }) {
  const app = headlessApp();
  addShadowProxies(app, [], room.areas);
  const lamp = new pc.Entity();
  lamp.addComponent('light', { type: 'omni', layers: LIT_LAYERS });
  app.root.addChild(lamp);
  const duel = createDuel({
    room,
    seed: 1,
    world: new FakeWorld(boxesOf(room, PIECES, BURNABLES)),
  });
  const halves = webStandings(room.doorways).map(() => {
    const place = new pc.Entity();
    app.root.addChild(place);
    return { place, setOpacity: vi.fn() };
  });
  const view = createWebView(app, duel, room.doorways, halves, numbers);
  view.follow(1);
  return { app, duel, halves, view, numbers };
}

/** Where a point of the model of a half has been put. */
function at(place: pc.Entity, x: number, y: number, z = 0): Point {
  const out = place.getWorldTransform().transformPoint(new pc.Vec3(x, y, z), new pc.Vec3());
  return { x: out.x, y: out.y, z: out.z };
}

const ticks = (duel: Duel, count: number): void => {
  for (let tick = 0; tick < count; tick++) duel.tick();
};

/** The Warrior works at the web with what is in his hand, and the tick on which it went. */
function work(duel: Duel): number {
  duel.play([{ kind: 'interact', character: WARRIOR }]);
  for (let tick = 0; tick < 100; tick++) {
    duel.tick();
    if (doorOf(duel.sim, 0)?.shut === false) return duel.sim.tick;
  }
  throw new Error('The web is still there');
}

/** He cuts it: the torch of `UNLIT` does not burn. */
const cut = work;
/** He sets the torch of `WEB` to it. */
const burn = work;

const castsAs = (app: pc.AppBase, { centre, size }: Box): boolean =>
  castingBoxes(app).some((box) =>
    (['x', 'y', 'z'] as const).every(
      (axis) =>
        Math.abs(box.centre[axis] - centre[axis]) < 1e-5 &&
        Math.abs(box.size[axis] - size[axis]) < 1e-5,
    ),
  );

const doorway = () => {
  if (!DOORWAY) throw new Error('The room of the web has no doorway');
  return DOORWAY;
};

const [LOWER, UPPER] = [0, 1];
const half = (halves: ReturnType<typeof built>['halves'], i: number): pc.Entity => {
  const found = halves[i];
  if (!found) throw new Error('There are two halves');
  return found.place;
};

describe('the halves of a web', () => {
  it('stand for each doorway with a web, two of them, and for no other', () => {
    expect(WEB.doorways.map(({ door }) => door)).toEqual(['web', 'none']);

    expect(webStandings(WEB.doorways).map(({ piece }) => piece)).toEqual(['web-half', 'web-half']);
    // A web has no leaves, and a door no halves.
    expect(leafStandings(WEB.doorways)).toEqual([]);
    expect(webStandings(entry(ROOMS, 'doors').doorways)).toEqual([]);
  });

  it('fill its doorway from jamb to jamb while it is whole, meeting in the middle', () => {
    const { halves, view } = built();
    const { centre, size } = doorway();
    const floor = centre.y - size.y / 2 + 0.3;

    expect(view.shown()).toEqual([{ whole: true, torn: 0 }]);
    for (const [i, side] of [
      [LOWER, -1],
      [UPPER, 1],
    ] as const) {
      const place = half(halves, i);
      const jamb = at(place, OUTER, 3);
      const middle = at(place, INNER, 0);
      expect(jamb.z).toBeCloseTo(centre.z + (side * size.z) / 2, 5);
      expect(middle.z).toBeCloseTo(centre.z, 5);
      expect(jamb.x).toBeCloseTo(centre.x, 5);
      expect(jamb.y).toBeCloseTo(floor + 3, 5);
      expect(middle.y).toBeCloseTo(floor, 5);
    }
  });

  it('tear apart from the middle for the seconds of the feel, from the tick of the cut', () => {
    const { duel, halves, view } = built(UNLIT);
    const { centre } = doorway();
    const cutOn = cut(duel);
    const inner = () => [LOWER, UPPER].map((i) => at(half(halves, i), INNER, 3).z - centre.z);

    view.follow(1);
    expect(view.shown()).toEqual([{ whole: false, torn: 0 }]);
    const [meetsAt] = inner();
    expect(meetsAt).toBeCloseTo(0, 5);

    ticks(duel, cutOn + FALLS / 2 - duel.sim.tick);
    view.follow(1);
    expect(view.shown()[0]?.torn).toBeCloseTo(0.5, 9);
    const [lower = 0, upper = 0] = inner();
    expect(lower).toBeLessThan(-0.3);
    expect(upper).toBeGreaterThan(0.3);

    ticks(duel, FALLS / 2);
    view.follow(1);
    expect(view.shown()[0]?.torn).toBe(1);
  });

  it('burn away to short stubs at the head of the jambs, by the seconds of the feel', () => {
    const { duel, halves, view } = built();
    const { centre, size } = doorway();
    const floor = centre.y - size.y / 2 + 0.3;
    const burnt = burn(duel);
    const [fire] = view.fires;

    ticks(duel, burnt + BURNS / 2 - duel.sim.tick);
    view.follow(1);
    expect(fire?.since).toBe(doorOf(duel.sim, 0)?.since);
    expect(view.shown()[0]?.torn).toBeCloseTo(0.5, 1);

    ticks(duel, BURNS);
    view.follow(1);
    expect(view.shown()).toEqual([{ whole: false, torn: 1 }]);
    for (const i of [LOWER, UPPER]) {
      const corner = at(half(halves, i), OUTER, 3);
      // Narrower and far shorter than a tatter.
      expect(Math.abs(at(half(halves, i), INNER, 3).z - corner.z)).toBeLessThan(
        (size.z / 2) * TATTER,
      );
      expect(at(half(halves, i), OUTER, 0).y).toBeGreaterThan(floor + 2.4);
    }
  });

  it('have nothing that burns where they were cut', () => {
    const { duel, view } = built(UNLIT);
    expect(view.fires.map(({ since }) => since)).toEqual([NEVER]);

    cut(duel);
    view.follow(1);

    expect(view.fires.map(({ since }) => since)).toEqual([NEVER]);
  });

  it('stay as tatters that hang at the jambs, clear of the floor', () => {
    const { duel, halves, view } = built(UNLIT);
    const { centre, size } = doorway();
    const floor = centre.y - size.y / 2 + 0.3;
    const cutOn = cut(duel);
    ticks(duel, cutOn + 600 - duel.sim.tick);
    view.follow(1);

    expect(view.shown()).toEqual([{ whole: false, torn: 1 }]);
    for (const [i, side] of [
      [LOWER, -1],
      [UPPER, 1],
    ] as const) {
      const place = half(halves, i);
      expect(place.enabled).toBe(true);
      // Its upper corner stays at the head of its jamb.
      const corner = at(place, OUTER, 3);
      expect(corner.z).toBeCloseTo(centre.z + (side * size.z) / 2, 5);
      expect(corner.y).toBeCloseTo(floor + 3, 5);
      // Narrow, short of the floor, and its foot swung into the opening.
      const inner = at(place, INNER, 3);
      expect(Math.abs(inner.z - corner.z)).toBeCloseTo((size.z / 2) * TATTER, 2);
      const hangs = at(place, OUTER, 0);
      expect(hangs.y).toBeGreaterThan(floor + 0.3);
      expect((hangs.z - corner.z) * side).toBeLessThan(-0.05);
      // Bunched, but within its wall.
      expect(Math.abs(at(place, 0, 1, 0.1).x - centre.x)).toBeLessThan(size.x / 2);
    }
    // The two are no mirror image of one another.
    expect(at(half(halves, LOWER), OUTER, 0).y).not.toBeCloseTo(
      at(half(halves, UPPER), OUTER, 0).y,
      1,
    );
  });

  it('are in tatters at once in a run that comes to them long after the cut', () => {
    const made = built(UNLIT);
    cut(made.duel);
    ticks(made.duel, 100);
    const halves = webStandings(WEB.doorways).map(() => {
      const place = new pc.Entity();
      made.app.root.addChild(place);
      return { place, setOpacity: vi.fn() };
    });

    const view = createWebView(made.app, made.duel, WEB.doorways, halves, made.numbers);
    view.follow(1);

    expect(view.shown()).toEqual([{ whole: false, torn: 1 }]);
  });

  it('are whole at once in a new fight', () => {
    const { duel, view, halves } = built(UNLIT);
    cut(duel);
    ticks(duel, FALLS);
    view.follow(1);

    duel.restart();
    view.follow(1);

    expect(view.shown()).toEqual([{ whole: true, torn: 0 }]);
    expect(at(half(halves, LOWER), INNER, 0).z).toBeCloseTo(doorway().centre.z, 5);
  });

  it('take a changed number of the feel at once', () => {
    const { duel, view, numbers } = built(UNLIT);
    const cutOn = cut(duel);
    ticks(duel, cutOn + FALLS - duel.sim.tick);
    view.follow(1);
    expect(view.shown()[0]?.torn).toBe(1);

    numbers.falls = 0.6;
    view.follow(1);

    expect(view.shown()[0]?.torn).toBe(0.5);
  });

  it('are written only when the tear has changed', () => {
    const { duel, view, halves } = built(UNLIT);
    const moved = vi.spyOn(half(halves, LOWER), 'setLocalPosition');

    ticks(duel, 5);
    view.follow(0.5);
    expect(moved).not.toHaveBeenCalled();

    cut(duel);
    ticks(duel, 3);
    view.follow(1);
    view.follow(1);
    expect(moved).toHaveBeenCalledTimes(1);
  });

  // The same web along x and along z.
  it('are drawn for a doorway along x as for one along z, turned', () => {
    const middle = { x: 2, y: 1.35, z: 3 };
    const room = (along: 'x' | 'z'): Room => ({
      ...WEB,
      doorways: [
        {
          centre: middle,
          size: along === 'x' ? { x: 2.1, y: 3.3, z: 0.3 } : { x: 0.3, y: 3.3, z: 2.1 },
          between: [0, 1],
          door: 'web',
        },
      ],
    });
    for (const along of ['x', 'z'] as const) {
      const { halves } = built(room(along));
      expect(at(half(halves, LOWER), OUTER, 3)[along]).toBeCloseTo(middle[along] - 1.05, 5);
      expect(at(half(halves, UPPER), OUTER, 3)[along]).toBeCloseTo(middle[along] + 1.05, 5);
      expect(at(half(halves, LOWER), INNER, 3)[along]).toBeCloseTo(middle[along], 5);
      expect(at(half(halves, UPPER), INNER, 3)[along]).toBeCloseTo(middle[along], 5);
    }
  });
});

describe('the shadow of a web', () => {
  it('is that of a shut door while it is whole, and none once it is cut', () => {
    const { app, duel, view } = built(UNLIT);
    expect(castsAs(app, doorway())).toBe(true);
    expect(castingBoxes(app)).toHaveLength(1);

    cut(duel);
    view.follow(1);

    // At once, while the halves have not yet moved.
    expect(view.shown()[0]?.torn).toBe(0);
    expect(castingBoxes(app)).toEqual([]);
    duel.restart();
    view.follow(1);
    expect(castsAs(app, doorway())).toBe(true);
  });
});

describe('a web that hides', () => {
  it('is faded as a wall is, both halves by the box of its doorway', () => {
    const { view, halves } = built();
    const [thing, ...rest] = view.walls;

    expect(rest).toEqual([]);
    expect(thing?.boxes).toEqual([doorway()]);
    thing?.setOpacity(0.25);
    for (const { setOpacity } of halves) expect(setOpacity).toHaveBeenLastCalledWith(0.25);
  });

  it('can be read by one who stands before it, as a door', () => {
    const [thing] = built().view.walls;

    expect(thing?.before?.({ x: 1.4, y: 0.9, z: -3, radius: 0.4, feet: 0 })).toBe(true);
    expect(thing?.before?.({ x: 5, y: 0.9, z: -3, radius: 0.4, feet: 0 })).toBe(false);
  });
});

// The model browser shows a web in any state, one after another (src/models/states.ts).
describe('the webs as another than the run reads them', () => {
  it('are drawn anew as one that was cut is read as burnt', () => {
    const room = WEB;
    const app = headlessApp();
    addShadowProxies(app, [], room.areas);
    const duel = createDuel({
      room,
      seed: 1,
      world: new FakeWorld(boxesOf(room, PIECES, BURNABLES)),
    });
    const halves = webStandings(room.doorways).map(() => {
      const place = new pc.Entity();
      app.root.addChild(place);
      return { place, setOpacity: vi.fn() };
    });
    let burned = false;
    const view = createWebView(
      app,
      duel,
      room.doorways,
      halves,
      entry(FEEL, 'standard').web,
      (_, __, out) => {
        return Object.assign(
          out ?? { shut: false, since: 0, web: true, burned: false, thing: -1 },
          {
            shut: false,
            since: -1000,
            web: true,
            burned,
          },
        );
      },
    );
    view.follow(1);
    const cutTo = half(halves, LOWER).getLocalScale().y;

    burned = true;
    view.follow(1);

    expect(half(halves, LOWER).getLocalScale().y).toBeLessThan(cutTo / 2);
  });
});
