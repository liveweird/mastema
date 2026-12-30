// What is not drawn for being in the way of the room that the player is in (ADR 0012).
import type { RoomArea, RoomBox, RoomDoorway } from '@mastema/contracts';
import { type Box, type Point, secondsToTicks } from '@mastema/sim';
import { describe, expect, it, vi } from 'vitest';

import { entry, FEEL } from '../src/content';
import { cameraAround, hiddenPerMetre } from '../src/render/camera';
import { createCut, createPlacing, cutShares, type Seen, type Thing } from '../src/render/cut';
import { createWallFade } from '../src/render/wall-fade';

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

/** An area of 8 by 8 m and two storeys, from its corner at −x and −z. */
const area = (x: number, z: number): RoomArea => box([x, -0.3, z], [x + 8, 6, z + 8]);

/**
 * His area is in the middle of those around it: 8 m towards +x, +z, −x and −z. He stands in the
 * middle of it.
 */
const AREAS = [area(-4, -4), area(4, -4), area(-4, 4), area(-12, -4), area(-4, -12)];
const [MINE, PLUS_X, PLUS_Z, MINUS_X, MINUS_Z] = [0, 1, 2, 3, 4];
const HIM: Point = { x: 0, y: 0, z: 0 };

/** A thing that notes what it is drawn at. */
function thing(
  areaOfIt: number,
  floor: number,
  boxes: readonly Box[],
  more: { readonly door?: boolean } = {},
): Thing & { last: () => number } {
  const drawn: number[] = [];
  return {
    boxes,
    floor,
    area: areaOfIt,
    door: more.door === true,
    setOpacity: (share) => void drawn.push(share),
    last: () => drawn.at(-1) ?? 1,
  };
}

/** A floor of a storey, 3 m up, in the middle of an area. */
const storey = (of: number): ReturnType<typeof thing> => {
  const { x, z } = AREAS[of]?.centre ?? HIM;
  return thing(of, 3, [box([x - 1, 2.6, z - 1], [x + 1, 3, z + 1])]);
};

/** The shares of these things for one who stands at `him`. */
function shares(
  things: readonly Thing[],
  him: Point = HIM,
  areas: readonly RoomArea[] = AREAS,
): number[] {
  const out = createCut(things, areas, [], NUMBERS)(him);
  return Array.from(out);
}

describe('the slopes of what the camera hides', () => {
  it('are the floor that a metre of height hides, along x and along z, with its look ahead', () => {
    const { eye } = cameraAround(HIM);
    const { x, z } = hiddenPerMetre();

    expect(x).toBeCloseTo((eye.x + 2.5) / eye.y, 12);
    expect(z).toBeCloseTo((eye.z + 2.5) / eye.y, 12);
  });
});

describe('a storey above him', () => {
  it('is cut in an area towards +x or +z, and not in one towards −x or −z', () => {
    const things = [storey(PLUS_X), storey(PLUS_Z), storey(MINUS_X), storey(MINUS_Z)];

    expect(shares(things)).toEqual([0, 0, 1, 1]);
  });

  // One thing near the border is in the way by itself, the other is far behind it.
  it('goes all at once: what is in the way takes its fellows with it', () => {
    const near = thing(PLUS_X, 3, [box([4, 2.6, -1], [5, 3, 1])]);
    const far = thing(PLUS_X, 3, [box([11, 2.6, -1], [12, 3, 1])]);

    expect(shares([near, far])).toEqual([0, 0]);
  });

  it('is above him from 2.3 m over his feet on', () => {
    const at = (floor: number): number | undefined =>
      shares([thing(PLUS_X, floor, [box([4, floor - 0.4, -1], [5, floor, 1])])])[0];

    expect(at(2.3)).toBe(0);
    expect(at(2.25)).toBe(FAINT);
  });

  // Down a stair, the storey that he left turns "above him" for all of it at one height.
  it('turns above him at one height as he goes down a stair, not thing by thing', () => {
    const slab = thing(PLUS_X, 3, [box([4, 2.6, -1], [6, 3, 1])]);
    const wall = thing(PLUS_X, 3, [box([4, 2.7, -4], [5, 5.65, 4])]);
    const tomb = thing(PLUS_X, 3, [box([6, 2.95, -1], [7, 4.08, 1])]);

    for (const [y, cut] of [
      [0.75, false],
      [0.7, true],
    ] as const) {
      expect(
        shares([slab, wall, tomb], { x: 0, y, z: 0 }).map((share) => share === 0),
        String(y),
      ).toEqual([cut, cut, cut]);
    }
  });
});

describe("a neighbour's wall towards the camera", () => {
  /** A full wall on the −x side of the area towards +x, and on the −z side of that towards +z. */
  const alongZ = box([3.95, -0.3, -4], [4.95, 2.65, 4]);
  const alongX = box([-4, -0.3, 3.95], [4, 2.65, 4.95]);

  it('fades, its door does not, and its tomb does not', () => {
    const wall = thing(PLUS_X, 0, [alongZ]);
    const door = thing(PLUS_X, 0, [alongZ], { door: true });
    // Behind the wall, where a tomb stands.
    const tomb = thing(PLUS_X, 0, [box([5, -0.05, -1], [6, 1.08, 1])]);

    expect(shares([wall, door, tomb, thing(PLUS_Z, 0, [alongX])])).toEqual([FAINT, 1, 1, FAINT]);
  });

  it('does not fade on the far side of his own area', () => {
    const behind = thing(MINUS_X, 0, [box([-12, -0.3, -4], [-11, 2.65, 4])]);
    const north = thing(MINUS_Z, 0, [box([-4, -0.3, -12], [4, 2.65, -11])]);

    expect(shares([behind, north])).toEqual([1, 1]);
  });

  it('does not fade when it is low, and nothing of his own floor or below is in the way', () => {
    const low = thing(PLUS_X, 0, [box([11, -0.3, -4], [12, 1, 4])]);
    const under = thing(PLUS_X, -3, [box([4, -3.3, -4], [5, -0.3, 4])]);

    expect(shares([low, under])).toEqual([1, 1]);
  });

  it('keeps clear of the metre inside the border of his area', () => {
    // It hides the floor from 4.95 − 3 × 0.83 on, which is short of 3 m, his inner border.
    const wall = (from: number): Thing => thing(PLUS_X, 0, [box([from, -0.3, -1], [8, 0.5, 1])]);
    const reach = 0.5 * hiddenPerMetre().x;

    expect(shares([wall(3 + reach + 0.01)])).toEqual([1]);
    expect(shares([wall(3 + reach - 0.01)])).toEqual([FAINT]);
  });
});

describe('his own area', () => {
  /** A gallery along −x, with a parapet and a wall on it. */
  const gallery = thing(MINE, 3, [box([-4, 2.6, -4], [-1, 3, 4])]);
  const wall = thing(MINE, 3, [box([-4, 2.7, -4], [-3, 5.65, 4])]);
  const ground = thing(MINE, 0, [box([-4, -0.3, -4], [4, 0, 4])]);

  it('is whole from the hall, and its gallery is cut from under it', () => {
    expect(shares([gallery, wall, ground])).toEqual([1, 1, 1]);
    expect(shares([gallery, wall, ground], { x: -2, y: 0, z: 0 })).toEqual([0, 0, 1]);
    // On it, it is under his feet and not above him.
    expect(shares([gallery, wall, ground], { x: -2, y: 3, z: 0 })).toEqual([1, 1, 1]);
  });

  it('has its door cut with the storey that it is in', () => {
    const door = thing(MINE, 3, [box([-4, 2.7, -1], [-3.7, 5.65, 1])], { door: true });

    expect(shares([gallery, door], { x: -2, y: 0, z: 0 })).toEqual([0, 0]);
  });
});

describe('a room without areas', () => {
  it('cuts what lies over him, and nothing of a neighbour', () => {
    const over = thing(-1, 3, [box([-1, 2.6, -1], [1, 3, 1])]);
    const aside = thing(-1, 3, [box([5, 2.6, -1], [7, 3, 1])]);
    const towards = thing(-1, 0, [box([2, -0.3, -4], [3, 2.65, 4])]);

    expect(shares([over, aside, towards], HIM, [])).toEqual([0, 0, 1]);
    expect(shares([aside, towards], HIM, [])).toEqual([1, 1]);
  });
});

describe('the floor and the area of a thing', () => {
  const ground: RoomBox = { stone: 'floor', ...box([-12, -0.3, -4], [12, 0, 4]) };
  /** A floor of a storey, 0.4 m thick, over the floor on the ground. */
  const gallery: RoomBox = { stone: 'floor', ...box([-12, 2.6, -4], [-4, 3, 4]) };
  const placing = createPlacing(AREAS, [ground, gallery]);

  it('are the floor under its middle and the area that holds it', () => {
    const wall = box([-12, -0.3, -4], [-11, 2.65, 4]);
    const footed = box([-12, 2.7, -4], [-11, 5.65, 4]);
    const slab = box([-8, 2.98, -1], [-6, 3.02, 1]);
    const tomb = box([-7, 2.95, -1], [-6, 4.08, 1]);

    expect(placing([wall])).toEqual({ floor: 0, area: MINUS_X });
    for (const on of [footed, slab, tomb, gallery]) {
      expect(placing([on])).toEqual({ floor: 3, area: MINUS_X });
    }
  });

  it('are those of all its boxes together', () => {
    const stem = box([-8, -0.05, -1], [-7, 1, 1]);
    const head = box([-8, 4, -1], [-7, 5, 1]);

    expect(placing([stem, head])).toEqual({ floor: 0, area: MINUS_X });
  });

  it('are its own lowest point with no box under it, and no area outside all of them', () => {
    expect(placing([box([40, 1, 40], [41, 2, 41])])).toEqual({ floor: 1, area: -1 });
  });
});

describe('a step of the cut', () => {
  it('writes into what its caller owns, the same each time', () => {
    const things = [storey(PLUS_X), storey(MINUS_X)];
    const out = new Float64Array(2);

    cutShares(things, AREAS, { ...HIM, area: MINE }, hiddenPerMetre(), NUMBERS, out);
    expect(Array.from(out)).toEqual([0, 1]);

    const cut = createCut(things, AREAS, [], NUMBERS);
    expect(cut(HIM)).toBe(cut({ x: 1, y: 0, z: 1 }));
    const slopes = { x: 0, z: 0 };
    expect(hiddenPerMetre(slopes)).toBe(slopes);
  });

  it('takes changed numbers of the feel at once', () => {
    const numbers = { ...NUMBERS, cut: { ...NUMBERS.cut } };
    const near = thing(PLUS_X, 3, [box([4, 2.6, -1], [5, 3, 1])]);
    const cut = createCut([near], AREAS, [], numbers);
    expect(cut(HIM)[0]).toBe(0);

    numbers.cut.above = 3.5;
    expect(cut(HIM)[0]).toBe(FAINT);
  });
});

describe('a thing that is cut', () => {
  const EYE = cameraAround(HIM).eye;

  /** Runs the fade for so many ticks with what the cut says, and draws. */
  function run(fade: ReturnType<typeof createWallFade>, ticks: number, share: number): void {
    const cut = [share];
    for (let tick = 0; tick < ticks; tick++) fade.step(EYE, [], 0, cut);
    fade.draw(1);
  }

  it('goes to nothing over the time of the content, and comes back as fast', () => {
    const one = storey(PLUS_X);
    const fade = createWallFade([one], NUMBERS.wallFade);

    run(fade, 1, 0);
    expect(one.last()).toBeCloseTo(1 - 1 / 12, 9);
    run(fade, 11, 0);
    expect(one.last()).toBe(0);
    run(fade, 6, 1);
    expect(one.last()).toBeCloseTo(0.5, 9);
    run(fade, 6, 1);
    expect(one.last()).toBe(1);
  });

  it('goes to what is left of a faded one, and on to nothing from there', () => {
    const one = storey(PLUS_X);
    const fade = createWallFade([one], NUMBERS.wallFade);

    run(fade, 12, FAINT);
    expect(one.last()).toBeCloseTo(FAINT, 9);
    run(fade, 12, 0);
    expect(one.last()).toBe(0);
    run(fade, 12, FAINT);
    expect(one.last()).toBeCloseTo(FAINT, 9);
  });

  it('never shows more than what is left of a faded one on its way back from nothing', () => {
    const one = storey(PLUS_X);
    const fade = createWallFade([one], NUMBERS.wallFade);
    run(fade, 12, 0);
    expect(one.last()).toBe(0);

    const back = Array.from({ length: 12 }, () => {
      run(fade, 1, FAINT);
      return one.last();
    });

    expect(Math.max(...back)).toBeCloseTo(FAINT, 9);
    expect(back).toEqual(back.toSorted((a, b) => a - b));
  });

  it('is as the cut wants it with the first step after a reset, and fades from there', () => {
    const one = storey(PLUS_X);
    const fade = createWallFade([one], NUMBERS.wallFade);

    fade.reset();
    run(fade, 1, 0);
    expect(one.last()).toBe(0);
    run(fade, 1, 1);
    expect(one.last()).toBeCloseTo(1 / 12, 9);

    fade.reset();
    run(fade, 1, FAINT);
    expect(one.last()).toBeCloseTo(FAINT, 9);
  });

  it('is drawn whole while the cut is switched off, though the fade is on', () => {
    const one = storey(PLUS_X);
    let on = true;
    const fade = createWallFade([one], NUMBERS.wallFade, undefined, () => on);
    run(fade, 12, 0);
    on = false;
    fade.draw(1);
    expect(one.last()).toBe(1);
    on = true;
    fade.draw(1);
    expect(one.last()).toBe(0);

    fade.reset();
    fade.draw(1);
    expect(one.last()).toBe(1);
  });

  it('never fades for hiding somebody when it says that it hides nobody', () => {
    const drawn: number[] = [];
    const before = box([1, 0, 1], [2, 3, 2]);
    const fade = createWallFade(
      [{ boxes: [before], mayHide: false, setOpacity: (share) => void drawn.push(share) }],
      NUMBERS.wallFade,
    );
    const him = { x: 0, y: 0.9, z: 0, radius: 0.4, feet: 0 };
    for (let tick = 0; tick < 12; tick++) fade.step(EYE, [him], 1);
    fade.draw(1);

    expect(drawn).toEqual([]);
  });
});

/** Four areas in a row towards +x, A to D, and the doorways between each and the next. */
const CHAIN = [area(-4, -4), area(4, -4), area(12, -4), area(20, -4)];
const [A, B, C, D] = [0, 1, 2, 3];
const doorwayAt = (x: number, between: [number, number]): RoomDoorway => ({
  centre: { x, y: 1.35, z: 0 },
  size: { x: 1, y: 3.3, z: 1 },
  between,
  door: 'none',
});
const DOORWAYS = [doorwayAt(4, [A, B]), doorwayAt(12, [B, C]), doorwayAt(20, [C, D])];
const IN = [HIM, { x: 8, y: 0.9, z: 0 }, { x: 16, y: 0.9, z: 0 }, { x: 24, y: 0.9, z: 0 }];

/** A low thing in the middle of each of the four, and one that is in no area. */
const inEach = (): Thing[] =>
  [A, B, C, D, -1].map((of) => {
    const { x } = IN[of] ?? { x: 40 };
    return thing(of, 0, [box([x - 0.5, -0.3, -0.5], [x + 0.5, 0.5, 0.5])]);
  });

/** What he sees: nothing but himself, on tick 1, unless told otherwise. */
function seen(more: Partial<Seen> = {}): Seen {
  return {
    tick: 1,
    eyes: { x: 0, y: 1.6, z: 0 },
    sim: { world: { lineOfSight: () => false } },
    people: [{ x: 0, y: 0.9, z: 0 }],
    count: 1,
    ...more,
  };
}

/** A clear line to the doorways at these places along x, and to nothing else. */
const lineTo = (...doorways: readonly number[]): Seen['sim'] => ({
  world: { lineOfSight: (_, { x }) => doorways.includes(x) },
});

describe('a room two or more doorways from his', () => {
  const chain = (numbers = NUMBERS) => createCut(inEach(), CHAIN, DOORWAYS, numbers);
  const farFrom = (cut: ReturnType<typeof chain>, him: Point, sees?: Seen): number[] => {
    cut(him, sees);
    return Array.from(cut.far);
  };

  it('is far: from A the things of C and D, not those of A and B, and never one in no area', () => {
    expect(farFrom(chain(), HIM, seen())).toEqual([0, 0, 1, 1, 0]);
    expect(farFrom(chain(), HIM)).toEqual([0, 0, 1, 1, 0]);
  });

  it('is so whichever way round the list and the areas of a doorway are', () => {
    const turned = DOORWAYS.map((one) => ({
      ...one,
      between: [one.between[1], one.between[0]] as [number, number],
    })).reverse();
    // One for each place, so that nothing is held from the other.
    const from = (him: Point): number[] =>
      farFrom(createCut(inEach(), CHAIN, turned, NUMBERS), him, seen({ count: 0 }));

    expect(from(HIM)).toEqual([0, 0, 1, 1, 0]);
    expect(from(IN[D] ?? HIM)).toEqual([1, 1, 0, 0, 0]);
  });

  it('is none in a room without doorways, nor for one who is in no area', () => {
    const open = createCut(inEach(), CHAIN, [], NUMBERS);

    expect(farFrom(open, HIM, seen())).toEqual([0, 0, 0, 0, 0]);
    expect(farFrom(chain(), { x: 60, y: 0, z: 0 }, seen())).toEqual([0, 0, 0, 0, 0]);
  });

  it('is as many doorways off as the feel says', () => {
    const numbers = { ...NUMBERS, cut: { ...NUMBERS.cut } };
    const cut = chain(numbers);
    expect(farFrom(cut, HIM)).toEqual([0, 0, 1, 1, 0]);

    numbers.cut.far = 3;
    expect(farFrom(cut, HIM)).toEqual([0, 0, 0, 1, 0]);
  });

  it('is kept while somebody he sees stands in it, and for so long after', () => {
    const cut = chain();
    const him = { x: 0, y: 0.9, z: 0 };
    const stays = secondsToTicks(NUMBERS.cut.stays);
    const at = (tick: number, count: number): number[] =>
      farFrom(cut, HIM, seen({ tick, count, people: [him, IN[C] ?? HIM] }));

    expect(at(10, 2)).toEqual([0, 0, 0, 1, 0]);
    // He is gone from C, whatever the list still holds past its count.
    expect(at(11, 1)).toEqual([0, 0, 0, 1, 0]);
    expect(at(10 + stays, 1)).toEqual([0, 0, 0, 1, 0]);
    expect(at(11 + stays, 1)).toEqual([0, 0, 1, 1, 0]);
  });

  it('is kept while his eyes have a clear line to a doorway into it', () => {
    expect(farFrom(chain(), HIM, seen({ sim: lineTo(12) }))).toEqual([0, 0, 0, 1, 0]);
    // That between C and D leads into both.
    expect(farFrom(chain(), HIM, seen({ sim: lineTo(20) }))).toEqual([0, 0, 0, 0, 0]);
    expect(farFrom(chain(), HIM, seen({ sim: lineTo(4) }))).toEqual([0, 0, 1, 1, 0]);
  });

  it('asks for a line from his eyes, and only to doorways with a far end', () => {
    const lineOfSight = vi.fn<Seen['sim']['world']['lineOfSight']>(() => false);
    const sees = seen({ sim: { world: { lineOfSight } } });

    chain()(HIM, sees);

    expect(lineOfSight.mock.calls).toEqual([
      [sees.eyes, DOORWAYS[1]?.centre],
      [sees.eyes, DOORWAYS[2]?.centre],
    ]);
  });

  it('is kept for so long after he was near it', () => {
    const cut = chain();
    const stays = secondsToTicks(NUMBERS.cut.stays);
    const at = (tick: number, him: Point): number[] => farFrom(cut, him, seen({ tick, count: 0 }));

    expect(at(5, IN[B] ?? HIM)).toEqual([0, 0, 0, 1, 0]);
    expect(at(6, HIM)).toEqual([0, 0, 0, 1, 0]);
    expect(at(5 + stays, HIM)).toEqual([0, 0, 0, 1, 0]);
    expect(at(6 + stays, HIM)).toEqual([0, 0, 1, 1, 0]);
  });

  it('keeps nothing from before a restart, which the tick tells', () => {
    const cut = chain();
    farFrom(cut, IN[B] ?? HIM, seen({ tick: 500, count: 0 }));

    expect(farFrom(cut, HIM, seen({ tick: 1, count: 0 }))).toEqual([0, 0, 1, 1, 0]);
  });

  // It stands on the border of two areas, and the one that holds its middle may be the far one.
  it('has no door while the other side of its doorway is near', () => {
    const [first, second] = [DOORWAYS[1], DOORWAYS[2]] as [RoomDoorway, RoomDoorway];
    const doors = [thing(C, 0, [first], { door: true }), thing(C, 0, [second], { door: true })];
    const cut = createCut(doors, CHAIN, DOORWAYS, NUMBERS);

    cut(HIM, seen());

    expect(Array.from(cut.far)).toEqual([0, 1]);
  });

  it('says it of what is no thing of the room as of a thing there', () => {
    const cut = chain();
    cut(HIM, seen());
    const lying = (of: number): boolean => cut.farOf(thing(of, 0, [box([0, 0, 0], [1, 1, 1])]));

    expect([A, B, C, D, -1].map(lying)).toEqual([false, false, true, true, false]);
  });

  it('is drawn no more faintly by the cut than a near one: the shares are as without doorways', () => {
    const things = [storey(PLUS_X), storey(MINUS_X)];
    const between = [{ ...doorwayAt(4, [MINE, PLUS_X]) }];

    expect(Array.from(createCut(things, AREAS, between, NUMBERS)(HIM, seen()))).toEqual(
      shares(things),
    );
  });
});
