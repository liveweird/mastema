// An archer with something close behind it: a wall, a corner, an alcove, a shut door or an edge.
// Where it can still walk back it does, and where it cannot it shoots all the same.
import type { RoomDoorway, Skill } from '@mastema/contracts';
import { describe, expect, it } from 'vitest';

import { type Box, createSim, type Sim, step } from '../../src';
import { moveFor } from '../../src/brain/options';
import type { RunningSim } from '../../src/sim';
import { FakeWorld } from '../../src/testing/fake-world';
import { placed, STAB, WARRIOR } from '../combat/fixtures';
import { ARCHER, SHOT, STRAIGHT } from '../projectiles/fixtures';
import { block, slab } from '../walks';
import { LIT, mindOf, personalityOf } from './scenes';

/** The weights of content/personalities/goblin-archer.json. */
const BOWMAN = personalityOf({
  weights: {
    approach: 0.6,
    circle: 0.8,
    retreat: 1.4,
    attack: 1.2,
    heavyAttack: 0,
    interrupt: 0,
    feint: 0.3,
    block: 0.4,
    dodge: 1,
    fetch: 1,
  },
  decideEvery: 0.15,
  parryShare: 0,
  lapses: 0,
  courage: 0.3,
  keepDistance: 9,
});
const STURDY = { ...WARRIOR, health: 10_000 };
/** Within so many ticks of the start an arrow has to fly. */
const SOON = 360;
/** For how many ticks a Warrior who sways steps one way before he steps back. */
const STEP_FOR = 12;

/** What is behind the archer, and where the Warrior stands before it. */
interface Back {
  readonly boxes: readonly Box[];
  readonly doorways?: readonly RoomDoorway[];
  readonly foe: { readonly x: number; readonly z: number };
}

/** The floor of the room. */
const FLOOR = slab(-20, 20, -20, 20, 0);
/** A wall whose face is `far` metres behind the middle of the archer. */
const wall = (far: number): Box => block(-far - 0.5, -far, -8, 8);
/** Two walls that run from `from` to the place of the archer, `side` metres to each side of it. */
const jambs = (from: number, side: number): Box[] => [
  block(from, 0, side, side + 0.5),
  block(from, 0, -side - 0.5, -side),
];

/** So far off, and so many degrees round from straight ahead of the archer. */
const at = (distance: number, degrees = 0): Back['foe'] => ({
  x: distance * Math.cos((degrees * Math.PI) / 180),
  z: distance * Math.sin((degrees * Math.PI) / 180),
});

const beforeWall = (far: number, distance: number, degrees = 0): Back => ({
  boxes: [FLOOR, wall(far)],
  foe: at(distance, degrees),
});

/** In a corner of two walls, each `far` metres off, with the Warrior across from it. */
const inCorner = (far: number, distance: number): Back => ({
  boxes: [FLOOR, wall(far), block(-far - 0.5, 8, -far - 0.5, -far)],
  foe: at(distance, 45),
});

/** In an alcove, as wide on each side as it is deep. */
const inAlcove = (far: number, distance: number): Back => ({
  boxes: [FLOOR, wall(far), ...jambs(-far, far)],
  foe: at(distance),
});

/** Before a shut door in a wall across the room, in an alcove of `side` metres to each side. */
const beforeDoor = (far: number, distance: number, side = 8): Back => ({
  boxes: [
    FLOOR,
    block(-far - 0.3, -far, -8, -0.95),
    block(-far - 0.3, -far, 0.95, 8),
    ...jambs(-far, side),
  ],
  doorways: [
    {
      centre: { x: -far - 0.15, y: 1.5, z: 0 },
      size: { x: 0.3, y: 3, z: 2 },
      between: [0, 1],
      door: 'shut',
    },
  ],
  foe: at(distance),
});

/** A floor far below, and one at 0 from `far` metres behind the archer, `side` metres to each side. */
const ledge = (far: number, side: number): Box[] => [
  slab(-20, 20, -20, 20, -2),
  { centre: { x: (20 - far) / 2, y: -1, z: 0 }, size: { x: 20 + far, y: 2, z: 2 * side } },
];

const beforeEdge = (far: number, distance: number): Back => ({
  boxes: ledge(far, 8),
  foe: at(distance),
});

/** At the end of a gangway: an edge behind it and one on each side. */
const onGangway = (far: number, distance: number): Back => ({
  boxes: ledge(far, far),
  foe: at(distance),
});

function scene({ boxes, doorways = [], foe }: Back, skills: readonly Skill[]): Sim {
  const facing = (Math.atan2(foe.z, foe.x) * 180) / Math.PI;
  const archer = placed({ stats: ARCHER, skills, control: 'brain', facing });
  return createSim({
    seed: 1,
    world: new FakeWorld(boxes),
    boxes,
    lights: LIT,
    rules: STRAIGHT,
    doorways,
    characters: [
      { ...archer, personality: BOWMAN },
      placed({ stats: STURDY, ...foe, facing: facing + 180 }),
    ],
  });
}

/**
 * Whether an arrow flies soon, or it goes for him with its knife, and from the floor that it began on.
 * The Warrior looks at it, and with `sways` steps to and fro.
 */
function attacks(back: Back, skills: readonly Skill[], sways: boolean): boolean {
  const sim = scene(back, skills);
  for (let count = 0; count < SOON; count += 1) {
    const there = sim.characters[0]?.position ?? expect.fail();
    const way = Math.floor(count / STEP_FOR) % 2 === 0 ? 1 : -1;
    step(sim, [
      { kind: 'aim', character: 1, x: there.x, z: there.z },
      { kind: 'move', character: 1, x: sways ? way : 0, z: 0, pace: 'walk' },
    ]);
    const attacked = sim.events.some(
      (event) =>
        event.kind === 'loosed' || (event.kind === 'skillStarted' && event.skill === STAB.id),
    );
    if (attacked) return there.y === 0;
  }
  return false;
}

/** From the middle of the archer to what is behind it, in metres. Its radius is 0.3 m. */
const FAR = [0.32, 0.6, 0.7, 0.8, 0.95, 1.05, 1.15, 1.35] as const;
/** How far before it the Warrior stands: within 5 m an archer has no room to shoot. */
const NEAR = [2, 3, 4, 4.5] as const;

const KINDS: readonly (readonly [string, (far: number, distance: number) => Back])[] = [
  ['a wall', beforeWall],
  ['a wall, at 20 degrees', (far, distance) => beforeWall(far, distance, 20)],
  ['a wall, at 40 degrees', (far, distance) => beforeWall(far, distance, 40)],
  ['a wall, at 60 degrees', (far, distance) => beforeWall(far, distance, 60)],
  ['a corner', inCorner],
  ['an alcove', inAlcove],
  ['a shut door', beforeDoor],
  ['a shut door in an alcove', (far, distance) => beforeDoor(far, distance, 0.95)],
  ['an edge', beforeEdge],
  ['the end of a gangway', onGangway],
];

describe.each([
  // With nothing else, it has to be an arrow.
  ['its bow alone', [SHOT]],
  // Its knife reaches 2.3 m. At 3 m it was what it thought of, and it used neither.
  ['its bow and its knife', [SHOT, STAB]],
])('an archer with something close behind it, with %s', (_, skills) => {
  it.each(KINDS)('attacks soon: %s', (_kind, back) => {
    const never = [false, true].flatMap((sways) =>
      FAR.flatMap((far) =>
        NEAR.filter((distance) => !attacks(back(far, distance), skills, sways)).map(
          (distance) =>
            `${String(far)} m behind, ${String(distance)} m before, sways ${String(sways)}`,
        ),
      ),
    );

    expect(never).toEqual([]);
  });
});

describe('an archer whom its knife does not quite reach', () => {
  /** What it would attack with, as soon as it knows of the Warrior. */
  const weapon = (back: Back): string | undefined => {
    const sim = scene(back, [SHOT, STAB]);
    for (let count = 0; count < SOON; count += 1) {
      step(sim);
      const view = (sim as RunningSim).views[0];
      // It is 0 until it has seen him.
      if (view && view.distance > 0) return moveFor(view, mindOf(sim, 0), 'attack')?.id;
    }
    return expect.fail('It never noticed him');
  };

  // Its knife reaches 2.3 m, and one step more is its own to take.
  it('keeps to its knife while it has room behind it, and draws with none', () => {
    expect(weapon({ boxes: [FLOOR], foe: at(2.8) })).toBe(STAB.id);
    expect(weapon(beforeWall(2, 2.8))).toBe(STAB.id);
    expect(weapon(beforeWall(0.8, 2.8))).toBe(SHOT.id);
  });

  it('takes its knife to one whom it reaches, with a wall behind it or none', () => {
    expect(weapon({ boxes: [FLOOR], foe: at(2) })).toBe(STAB.id);
    expect(weapon(beforeWall(0.8, 2))).toBe(STAB.id);
  });
});
