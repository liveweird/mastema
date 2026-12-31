import type { Room } from '@mastema/contracts';
import { handOf, secondsToTicks, webOf } from '@mastema/sim';
import { FakeWorld } from '@mastema/sim/testing';
import * as pc from 'playcanvas';
import { describe, expect, it, vi } from 'vitest';

import { CLASSES, DEFAULT_CLASS } from '../src/classes';
import { BURNABLES, entry, FEEL, PIECES, ROOMS } from '../src/content';
import { scripted, setupOfShot, SHOTS } from '../src/debug/shots';
import { createDuel, type Duel, withClass } from '../src/duel';
import { stepTo } from '../src/loop';
import type { FlameView } from '../src/render/flame-view';
import { blazeAt, createBlaze, type Fire, NEVER } from '../src/scene/blaze';
import { createThingWebView, hungOf, LEFT, thingWebStandings } from '../src/scene/thing-webs';
import { boxesOf } from '../src/world/pieces';
import { headlessApp } from './headless';

const ROOM = withClass(entry(ROOMS, 'web'), entry(CLASSES, DEFAULT_CLASS));
const boxes = boxesOf(ROOM, PIECES, BURNABLES);
/** The webs of the room, in its order: over the reliquary, the brazier and the torch on the wall. */
const [CHEST, BRAZIER, WALL] = [0, 1, 2];
const WARRIOR = 0;

function duelIn(room: Room): Duel {
  return createDuel({ room, seed: 1, world: new FakeWorld(boxesOf(room, PIECES, BURNABLES)) });
}

/** The duel of a shot of the room of the web, played to its tick. */
function played(name: 'web-over-things' | 'web-burning' | 'web-bared'): Duel {
  const shot = entry(SHOTS, name);
  const world = new FakeWorld(boxes);
  const duel = createDuel({ room: ROOM, seed: shot.seed, world, adapt: setupOfShot(shot) });
  stepTo(duel.sim, shot.tick, scripted(duel, shot));
  return duel;
}

function drawn(duel: Duel, room: Room = ROOM, numbers = { ...entry(FEEL, 'standard').web }) {
  const app = headlessApp();
  const pieces = thingWebStandings(room, boxes).map(() => ({
    place: new pc.Entity('web', app),
    setOpacity: vi.fn(),
  }));
  const view = createThingWebView(duel, room, boxes, pieces, numbers);
  view.follow(1);
  const piece = (i: number): pc.Entity => pieces[i]?.place ?? expect.fail();
  return { view, pieces, piece, numbers };
}

const size = (place: pc.Entity) => {
  const { x, y, z } = place.getLocalScale();
  return { width: x, height: y, depth: z };
};

const ticks = (duel: Duel, count: number): void => {
  for (let tick = 0; tick < count; tick++) duel.tick();
};

describe('the webs over things as they are hung', () => {
  it('are one piece for each, by what is under it', () => {
    const standings = thingWebStandings(ROOM, boxes);

    expect(standings.map(({ piece }) => piece)).toEqual(['web-chest', 'web-brazier', 'web-wall']);
    expect(standings[CHEST]?.position).toEqual(ROOM.treasures[0]?.position);
    // On the floor under the flame, and on the wall before the torch.
    expect(standings[BRAZIER]?.position).toEqual({ x: 5.2, y: 0, z: -2.2 });
    const torch = ROOM.lights[3]?.position ?? expect.fail();
    const wall = standings[WALL]?.position ?? expect.fail();
    expect(wall.x).toBe(torch.x);
    expect(wall.z).toBeGreaterThan(torch.z);
    expect(wall.z - torch.z).toBeLessThan(0.3);
  });

  it('are as their models while they are whole, and nothing burns', () => {
    const { view, piece } = drawn(played('web-over-things'));

    expect(view.shown()).toEqual([0, 1, 2].map(() => ({ whole: true, torn: 0 })));
    for (const i of [CHEST, BRAZIER, WALL]) {
      expect(size(piece(i))).toEqual({ width: 1, height: 1, depth: 1 });
    }
    expect(view.fires.map(({ since }) => since)).toEqual([NEVER, NEVER, NEVER]);
  });

  it('may never hide anybody, and are drawn in part as far as their room says', () => {
    const { view, pieces } = drawn(played('web-over-things'));

    expect(view.walls.map(({ mayHide }) => mayHide)).toEqual([false, false, false]);
    view.walls[BRAZIER]?.setOpacity(0.25);
    expect(pieces[BRAZIER]?.setOpacity).toHaveBeenLastCalledWith(0.25);
    expect(view.fires[BRAZIER]?.drawn).toBe(0.25);
  });
});

describe('a web over a thing that fire takes', () => {
  it('burns from the tick on which it went, and shrinks to next to nothing', () => {
    const duel = played('web-burning');
    const state = webOf(duel.sim, CHEST) ?? expect.fail();
    const { view, piece, numbers } = drawn(duel);

    expect(state).toMatchObject({ whole: false, burned: true });
    expect(view.fires[CHEST]?.since).toBe(state.since);
    expect(view.shown()[CHEST]?.torn).toBeGreaterThan(0);
    expect(view.shown()[CHEST]?.torn).toBeLessThan(1);

    ticks(duel, secondsToTicks(numbers.burns));
    view.follow(1);
    expect(view.shown()[CHEST]).toEqual({ whole: false, torn: 1 });
    expect(size(piece(CHEST)).height).toBeCloseTo(LEFT.tent.burned.height, 6);
    expect(size(piece(CHEST)).width).toBeCloseTo(LEFT.tent.burned.width, 6);
  });

  it('takes a changed number of the feel at once', () => {
    const duel = played('web-burning');
    const { view, numbers } = drawn(duel);
    const before = view.shown()[CHEST]?.torn ?? 0;

    numbers.burns *= 2;
    view.follow(1);

    expect(view.shown()[CHEST]?.torn).toBeCloseTo(before / 2, 9);
  });

  it('leaves less of itself than a cut does', () => {
    const { view, piece } = drawn(played('web-bared'));

    // The brazier's was burnt long ago, and the reliquary's was cut.
    expect(view.shown().map(({ whole }) => whole)).toEqual([false, false, true]);
    expect(size(piece(CHEST)).height).toBeCloseTo(LEFT.tent.cut.height, 1);
    expect(size(piece(BRAZIER)).height).toBeCloseTo(LEFT.tent.burned.height, 6);
    expect(view.fires[CHEST]?.since).toBe(NEVER);
    for (const kind of ['tent', 'wall'] as const) {
      expect(LEFT[kind].burned.height).toBeLessThan(LEFT[kind].cut.height);
      expect(LEFT[kind].burned.width).toBeLessThan(LEFT[kind].cut.width);
    }
  });

  it('is whole again in a new fight', () => {
    const duel = played('web-bared');
    const { view, piece } = drawn(duel);

    duel.restart();
    view.follow(1);

    expect(view.shown()).toEqual([0, 1, 2].map(() => ({ whole: true, torn: 0 })));
    expect(size(piece(BRAZIER))).toEqual({ width: 1, height: 1, depth: 1 });
    expect(view.fires.map(({ since }) => since)).toEqual([NEVER, NEVER, NEVER]);
  });
});

/**
 * The room of the web with the Warrior before the torch on the wall, a torch in his hand that does
 * not burn, and no other web.
 */
const AT_THE_WALL: Room = {
  ...ROOM,
  treasures: [],
  webs: [{ over: 'light', thing: 3 }],
  lights: ROOM.lights.map((light, i) => (i === 0 ? { ...light, lit: false } : light)),
  spawns: ROOM.spawns.map((spawn, i) =>
    i === WARRIOR ? { ...spawn, position: { x: 3.6, y: 0, z: -4.8 }, facing: 270 } : spawn,
  ),
};

describe('the web before a torch on a wall that runs along z, as in a vault', () => {
  it.each([
    ['the west', -7.5, 1],
    ['the east', 7.5, -1],
  ])('faces into the room from the wall in %s', (_where, x, out) => {
    // The low wall in the east, as high as the one in the west.
    const low = boxes.find(({ centre }) => centre.x === 7.9) ?? expect.fail();
    const east = { centre: { x: 7.9, y: 1.35, z: 0 }, size: { x: 0.3, y: 3.3, z: 12 } };
    const walls = [...boxes, { ...low, ...east }];
    const torch = { ...(ROOM.lights[3] ?? expect.fail()), position: { x, y: 1.7, z: 2 } };
    const room: Room = {
      ...ROOM,
      treasures: [],
      lights: [torch],
      webs: [{ over: 'light', thing: 0 }],
    };
    const hung = hungOf(room, walls, { over: 'light', thing: 0 });
    const place = new pc.Entity('web', headlessApp());
    const duel = { sim: duelIn({ ...AT_THE_WALL, webs: [{ over: 'light', thing: 3 }] }).sim };
    const view = createThingWebView(
      duel,
      room,
      walls,
      [{ place, setOpacity: vi.fn() }],
      entry(FEEL, 'standard').web,
    );
    view.follow(1);

    expect(hung.foot.z).toBe(2);
    // Before the torch, as seen from the room.
    expect((hung.foot.x - x) * out).toBeGreaterThan(0);
    expect((hung.foot.x - x) * out).toBeLessThan(0.3);
    // The model looks along +z, and out of the wall once it hangs.
    const looks = place.getWorldTransform().transformVector(new pc.Vec3(0, 0, 1));
    expect(looks.x).toBeCloseTo(out, 6);
    expect(looks.z).toBeCloseTo(0, 6);
    // The tongues lie across the wall, and a little out of it.
    for (const { at } of view.fires[0]?.tongues ?? expect.fail()) {
      expect(Math.abs(at.x)).toBeLessThan(0.1);
      expect(at.x * out).toBeGreaterThan(0);
    }
    expect(new Set(view.fires[0]?.tongues.map(({ at }) => at.z)).size).toBeGreaterThan(2);
  });
});

describe('the web before a torch on a wall, cut', () => {
  it('hangs on from its head, and lower than it was', () => {
    const duel = duelIn(AT_THE_WALL);
    expect(handOf(duel.sim, WARRIOR).work).toBe('strip');
    duel.play([{ kind: 'interact', character: WARRIOR }]);
    ticks(duel, 120);
    const { view, piece } = drawn(duel, AT_THE_WALL);
    const hung = thingWebStandings(AT_THE_WALL, boxes)[0]?.position ?? expect.fail();

    expect(view.shown()).toEqual([{ whole: false, torn: 1 }]);
    const { height } = size(piece(0));
    expect(height).toBeCloseTo(LEFT.wall.cut.height, 6);
    // Its head, 1.2 m over its foot while it was whole, has not moved.
    expect(piece(0).getLocalPosition().y + 1.2 * height).toBeCloseTo(hung.y + 1.2, 5);
  });
});

describe('the blaze of a web', () => {
  const fire = (): Fire => ({
    since: NEVER,
    drawn: 1,
    at: { x: 0, y: 0, z: 0 },
    tongues: [{ at: { x: 0, y: 0, z: 0 }, width: 0.3, height: 0.5, glow: 6 }],
  });
  const SECONDS = 0.6;
  const colour = new pc.Color(1, 0.5, 0.2);
  /** How bright each card is that the blaze of these adds on this tick. */
  const brightness = (fires: readonly Fire[], tick: number): number[] => {
    const add = vi.fn<FlameView['add']>();
    const flames = { add } as unknown as FlameView;
    createBlaze(fires, () => SECONDS, colour).add(flames, tick, 1);
    return add.mock.calls.map((call) => call.at(-1) as number);
  };

  it('is up at once and then dies down, and is nothing before and after', () => {
    expect(blazeAt(-0.1)).toBe(0);
    expect(blazeAt(0)).toBe(0);
    expect(blazeAt(0.15)).toBe(1);
    expect(blazeAt(0.6)).toBeLessThan(blazeAt(0.3));
    expect(blazeAt(1)).toBe(0);
  });

  it('adds cards for what burns, for its seconds, as far as it is drawn', () => {
    const [burning, idle] = [fire(), fire()];
    burning.since = 100;

    expect(createBlaze([burning, idle], () => SECONDS, colour).most).toBe(2);
    expect(brightness([burning, idle], 100)).toEqual([]);
    const [bright = 0, ...rest] = brightness([burning, idle], 110);
    expect(rest).toEqual([]);
    expect(bright).toBeGreaterThan(0);
    expect(brightness([burning, idle], 101 + secondsToTicks(SECONDS))).toEqual([]);

    burning.drawn = 0.5;
    expect(brightness([burning], 110)).toEqual([bright / 2]);
    burning.drawn = 0;
    expect(brightness([burning], 110)).toEqual([]);
  });
});

describe('a web over a thing as another than the run reads it', () => {
  it('is drawn anew as one that was cut is read as burnt', () => {
    const app = headlessApp();
    const pieces = thingWebStandings(ROOM, boxes).map(() => ({
      place: new pc.Entity('web', app),
      setOpacity: vi.fn(),
    }));
    let burned = false;
    const view = createThingWebView(
      duelIn(ROOM),
      ROOM,
      boxes,
      pieces,
      entry(FEEL, 'standard').web,
      (_, __, out) => {
        return Object.assign(out ?? { whole: false, since: 0, burned: false }, {
          whole: false,
          since: -1000,
          burned,
        });
      },
    );
    view.follow(1);
    expect(size(pieces[CHEST]?.place ?? expect.fail()).height).toBeCloseTo(LEFT.tent.cut.height, 6);

    burned = true;
    view.follow(1);

    expect(size(pieces[CHEST]?.place ?? expect.fail()).height).toBeCloseTo(
      LEFT.tent.burned.height,
      6,
    );
  });
});
