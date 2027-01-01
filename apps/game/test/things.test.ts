// A cursor on a flame that the skill in hand could put out aims at the foot of it, so that the
// circle lies under it. The camera looks down, so without this it would aim behind the flame.
import type { Room, RoomBox } from '@mastema/contracts';
import { attackOf, burnableOf, type Command, type Point, type Sim, step } from '@mastema/sim';
import { FakeWorld } from '@mastema/sim/testing';
import { describe, expect, it } from 'vitest';

import { BURNABLES, CHARACTERS, entry, FEEL, PIECES, ROOMS, SKILLS } from '../src/content';
import { createFight } from '../src/duel';
import { createAim, type Spot, spotOf } from '../src/input/aim';
import { createInput } from '../src/input/input';
import { byKey, KEYS } from '../src/input/keys';
import { createThingAim } from '../src/input/things';
import { isPlaced } from '../src/render/markings/placing';
import { CAMERA_FOV, cameraAround, SCREEN_RIGHT } from '../src/render/camera';
import type { Rise } from '../src/scene/drawn-stone';
import { worldBoxesOf } from '../src/world/pieces';
import { NO_RISE } from './rooms';

type Light = Room['lights'][number];

const ASPECT = 16 / 9;
const NEAR = entry(FEEL, 'standard').aim.near;
/** The key of the Rogue's fifth skill. */
const SNUFF = 'Digit2';
const ORIGIN = { x: 0, y: 0, z: 0 };

const FLOOR: RoomBox = {
  stone: 'floor',
  centre: { x: 0, y: -0.15, z: 0 },
  size: { x: 40, y: 0.3, z: 40 },
};

const light = (x: number, z: number, y = 1.15, source = 'brazier'): Light => ({
  source,
  position: { x, y, z },
  towards: null,
  mount: source === 'torch' ? 'stand' : 'none',
  lit: true,
  carriedBy: null,
});

/** The torch in the hand of the player. */
const IN_HAND: Light = { ...light(0, 0, 1.5, 'torch'), mount: 'hand', carriedBy: 0 };

interface Scene {
  readonly lights: Light[];
  /** Where the Rogue stands. */
  readonly at?: Point;
  readonly boxes?: RoomBox[];
  readonly drawn?: (light: number) => boolean;
  readonly rise?: Rise;
  readonly burnables?: Room['burnables'];
  readonly drawnThing?: (thing: number) => boolean;
  /** In place of the Rogue, and with him. */
  readonly who?: 'rogue' | 'hunter';
  readonly others?: Room['spawns'];
  readonly doorways?: Room['doorways'];
}

/** The Rogue alone, the camera on him, and the keys and the mouse as the game wires them. */
function scene({
  lights,
  at = ORIGIN,
  boxes = [FLOOR],
  drawn = () => true,
  rise = NO_RISE,
  burnables = [],
  drawnThing = () => true,
  who = 'rogue',
  others = [],
  doorways = [],
}: Scene) {
  const room: Room = {
    id: 'floor',
    atmosphere: 'plain',
    boxes,
    pieces: [],
    lights,
    spawns: [
      {
        character: who,
        control: 'player',
        personality: who === 'rogue' ? 'average-rogue' : 'average-hunter',
        position: at,
        facing: 0,
      },
      ...others,
    ],
    areas: [],
    doorways,
    exits: [],
    treasures: [],
    finds: [],
    burnables,
    webs: [],
  };
  const sim: Sim = createFight(room, 1, new FakeWorld(worldBoxesOf(room, PIECES, BURNABLES)));
  const view = cameraAround(at);
  const aimAtThing = createThingAim({
    running: () => sim,
    player: 0,
    view,
    aspect: ASPECT,
    drawn,
    drawnThing,
    rise,
    shown: () => true,
  });
  const input = createInput({
    character: 0,
    bindings: KEYS,
    skillAt: (place) => byKey(entry(CHARACTERS, who).skills)[place],
    aimAt: createAim(ASPECT, view),
    aimAtThing,
    isPlaced: (skill) => isPlaced(entry(SKILLS, skill)),
  });
  const tick = (also: readonly Command[] = []): Command[] => {
    const commands = input.commands(sim).map((command) => ({ ...command }));
    step(sim, [...commands, ...also]);
    return commands;
  };
  const run = (ticks: number): void => {
    for (let i = 0; i < ticks; i++) tick();
  };
  /** Where a point is seen. */
  const seen = (at: Point): Spot => {
    const spot = { u: 0, v: 0 };
    if (!spotOf(view, CAMERA_FOV, ASPECT, at, spot)) throw new Error('It is behind the camera');
    return spot;
  };
  /**
   * Puts the cursor on where a point is seen, `off` of the height of the picture to the right, and
   * no further than its edge. Returns where the cursor is.
   */
  const point = (on: Point, off = 0): Spot => {
    const { u, v } = seen(on);
    const spot = { u: Math.min(1, u + off / ASPECT), v };
    input.point(spot.u, spot.v);
    return spot;
  };
  /** The point of the floor under the cursor, as for any other skill. */
  const floorAt = (spot: Spot): { x: number; z: number } => {
    const out = { x: 0, z: 0 };
    createAim(ASPECT, view)(spot, out, at.y);
    return out;
  };
  /** Where he aims while he holds the key of a skill and the cursor is on this spot. */
  const aimHolding = (key = SNUFF): { x: number; z: number } => {
    input.press(key);
    const out = { x: 0, z: 0 };
    expect(input.aimFrom(at, out)).toBe(true);
    return out;
  };
  /** He holds the key of Snuff, lets go, and it has its time. */
  const snuff = (): void => {
    input.press(SNUFF);
    run(2);
    input.release(SNUFF);
    run(60);
  };
  const lit = (): boolean[] => sim.lights.map((one) => one.lit);
  return { sim, input, tick, run, seen, point, floorAt, aimAtThing, aimHolding, snuff, lit };
}

const footOf = ({ position: { x, z } }: Light) => ({ x, z });

/** A brazier 5 m off, up and to the side on the screen. */
const BRAZIER = light(-3, -4);

describe('a cursor on a flame, while he places Snuff', () => {
  it('aims at the foot of the flame, under which the circle then lies', () => {
    const { point, aimHolding } = scene({ lights: [BRAZIER] });
    point(BRAZIER.position);

    expect(aimHolding()).toEqual(footOf(BRAZIER));
  });

  // As on the stair behind the way out: the flame is drawn on top of the stone that it lies in.
  it('goes by where the flame of a torch that lies is drawn, and aims at where it is', () => {
    const lying = light(-3, -4, 0.3, 'torch');
    const { point, floorAt, aimHolding } = scene({ lights: [lying], rise: () => 2 });
    point({ ...lying.position, y: 2.3 });
    expect(aimHolding()).toEqual(footOf(lying));

    const spot = point(lying.position);
    expect(aimHolding()).toEqual(floorAt(spot));
  });

  // The floor under the cursor lies further from the flame than the circle is wide, so that the
  // skill would miss the flame that the cursor is on.
  it('would aim well behind it without that', () => {
    const { point, floorAt } = scene({ lights: [BRAZIER] });
    const behind = floorAt(point(BRAZIER.position));
    const radius = entry(SKILLS, 'snuff').aim;
    if (radius.kind !== 'circle') throw new Error('Snuff is a circle');

    const off = Math.hypot(behind.x - BRAZIER.position.x, behind.z - BRAZIER.position.z);

    expect(off).toBeGreaterThan(radius.radius);
  });

  it('takes it near by, and aims at the floor further off', () => {
    const { point, floorAt, aimHolding } = scene({ lights: [BRAZIER] });
    for (const off of [-0.9 * NEAR, 0.9 * NEAR]) {
      point(BRAZIER.position, off);
      expect(aimHolding()).toEqual(footOf(BRAZIER));
    }
    for (const off of [-1.1 * NEAR, 1.1 * NEAR]) {
      const spot = point(BRAZIER.position, off);
      expect(aimHolding()).toEqual(floorAt(spot));
    }
  });

  it('takes of two the one that is nearer on the screen', () => {
    const other = light(BRAZIER.position.x + 0.4, BRAZIER.position.z - 0.4);
    const { point, aimHolding } = scene({ lights: [BRAZIER, other] });

    point(BRAZIER.position);
    expect(aimHolding()).toEqual(footOf(BRAZIER));
    point(other.position);
    expect(aimHolding()).toEqual(footOf(other));
  });

  it('aims at the floor without a skill in hand, and with one that does not quench', () => {
    const { point, floorAt, input, aimHolding } = scene({ lights: [BRAZIER] });
    const floor = floorAt(point(BRAZIER.position));
    const out = { x: 0, z: 0 };

    input.aimFrom(ORIGIN, out);
    expect(out).toEqual(floor);
    // Throw Sand, which is not placed and is asked for at once.
    expect(aimHolding('Digit1')).toEqual(floor);
    // Stab, which is placed.
    input.releaseAll();
    expect(aimHolding('Mouse0')).toEqual(floor);
  });

  it.each<[string, Scene]>([
    ['one that is not shown', { lights: [BRAZIER], drawn: () => false }],
    ['one that is out', { lights: [{ ...BRAZIER, lit: false }] }],
    ['one that nobody can put out', { lights: [light(-3, -4, 1.15, 'pyre')] }],
    [
      'one behind a wall',
      {
        lights: [BRAZIER],
        boxes: [
          FLOOR,
          { stone: 'wall', centre: { x: -1.5, y: 1.5, z: -2 }, size: { x: 3, y: 3, z: 0.4 } },
        ],
      },
    ],
    ['one of the storey above', { lights: [light(-3, -4, 4.5)] }],
  ])('aims at the floor for %s', (_, what) => {
    const { point, floorAt, aimHolding } = scene(what);
    const flame = what.lights[0];
    if (!flame) throw new Error('There is no flame');
    const spot = point(flame.position);

    expect(aimHolding()).toEqual(floorAt(spot));
  });

  // The picture is what is asked, so a flame past its edge takes no cursor at its edge.
  it('aims at the floor for one just past the edge of the picture', () => {
    const past = { x: SCREEN_RIGHT.x * 11.85, z: SCREEN_RIGHT.z * 11.85 };
    const flame = light(past.x, past.z);
    const { seen, point, floorAt, aimHolding } = scene({ lights: [flame] });
    const { u } = seen(flame.position);
    expect(u).toBeGreaterThan(1);
    expect((u - 1) * ASPECT).toBeLessThan(NEAR);
    const spot = point(flame.position);

    expect(aimHolding()).toEqual(floorAt(spot));
  });

  it('aims at a torch that he carries no more, once it lies, and not while it is in the air', () => {
    const { sim, run, point, floorAt, aimHolding, input, tick } = scene({ lights: [IN_HAND] });
    const torch = () => {
      const found = sim.lights[0];
      if (!found) throw new Error('There is no torch');
      return found;
    };

    run(1);
    let spot = point(torch().position);
    expect(aimHolding()).toEqual(floorAt(spot));

    input.releaseAll();
    tick([{ kind: 'aim', character: 0, x: 6, z: 0 }]);
    tick([{ kind: 'throw', character: 0 }]);
    run(20);
    expect(torch().carriedBy).toBeNull();
    spot = point(torch().position);
    expect(aimHolding()).toEqual(floorAt(spot));

    input.releaseAll();
    run(90);
    point(torch().position);
    expect(aimHolding()).toEqual({ x: torch().position.x, z: torch().position.z });
  });
});

// The whole way: the key, the cursor, the commands and the rules.
describe('Snuff with the cursor on a flame', () => {
  const round = [0, 45, 90, 135, 180, 225, 270, 315].flatMap((degrees) =>
    [1, 4, 7.9].map((far) => [degrees, far] as const),
  );

  it.each(round)('puts it out from %i degrees round it, %d m off', (degrees, far) => {
    const radians = (degrees * Math.PI) / 180;
    const flame = light(0, 0);
    const at = { x: far * Math.cos(radians), y: 0, z: far * Math.sin(radians) };
    const { point, snuff, lit } = scene({ lights: [flame], at });
    point(flame.position);

    snuff();

    expect(lit()).toEqual([false]);
  });

  // Out of range the circle is pulled in, towards the flame, and does not reach it.
  it('aims at one out of range, and the circle stops at 8 m on the way to it', () => {
    const flame = light(SCREEN_RIGHT.x * 10, SCREEN_RIGHT.z * 10);
    const { sim, input, run, point, aimHolding, lit } = scene({ lights: [flame] });
    point(flame.position);
    expect(aimHolding()).toEqual(footOf(flame));

    input.release(SNUFF);
    run(2);

    expect(attackOf(sim, 0)?.area.x).toBeCloseTo(SCREEN_RIGHT.x * 8, 9);
    expect(attackOf(sim, 0)?.area.z).toBeCloseTo(SCREEN_RIGHT.z * 8, 9);
    run(60);
    expect(lit()).toEqual([true]);
  });

  // The game says of a height what the rules say of it: aim and putting out agree on each.
  it.each([
    [-0.6, false],
    [-0.5, true],
    [2.5, true],
    [2.6, false],
  ])('takes a flame %d m over his floor: %s, as the rules put it out', (height, taken) => {
    // The floor ends before the flame, so that it is seen below it too.
    const ledge: RoomBox = {
      stone: 'floor',
      centre: { x: -9.5, y: -0.15, z: 0 },
      size: { x: 21, y: 0.3, z: 20 },
    };
    const flame = light(4, 0, height);
    const aimed = scene({ lights: [flame], boxes: [ledge] });
    aimed.point(flame.position);
    const at = aimed.aimHolding();
    expect(at.x === 4 && at.z === 0).toBe(taken);

    const told = scene({ lights: [flame], boxes: [ledge] });
    told.tick([
      { kind: 'aim', character: 0, x: 4, z: 0 },
      { kind: 'use', character: 0, skill: 'snuff' },
    ]);
    for (let i = 0; i < 60; i++) step(told.sim, []);
    expect(told.lit()).toEqual([!taken]);
  });

  it('keeps to the flame while the skill waits for him to be free', () => {
    const { sim, input, run, point, snuff, lit } = scene({ lights: [BRAZIER] });
    input.press('Mouse0');
    input.release('Mouse0');
    run(32);
    expect(attackOf(sim, 0)?.skill).toBe('stab');
    point(BRAZIER.position);

    snuff();

    expect(lit()).toEqual([false]);
  });

  it('aims at the floor again once the circle lies', () => {
    const { input, tick, run, point, floorAt, lit } = scene({ lights: [BRAZIER] });
    const floor = floorAt(point(BRAZIER.position));
    input.press(SNUFF);
    run(2);
    input.release(SNUFF);
    const asked = tick();

    const next = tick();

    expect(asked).toContainEqual({ kind: 'use', character: 0, skill: 'snuff' });
    expect(next).toContainEqual({ kind: 'aim', character: 0, ...floor });
    run(60);
    expect(lit()).toEqual([false]);
  });
});

/** A barrel where the brazier stood, 5 m off. */
const BARREL: Room['burnables'][number] = {
  kind: 'barrel',
  position: { x: BRAZIER.position.x, y: 0, z: BRAZIER.position.z },
  turn: 0,
};
/** Where the Rogue stands to set it alight by hand: 1 m from it. */
const BESIDE = { x: BARREL.position.x + 1, y: 0, z: BARREL.position.z };

describe('a cursor on a burning thing, while he places Snuff', () => {
  const footOfBarrel = { x: BARREL.position.x, z: BARREL.position.z };

  /** The Rogue beside the barrel, with his torch, and the barrel as he is told to leave it. */
  function beside(options: Partial<Scene> = {}, lasted = 61) {
    const made = scene({ lights: [IN_HAND], burnables: [BARREL], at: BESIDE, ...options });
    const thing = () => burnableOf(made.sim, 0) ?? expect.fail();
    if (lasted > 0) {
      made.tick([{ kind: 'interact', character: 0 }]);
      made.run(lasted);
    }
    /** The cursor on its flame. */
    const point = () => made.point(thing().flame);
    return { ...made, thing, on: point };
  }

  it('aims at the thing, well in front of the floor behind its flame', () => {
    const { thing, on, floorAt, aimHolding } = beside();
    expect(thing().stage).toBe('burning');
    const behind = floorAt(on());

    expect(aimHolding()).toEqual(footOfBarrel);
    const off = Math.hypot(behind.x - footOfBarrel.x, behind.z - footOfBarrel.z);
    expect(off).toBeGreaterThan(0.6);
  });

  it.each([
    ['one that is whole', {}, 0, 'whole'],
    ['one that is burnt', {}, 800, 'burnt'],
    ['one that the cut has taken', { drawnThing: () => false }, 61, 'burning'],
  ])('aims at the floor for %s', (_, options, lasted, stage) => {
    const { thing, on, floorAt, aimHolding } = beside(options, lasted);
    expect(thing().stage).toBe(stage);
    const spot = on();

    expect(aimHolding()).toEqual(floorAt(spot));
  });

  it('puts it out, with the key let go', () => {
    const { thing, on, snuff } = beside();
    on();

    snuff();

    expect(thing().stage).toBe('whole');
    expect(thing().burned).toBeGreaterThan(0);
  });
});

describe('a cursor on a door that burns, while he places Snuff', () => {
  const DOORWAY = entry(ROOMS, 'doors').doorways[0] ?? expect.fail();
  const { centre, size } = DOORWAY;

  it.each([
    ['aims at the door, through its own wood', true],
    ['aims at the floor while all of it is cut', false],
  ])('%s', (_, drawn) => {
    const made = scene({
      lights: [IN_HAND],
      doorways: [DOORWAY],
      at: { x: centre.x + size.x / 2 + 0.6, y: 0, z: centre.z },
      drawnThing: () => drawn,
    });
    // Past the input, which would let the guard key go: no button of the mouse is down.
    step(made.sim, [{ kind: 'aim', character: 0, x: centre.x, z: centre.z }]);
    // He turns to it first: a door is worked only from before it.
    for (let i = 0; i < 30; i++) step(made.sim, []);
    step(made.sim, [{ kind: 'guard', character: 0, up: true }]);
    step(made.sim, [{ kind: 'interact', character: 0 }]);
    for (let i = 0; i < 61; i++) step(made.sim, []);
    step(made.sim, [{ kind: 'guard', character: 0, up: false }]);
    const door = burnableOf(made.sim, 0) ?? expect.fail();
    expect(door.stage).toBe('burning');
    const spot = made.point(door.flame);

    expect(made.aimHolding()).toEqual(
      drawn ? { x: door.flame.x, z: door.flame.z } : made.floorAt(spot),
    );
  });
});

describe('a cursor on a thing that burns, with a bow in his hand', () => {
  /** A brazier in reach of his hand. */
  const AT_HAND = light(0.9, 0);
  const BARREL = { x: -3, y: 0, z: -4 };
  /** Half way up the barrel. */
  const ON_IT = { ...BARREL, y: 0.5 };
  const SHOT = 'quick-shot';

  function hunter(options: Partial<Scene> = {}) {
    const made = scene({
      lights: [AT_HAND],
      who: 'hunter',
      burnables: [{ kind: 'barrel', position: BARREL, turn: 0 }],
      ...options,
    });
    /** His arrow is lit at the brazier. */
    const lightArrow = (): void => {
      made.tick([
        { kind: 'aim', character: 0, x: AT_HAND.position.x, z: AT_HAND.position.z },
        { kind: 'interact', character: 0 },
      ]);
      for (let i = 0; i < 60; i++) made.tick();
    };
    /** Where the shot aims with the cursor on this point, or `null` for where the floor is. */
    const aimedAt = (on: Point): { x: number; z: number } | null => {
      const out = { x: 0, z: 0 };
      return made.aimAtThing(SHOT, made.seen(on), ORIGIN, out) ? out : null;
    };
    return { ...made, lightArrow, aimedAt };
  }

  it('aims a lit shot at it, and one that is not lit at the floor', () => {
    const { lightArrow, aimedAt } = hunter();
    expect(aimedAt(ON_IT)).toBeNull();

    lightArrow();

    expect(aimedAt(ON_IT)).toEqual({ x: BARREL.x, z: BARREL.z });
    expect(aimedAt({ x: 3, y: 0, z: -4 })).toBeNull();
  });

  it('takes none that is not drawn', () => {
    const { lightArrow, aimedAt } = hunter({ drawnThing: () => false });

    lightArrow();

    expect(aimedAt(ON_IT)).toBeNull();
  });

  it('takes none that already burns', () => {
    const { sim, tick, lightArrow, aimedAt } = hunter();
    lightArrow();
    tick([
      { kind: 'aim', character: 0, x: BARREL.x, z: BARREL.z },
      { kind: 'use', character: 0, skill: SHOT },
    ]);
    for (let i = 0; i < 120; i++) tick();
    expect(burnableOf(sim, 0)?.stage).toBe('burning');

    lightArrow();

    expect(aimedAt(ON_IT)).toBeNull();
  });

  it('takes an enemy in its place where the cursor is nearer to him', () => {
    const goblin = { x: -2, y: 0, z: -4 };
    const { lightArrow, aimedAt } = hunter({
      others: [
        {
          character: 'goblin-skirmisher',
          control: 'player',
          personality: 'goblin-skirmisher',
          position: goblin,
          facing: 0,
        },
      ],
    });

    lightArrow();

    expect(aimedAt({ ...goblin, y: 0.8 })).toEqual({ x: goblin.x, z: goblin.z });
    expect(aimedAt(ON_IT)).toEqual({ x: BARREL.x, z: BARREL.z });
  });
});
