// A cursor on the figure of an enemy that is shown aims at that enemy's place, so that a shot is
// meant for him whatever floor he stands on. The camera looks down, so without this it would aim
// behind him. No class of the player shoots yet: here the Warrior has the goblin's shot.
import type { Room, RoomBox, Skill } from '@mastema/contracts';
import { arrowsIn, type Point, type SimEvent } from '@mastema/sim';
import { FakeWorld } from '@mastema/sim/testing';
import { describe, expect, it } from 'vitest';

import { BURNABLES, CHARACTERS, entry, FEEL, PIECES, ROOMS, SKILLS } from '../src/content';
import { createDuel } from '../src/duel';
import { createAim, type Spot, spotOf } from '../src/input/aim';
import { createInput } from '../src/input/input';
import { KEYS } from '../src/input/keys';
import { createThingAim } from '../src/input/things';
import { CAMERA_FOV, cameraAround, SCREEN_RIGHT } from '../src/render/camera';
import { isPlaced } from '../src/render/markings/placing';
import { createPlayerView } from '../src/render/view';
import { boxesOf } from '../src/world/pieces';
import { NO_RISE } from './rooms';

const ASPECT = 16 / 9;
const NEAR = entry(FEEL, 'standard').aim.near;
const SHOT = entry(SKILLS, 'goblin-shot');
const STAB = entry(SKILLS, 'goblin-stab');
const WARRIOR = entry(CHARACTERS, 'warrior');
/** The Warrior with arrows, as many as the goblin archer has. */
const BOWMAN = { ...WARRIOR, supplies: entry(CHARACTERS, 'goblin-archer').supplies };
const GOBLIN = entry(CHARACTERS, 'goblin-skirmisher');
const EYE = WARRIOR.eyeHeight;
const HEAD = GOBLIN.height;
const MIDDLE = HEAD / 2;
const ORIGIN = { x: 0, y: 0, z: 0 };

const slab = (minX: number, maxX: number, top: number): RoomBox => ({
  stone: 'floor',
  centre: { x: (minX + maxX) / 2, y: top - 0.15, z: 0 },
  size: { x: maxX - minX, y: 0.3, z: 40 },
});
const FLOOR = slab(-20, 20, 0);
/** A floor 4 m under the one above, and that one, which hides all of it. */
const STOREYS = [slab(-10, 10, 0), slab(-20, 20, -4)];
const wall = (x: number, z: number, sizeX: number, sizeZ: number): RoomBox => ({
  stone: 'wall',
  centre: { x, y: 1.5, z },
  size: { x: sizeX, y: 3, z: sizeZ },
});

const bare = (boxes: RoomBox[]): Room => ({
  id: 'floor',
  atmosphere: 'plain',
  boxes,
  pieces: [],
  lights: [],
  spawns: [],
  areas: [],
  doorways: [],
  exits: [],
  treasures: [],
  finds: [],
  burnables: [],
  webs: [],
});

interface Foe {
  readonly at: Point;
  readonly character?: string;
}

interface Scene {
  readonly room: Room;
  /** Where the player stands. */
  readonly at: Point;
  readonly foes: readonly Foe[];
  readonly skill?: Skill;
  /** In the place of the player's limited view. */
  readonly shown?: (character: number) => boolean;
  /** The health of each foe. */
  readonly health?: number;
}

/** A lamp over each foe, so that he is seen however far he is. */
const lampOver = ({ at }: Foe): Room['lights'][number] => ({
  source: 'torch',
  position: { x: at.x, y: at.y + 2, z: at.z },
  towards: null,
  mount: 'stand',
  lit: true,
  carriedBy: null,
});

/** The player with the shot, the camera on him, and the keys and the mouse as the game wires them. */
function scene({ room, at, foes, skill = SHOT, shown, health }: Scene) {
  const first = foes[0]?.at ?? ORIGIN;
  const spawn = (character: string, position: Point, facing: number) => ({
    character,
    control: 'player' as const,
    personality: 'goblin-skirmisher',
    position,
    facing,
  });
  const made: Room = {
    ...room,
    // A torch in the hand would leave none for the bow.
    lights: [...room.lights.filter((one) => one.carriedBy === null), ...foes.map(lampOver)],
    spawns: [
      spawn('warrior', at, (Math.atan2(first.z - at.z, first.x - at.x) * 180) / Math.PI),
      ...foes.map((foe) => spawn(foe.character ?? 'goblin-skirmisher', foe.at, 0)),
    ],
  };
  const view = cameraAround(at);
  const input = createInput({
    character: 0,
    bindings: KEYS,
    // At the first place, which the left button asks for.
    skillAt: (place) => [skill.id][place],
    aimAt: createAim(ASPECT, view),
    aimAtThing: createThingAim({
      running: () => duel.sim,
      player: 0,
      view,
      aspect: ASPECT,
      drawn: () => true,
      drawnThing: () => true,
      rise: NO_RISE,
      shown: shown ?? ((id) => limited.live(id)),
    }),
    isPlaced: (id) => isPlaced(entry(SKILLS, id)),
    isShot: (id) => entry(SKILLS, id).ammunition !== null,
  });
  const duel = createDuel({
    room: made,
    seed: 1,
    world: new FakeWorld(boxesOf(made, PIECES, BURNABLES)),
    input,
    adapt: (setup) => ({
      ...setup,
      characters: setup.characters.map((one, id) => {
        // Arrows for one who cannot shoot them would be refused.
        const archer = skill.ammunition === null ? WARRIOR : BOWMAN;
        if (id === 0) return { ...one, character: archer, skills: [skill] };
        return health === undefined ? one : { ...one, character: { ...one.character, health } };
      }),
    }),
  });
  const limited = createPlayerView(duel, 0, entry(FEEL, 'standard').view);
  const events: SimEvent[] = [];
  duel.listen({
    ticked: (sim) => {
      events.push(...sim.events);
    },
  });
  const run = (ticks: number): void => {
    for (let i = 0; i < ticks; i++) duel.tick();
  };
  const seen = (on: Point): Spot => {
    const spot = { u: 0, v: 0 };
    if (!spotOf(view, CAMERA_FOV, ASPECT, on, spot)) throw new Error('It is behind the camera');
    return spot;
  };
  /**
   * Puts the cursor on where a point is seen, `right` and `down` of the height of the picture from
   * it. Returns where the cursor is.
   */
  const point = (on: Point, right = 0, down = 0): Spot => {
    const { u, v } = seen(on);
    const spot = { u: u + right / ASPECT, v: v + down };
    input.point(spot.u, spot.v);
    return spot;
  };
  /** The point of his floor under the cursor, as for any skill that aims at no figure. */
  const floorAt = (spot: Spot): { x: number; z: number } => {
    const out = { x: 0, z: 0 };
    createAim(ASPECT, view)(spot, out, at.y);
    return out;
  };
  /** Where he aims while he holds the key of the skill. */
  const aimHolding = (): { x: number; z: number } => {
    input.press('Mouse0');
    const out = { x: 0, z: 0 };
    expect(input.aimFrom(at, out)).toBe(true);
    return out;
  };
  const ofKind = <K extends SimEvent['kind']>(kind: K) =>
    events.filter((event): event is Extract<SimEvent, { kind: K }> => event.kind === kind);
  /**
   * He holds the key, lets go, and the shot has its time. Returns where he aimed on the tick on which
   * it left, and how far its arrow goes up for each metre along the floor.
   */
  const shoot = () => {
    run(3);
    input.press('Mouse0');
    run(30);
    expect(ofKind('loosed')).toEqual([]);
    input.release('Mouse0');
    let aim: { x: number; z: number } | undefined;
    let slope = Number.NaN;
    for (let tick = 0; tick < 150; tick++) {
      duel.tick();
      const [loosed] = ofKind('loosed');
      const he = duel.sim.characters[0];
      if (!loosed || !he || aim) continue;
      aim = { ...he.intent.aim };
      const { x, y, z } = arrowsIn(duel.sim)[loosed.arrow]?.way ?? ORIGIN;
      slope = y / Math.sqrt(x * x + z * z);
    }
    return { aim, slope, hit: ofKind('hit').map(({ character }) => character) };
  };
  const foeAt = (id = 1): Point => {
    const found = duel.sim.characters[id];
    if (!found) throw new Error('There is nobody');
    return found.position;
  };
  /** A point of the figure of a foe, so high over its feet. */
  const on = (high = MIDDLE, id = 1): Point => ({ ...foeAt(id), y: foeAt(id).y + high });
  const placeOf = (id = 1) => ({ x: foeAt(id).x, z: foeAt(id).z });
  return {
    duel,
    limited,
    input,
    run,
    seen,
    point,
    floorAt,
    aimHolding,
    shoot,
    on,
    placeOf,
    ofKind,
  };
}

/** The aim of the cursor on his middle, and an arrow sloped to it that hits him. */
function expectHit(made: ReturnType<typeof scene>, from: Point, to: Point, id = 1): void {
  made.point(made.on(MIDDLE, id));
  const { aim, slope, hit } = made.shoot();

  expect(aim).toEqual(made.placeOf(id));
  const far = Math.hypot(to.x - from.x, to.z - from.z);
  expect(slope).toBeCloseTo((to.y + MIDDLE - (from.y + EYE)) / far, 9);
  expect(hit).toEqual([id]);
}

const HEIGHTS = entry(ROOMS, 'heights');
const STOREY = entry(ROOMS, 'storey');
const STOREY_WORLD = new FakeWorld(boxesOf(STOREY, PIECES, BURNABLES));
/** The place on the floor, or on the stair, of the room `storey`. */
const onStorey = (x: number, z: number): Point => ({
  x,
  y: STOREY_WORLD.ground(0, { x, y: 10, z }),
  z,
});

const polar = ({ x, z }: Point, degrees: number, far: number, y: number): Point => ({
  x: x + far * Math.cos((degrees * Math.PI) / 180),
  y,
  z: z + far * Math.sin((degrees * Math.PI) / 180),
});
/** 24 places round a middle: eight ways, three distances each. */
const round = (distances: (degrees: number) => readonly number[]) =>
  [0, 45, 90, 135, 180, 225, 270, 315].flatMap((degrees) =>
    distances(degrees).map((far) => [degrees, far] as const),
  );
/** 24 places: eight along x, three along z. */
const grid = (xs: readonly number[], zs: readonly number[]) =>
  xs.flatMap((x) => zs.map((z) => [x, z] as const));

/** The middle of the floor of the pit of `heights`, and how far it is from it to the rim. */
const PIT = { x: -4, y: -2, z: 2.5 };
const rim = (degrees: number): number => {
  const radians = (degrees * Math.PI) / 180;
  return Math.min(3 / Math.abs(Math.cos(radians)), 2.5 / Math.abs(Math.sin(radians)));
};
const beyondRim = (near: number, middle: number, far: number) =>
  round((degrees) => [rim(degrees) + near, rim(degrees) + middle, rim(degrees) + far]);

/** A goblin on a tread of the stair of `storey`, and one on its floor. */
const ON_STAIR = onStorey(-1.375, 2.2);
const UNDER_STAIR = onStorey(-0.5, -1.8);
const ON_FLOOR = onStorey(0, -1.5);

describe('a shot with the cursor on a figure, from all round', () => {
  it.each(round(() => [1.5, 3, 5]))('level, in heights: %i degrees round him, %d m', (to, far) => {
    const foe = { x: 4, y: 0, z: 2 };
    const at = polar(foe, to, far, 0);

    expectHit(scene({ room: HEIGHTS, at, foes: [{ at: foe }] }), at, foe);
  });

  it.each(beyondRim(0.35, 0.8, 1.4))(
    'at one above him, out of the pit of heights: %i degrees, %d m',
    (to, far) => {
      const foe = polar(PIT, to, far, 0);

      expectHit(scene({ room: HEIGHTS, at: PIT, foes: [{ at: foe }] }), PIT, foe);
    },
  );

  it.each(beyondRim(0.5, 1, 1.7))(
    'at one below him, into the pit of heights: from %i degrees round it, %d m off',
    (to, far) => {
      const at = polar(PIT, to, far, 0);

      expectHit(scene({ room: HEIGHTS, at, foes: [{ at: PIT }] }), at, PIT);
    },
  );

  it.each(round(() => [0.9, 1.4, 1.9]))('level, in storey: %i degrees, %d m', (to, far) => {
    const at = polar(ON_FLOOR, to, far, 0);

    expectHit(scene({ room: STOREY, at, foes: [{ at: ON_FLOOR }] }), at, ON_FLOOR);
  });

  // From the floor beside the stair, and not far to the west of him, or higher treads hide him.
  it.each(grid([-2, -1.4, -0.8, -0.2, 0.4, 1, 1.6, 2.2], [-0.6, -1.4, -2.2]))(
    'at one above him, on the stair of storey: from %d, %d',
    (x, z) => {
      const at = onStorey(x, z);

      expectHit(scene({ room: STOREY, at, foes: [{ at: ON_STAIR }] }), at, ON_STAIR);
    },
  );

  it.each(grid([1.925, 1.325, 0.725, 0.125, -0.475, -1.075, -1.675, -2.275], [1.5, 2.2, 2.9]))(
    'at one below him, from the stair of storey: from %d, %d',
    (x, z) => {
      const at = onStorey(x, z);
      expect(at.y).toBeGreaterThan(0.4);

      expectHit(scene({ room: STOREY, at, foes: [{ at: UNDER_STAIR }] }), at, UNDER_STAIR);
    },
  );

  // What it is for: the floor under the cursor lies far behind a figure that stands higher.
  it('would aim behind him without that, and miss', () => {
    const foe = polar(PIT, 180, 3.8, 0);
    const made = scene({ room: HEIGHTS, at: PIT, foes: [{ at: foe }], shown: () => false });
    const behind = made.floorAt(made.point(made.on()));

    const { aim, hit } = made.shoot();

    expect(Math.hypot(behind.x - foe.x, behind.z - foe.z)).toBeGreaterThan(2);
    expect(aim).toEqual(behind);
    expect(hit).toEqual([]);
  });
});

/** A goblin 5 m off, up and to the side on the screen. */
const FOE: Foe = { at: { x: -3, y: 0, z: -4 } };
const open = (more: Partial<Scene> = {}) =>
  scene({ room: bare([FLOOR]), at: ORIGIN, foes: [FOE], shown: () => true, ...more });

describe('where the cursor is on a figure', () => {
  it.each([
    ['feet', 0],
    ['middle', MIDDLE],
    ['head', HEAD],
  ])('is on it at its %s', (_, high) => {
    const made = open();
    made.point(made.on(high));

    expect(made.aimHolding()).toEqual(made.placeOf());
  });

  it.each([
    ['left of its middle', MIDDLE, -1, 0],
    ['right of its middle', MIDDLE, 1, 0],
    ['over its head', HEAD, 0, -1],
    ['under its feet', 0, 0, 1],
  ])('is on it near by, and on the floor further off: %s', (_, high, right, down) => {
    const made = open();
    made.point(made.on(high), right * 0.9 * NEAR, down * 0.9 * NEAR);
    expect(made.aimHolding()).toEqual(made.placeOf());

    // A figure leans a little in the picture, so this is further from it than `NEAR` everywhere.
    const spot = made.point(made.on(high), right * 1.2 * NEAR, down * 1.2 * NEAR);

    expect(made.aimHolding()).toEqual(made.floorAt(spot));
  });

  it('takes of two the one that is nearer to the cursor, however they are listed', () => {
    // As near as two goblins can stand, side by side on the screen: each within `NEAR` of the other.
    const aside = 0.62;
    const other: Foe = {
      at: { x: FOE.at.x + aside * SCREEN_RIGHT.x, y: 0, z: FOE.at.z + aside * SCREEN_RIGHT.z },
    };
    for (const foes of [
      [FOE, other],
      [other, FOE],
    ]) {
      const made = open({ foes });
      for (const id of [1, 2]) {
        const spot = made.point(made.on(MIDDLE, id));
        const next = made.seen(made.on(MIDDLE, 3 - id));
        expect(Math.hypot((next.u - spot.u) * ASPECT, next.v - spot.v)).toBeLessThan(NEAR);
        expect(made.aimHolding()).toEqual(made.placeOf(id));
        made.input.releaseAll();
      }
    }
  });
});

describe('a cursor on a figure of which he is to learn nothing', () => {
  const DOORWAY: Room['doorways'][number] = {
    centre: { x: -1.5, y: 1.5, z: -2 },
    size: { x: 3, y: 3, z: 0.3 },
    between: [0, 1],
    door: 'shut',
  };

  it.each<[string, Partial<Scene>]>([
    ['one that is not shown', { shown: () => false }],
    ['one of his own side', { foes: [{ ...FOE, character: 'warrior' }] }],
    ['one behind a wall', { room: bare([FLOOR, wall(-1.5, -2, 3, 0.3)]) }],
    ['one behind a shut door', { room: { ...bare([FLOOR]), doorways: [DOORWAY] } }],
  ])('aims at the floor for %s', (_, more) => {
    const made = open(more);
    made.run(1);
    const spot = made.point(made.on());

    expect(made.aimHolding()).toEqual(made.floorAt(spot));
  });

  it('aims at the floor where only the mark of one remembered lies', () => {
    const made = scene({
      room: bare([FLOOR, wall(-4.2, -3, 3, 0.3)]),
      at: ORIGIN,
      foes: [FOE],
    });
    made.run(3);
    const last = made.on();
    made.point(last);
    expect(made.aimHolding()).toEqual(made.placeOf());
    made.input.releaseAll();

    // He steps behind the wall, where he stands still.
    const him = made.duel.sim.characters[1]?.position as { x: number; z: number };
    Object.assign(him, { x: -7, z: -5 });
    made.run(2);
    const mark = { x: 0, y: 0, z: 0, age: 0, strength: 0 };
    expect(made.limited.live(1)).toBe(false);
    for (const where of [last, made.on()]) {
      // While the body still fades where it was seen, and after.
      for (const ticks of [0, 30]) {
        made.run(ticks);
        const spot = made.point(where);
        expect(made.aimHolding()).toEqual(made.floorAt(spot));
        made.input.releaseAll();
      }
    }
    expect(made.limited.remembered(1, 1, mark)).toBe(true);
  });

  it('aims at the floor for the dead, though they are drawn', () => {
    const made = scene({ room: bare([FLOOR]), at: ORIGIN, foes: [FOE], health: 1 });
    made.point(made.on());
    expect(made.shoot().hit).toEqual([1]);
    expect(made.duel.sim.characters[1]?.dead).toBe(true);
    expect(made.limited.live(1)).toBe(true);
    const spot = made.point(made.on());

    expect(made.aimHolding()).toEqual(made.floorAt(spot));
  });
});

describe('which skill aims at figures', () => {
  it.each([
    ['backstab', true],
    ['shield-bash', true],
    ['goblin-shot', true],
    ['goblin-stab', false],
    ['overhead-smash', false],
  ])('%s: %s', (id, taken) => {
    const made = open({ skill: entry(SKILLS, id) });
    const spot = made.point(made.on());

    made.input.press('Mouse0');
    // One that is not placed is asked for at once, and aimed until it begins.
    made.run(1);
    const out = { x: 0, z: 0 };
    made.input.aimFrom(ORIGIN, out);

    const figure = made.placeOf();
    const wanted = isPlaced(entry(SKILLS, id)) ? out : made.duel.sim.characters[0]?.intent.aim;
    expect(wanted).toEqual(taken ? figure : made.floorAt(spot));
  });

  it('aims at the floor with no skill in hand', () => {
    const made = open();
    const spot = made.point(made.on());
    const out = { x: 0, z: 0 };

    made.input.aimFrom(ORIGIN, out);

    expect(out).toEqual(made.floorAt(spot));
  });

  it('keeps to the figure while he draws, until the arrow is loosed, and no longer', () => {
    const made = open();
    const spot = made.point(made.on());
    made.run(1);
    made.input.press('Mouse0');
    made.input.release('Mouse0');
    const aim = () => ({ ...made.duel.sim.characters[0]?.intent.aim });
    let drawn = 0;
    while (made.ofKind('loosed').length === 0 && drawn < 100) {
      made.run(1);
      drawn++;
      expect(aim()).toEqual(made.placeOf());
    }
    expect(drawn).toBeGreaterThan(50);

    made.run(2);

    expect(aim()).toEqual(made.floorAt(spot));
  });

  it('keeps to the floor while he winds up a cone', () => {
    const made = open({ skill: STAB });
    const spot = made.point(made.on());
    made.input.press('Mouse0');
    made.input.release('Mouse0');
    made.run(5);

    expect(made.duel.sim.characters[0]?.intent.aim).toEqual(made.floorAt(spot));
  });
});

describe('an enemy on another storey', () => {
  const lower = (x: number, z: number): Foe => ({ at: { x, y: -4, z } });

  it('straight below his floor takes no cursor, and his shot flies level', () => {
    const made = scene({ room: bare(STOREYS), at: ORIGIN, foes: [lower(0, 0)] });
    made.run(3);
    const spot = made.point(made.on());
    const floor = made.floorAt(spot);

    const { aim, slope, hit } = made.shoot();

    expect(aim).toEqual(floor);
    expect(slope).toBe(0);
    expect(hit).toEqual([]);
  });

  it.each([
    ['from the upper floor the upper one', ORIGIN, 1],
    ['from the lower floor the lower one', { x: 0, y: -4, z: 0 }, 2],
  ])('one above the other: he shoots %s', (_, at, id) => {
    const made = scene({ room: bare(STOREYS), at, foes: [FOE, lower(-3, -4)] });

    expectHit(made, at, id === 1 ? FOE.at : { ...FOE.at, y: -4 }, id);
  });
});
