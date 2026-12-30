// What is no thing of a room and lies on a floor that is cut goes with that floor (render/loose.ts,
// ADR 0012).
import type { RoomArea, RoomDoorway } from '@mastema/contracts';
import type { Box, Point, Sim } from '@mastema/sim';
import { describe, expect, it, vi } from 'vitest';

import { entry, FEEL } from '../src/content';
import { createCut, createPlacing, type Thing } from '../src/render/cut';
import { createLooseFade, type Loose, type Lying } from '../src/render/loose';

const NUMBERS = entry(FEEL, 'standard').view;
const FAINT = NUMBERS.wallFade.opacity;

/** A box from one corner to the other. */
function box(from: readonly [number, number, number], to: readonly [number, number, number]): Box {
  const [x, y, z] = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2, (from[2] + to[2]) / 2];
  return {
    centre: { x, y, z },
    size: { x: to[0] - from[0], y: to[1] - from[1], z: to[2] - from[2] },
  };
}

/** His area and the one towards +x, 8 by 8 m and two storeys. */
const AREAS: readonly RoomArea[] = [box([-4, -0.3, -4], [4, 6, 4]), box([4, -0.3, -4], [12, 6, 4])];
const [MINE, PLUS_X] = [0, 1];

/** The floor, a gallery along −x in his area, and a floor of a storey in the other. */
const SOLID = [
  box([-4, -0.3, -4], [12, 0, 4]),
  box([-4, 2.6, -4], [-1, 3, 4]),
  box([6, 2.6, -1], [8, 3, 1]),
];
const GALLERY: Thing = {
  boxes: [box([-4, 2.6, -4], [-1, 3, 4])],
  floor: 3,
  area: MINE,
  door: false,
  setOpacity: () => undefined,
};

const HALL: Point = { x: 2, y: 0, z: 0 };
const UNDER: Point = { x: -2, y: 0, z: 0 };
const ON_THE_GALLERY: Point = { x: -2.5, y: 3, z: 1 };
const ON_THE_FLOOR: Point = { x: 1, y: 0, z: 1 };
/** On the storey of the other area. */
const OVER_THERE: Point = { x: 7, y: 3, z: 0 };

/** A thing that lies where it is told to, and notes what it is drawn at. */
function loose(at: Point = ON_THE_GALLERY) {
  const drawn: number[] = [];
  const it = {
    at,
    is: 'lies' as Lying,
    size: { x: 0.3, y: 0.3, z: 0.3 },
    where: (_: Sim, under: { x: number; y: number; z: number }): Lying => {
      Object.assign(under, it.at);
      return it.is;
    },
    setOpacity: (share: number): void => void drawn.push(share),
    last: (): number => drawn.at(-1) ?? 1,
  };
  return it;
}

/** A source of a list, which gives the same one each time, as a view does. */
const listOf =
  (...all: Loose[]): (() => readonly Loose[]) =>
  () =>
    all;

/** The fades of these, with the player at `him`, which the test moves. */
function fades(sources: readonly (() => readonly Loose[])[], him: Point = UNDER) {
  const cut = createCut([GALLERY], AREAS, [], NUMBERS);
  const place = vi.fn(createPlacing(AREAS, SOLID));
  const state = { him, on: true };
  const fade = createLooseFade(sources, {
    place,
    cut,
    numbers: NUMBERS.wallFade,
    isOn: () => state.on,
  });
  /** So many ticks of the run, each drawn. */
  const run = (ticks = 1): void => {
    for (let tick = 0; tick < ticks; tick++) {
      cut(state.him);
      fade.step(undefined as never);
      fade.draw(1);
    }
  };
  return { fade, run, state, place };
}

describe('the share of what is no thing of the room', () => {
  const lying = (floor: number, area: number, at: Point) => ({
    boxes: [{ centre: at, size: { x: 0.3, y: 0.3, z: 0.3 } }],
    floor,
    area,
    door: false,
  });

  it('is that of a thing in its place', () => {
    const cut = createCut([GALLERY], AREAS, [], NUMBERS);
    const onIt = lying(3, MINE, ON_THE_GALLERY);
    const over = lying(3, PLUS_X, OVER_THERE);

    cut(HALL);
    expect([cut.of(onIt), cut.of(over)]).toEqual([1, 0]);
    cut(UNDER);
    expect([cut.of(onIt), cut.of(over)]).toEqual([0, 0]);
    // On the gallery it is at his feet.
    cut({ x: -2, y: 3, z: 0 });
    expect([cut.of(onIt), cut.of(over)]).toEqual([1, 1]);
  });

  it('cuts nothing with it, though it lies over him', () => {
    const cut = createCut([], AREAS, [], NUMBERS);
    const overHim = lying(3, MINE, { x: HALL.x, y: 3.15, z: HALL.z });

    cut(HALL);

    expect(cut.of(overHim)).toBe(1);
  });
});

describe('a loose thing', () => {
  it('on a floor that is cut is not drawn, from the first tick on', () => {
    const one = loose();
    const { run } = fades([listOf(one)]);

    run();

    expect(one.last()).toBe(0);
  });

  it('is whole on a floor that is whole, and goes with it over the time of the content', () => {
    const one = loose();
    const { run, state } = fades([listOf(one)], HALL);
    run();
    expect(one.last()).toBe(1);

    state.him = UNDER;
    run();
    expect(one.last()).toBeCloseTo(1 - 1 / 12, 9);
    run(11);
    expect(one.last()).toBe(0);
  });

  // A torch that lands or is let go, an arrow that strikes, a guard that falls.
  it('that comes to lie there fades from whole', () => {
    const one = loose(ON_THE_FLOOR);
    one.is = 'free';
    const { run } = fades([listOf(one)]);
    run();

    one.at = ON_THE_GALLERY;
    one.is = 'lies';
    run();

    expect(one.last()).toBeCloseTo(1 - 1 / 12, 9);
  });

  // A torch that is thrown or picked up: what is in the air or in a hand is drawn.
  it('is whole at once as soon as it is free', () => {
    const one = loose();
    const { run } = fades([listOf(one)]);
    run();

    one.is = 'free';
    run();

    expect(one.last()).toBe(1);
  });

  // What a guard held is nowhere until he falls, and then it is there.
  it('that was nowhere has nothing to fade from', () => {
    const one = loose();
    one.is = 'gone';
    const { run } = fades([listOf(one)]);
    run(3);
    expect(one.last()).toBe(1);

    one.is = 'lies';
    run();

    expect(one.last()).toBe(0);
  });

  it('asks for its floor only as it comes to lie in another place', () => {
    const one = loose();
    const { run, place } = fades([listOf(one)]);

    run(5);
    expect(place).toHaveBeenCalledTimes(1);

    one.at = ON_THE_FLOOR;
    run(12);
    expect(place).toHaveBeenCalledTimes(2);
    expect(one.last()).toBe(1);
  });

  it('is faint, or gone, as a thing there would be', () => {
    // High up in the other area, but on no floor above him: as a wall there.
    const high = loose({ x: 4.2, y: 2, z: 0 });
    const above = loose(OVER_THERE);
    const { run } = fades([listOf(high, above)], HALL);

    run();

    expect(high.last()).toBeCloseTo(FAINT, 9);
    expect(above.last()).toBe(0);
  });

  it('is whole while the cut is switched off', () => {
    const one = loose();
    const { run, state } = fades([listOf(one)]);
    run();
    state.on = false;
    run();
    expect(one.last()).toBe(1);
  });

  it('is right at once after a reset', () => {
    const one = loose();
    const { fade, run, state } = fades([listOf(one)], HALL);
    run();

    state.him = UNDER;
    fade.reset();
    run();

    expect(one.last()).toBe(0);
  });

  // The arrows, when a restart changes their number.
  it('of a list that is replaced is followed as the new one', () => {
    const old = loose(ON_THE_FLOOR);
    const next = loose();
    let list: readonly Loose[] = [old];
    const { fade, run } = fades([() => list]);
    run();

    list = [next];
    fade.reset();
    run();

    expect([old.last(), next.last()]).toEqual([1, 0]);
  });

  it('is drawn at the share of the build while it is warmed', () => {
    const one = loose();
    const { fade, run } = fades([listOf(one)]);
    const leave = fade.warm(0.999);
    fade.draw(1);
    expect(one.last()).toBe(0.999);

    leave();
    run();
    expect(one.last()).toBe(0);
  });
});

describe('a loose thing in a room two or more doorways from his', () => {
  const room = (x: number): RoomArea => box([x, -0.3, -4], [x + 8, 6, 4]);
  const rooms = [room(-4), room(4), room(12)];
  const doorway = (x: number, between: [number, number]): RoomDoorway => ({
    centre: { x, y: 1.35, z: 0 },
    size: { x: 1, y: 3.3, z: 1 },
    between,
    door: 'none',
  });
  const floor = [box([-4, -0.3, -4], [20, 0, 4])];
  const IN_THE_THIRD = { x: 16, y: 0, z: 0 };

  /** The fades of one thing in the third room, with the player in the first. */
  function inTheThird() {
    const cut = createCut([], rooms, [doorway(4, [0, 1]), doorway(12, [1, 2])], NUMBERS);
    const one = loose(IN_THE_THIRD);
    const state = { on: true };
    const fade = createLooseFade([listOf(one)], {
      place: createPlacing(rooms, floor),
      cut,
      numbers: NUMBERS.wallFade,
      isOn: () => true,
      isFarOn: () => state.on,
    });
    const run = (ticks = 1): void => {
      for (let tick = 0; tick < ticks; tick++) {
        cut({ x: 0, y: 0, z: 0 });
        fade.step(undefined as never);
        fade.draw(1);
      }
    };
    return { one, state, run };
  }

  // A body that lies there, as an arrow or a torch.
  it('goes with its room while it lies, and is whole in a hand or on its feet', () => {
    const { one, run } = inTheThird();
    run();
    expect(one.last()).toBe(0);

    one.is = 'free';
    run();
    expect(one.last()).toBe(1);

    // It comes to lie there while he watches the run: it fades from whole.
    one.is = 'lies';
    run();
    expect(one.last()).toBeCloseTo(1 - 1 / 12, 9);
    run(11);
    expect(one.last()).toBe(0);
  });

  it('is drawn while the switch `far` is off', () => {
    const { one, state, run } = inTheThird();
    state.on = false;
    run(12);

    expect(one.last()).toBe(1);
  });
});
