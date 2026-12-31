// An archer with something close behind it: a wall, a corner, an alcove, a shut door or an edge.
// Where it can still walk back it does, and where it cannot it shoots all the same. With a friend in
// the line of its shot and no way out to either side either, it takes its knife.
import type { RoomDoorway, Skill } from '@mastema/contracts';
import { describe, expect, it } from 'vitest';

import { type Box, createSim, type LightPlacement, type Sim, step } from '../../src';
import { moveFor } from '../../src/brain/options';
import type { RunningSim } from '../../src/sim';
import { FakeWorld } from '../../src/testing/fake-world';
import { GOBLIN, placed, STAB, WARRIOR } from '../combat/fixtures';
import { ARCHER, ARCHERY, SHOT } from '../projectiles/fixtures';
import { effect } from '../effects/fixtures';
import { source } from '../fixtures';
import { block, slab } from '../walks';
import { decisionOf, LIT, mindOf, personalityOf } from './scenes';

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
/** With what a fire does. */
const BURNING = {
  ...ARCHERY,
  effects: { ...ARCHERY.effects, scorched: effect('scorched', { lasts: 1 }) },
};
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
    rules: ARCHERY,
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

/** How far before the archer a friend of its side stands, in the line to the Warrior. */
const FRIEND = 1;
const WAITS = 'it stands its ground behind its friend';

/** Where it has no way back and none to either side. */
const SHUT_IN: readonly (readonly [string, (far: number, distance: number) => Back])[] = [
  ['a corner', inCorner],
  ['an alcove', inAlcove],
  ['a dead end before a shut door', (far, distance) => beforeDoor(far, distance, 0.95)],
  ['the end of a gangway', onGangway],
];
/** From the middle of the archer to what shuts it in, in metres. */
const CLOSE = [0.32, 0.6, 0.8] as const;

interface Cast {
  readonly sim: Sim;
  readonly archer: number;
  readonly foe: number;
  readonly friend: number;
}

interface Given {
  readonly skills?: readonly Skill[];
  readonly lights?: readonly LightPlacement[];
}

/** As `scene`, with a friend of the archer in its line. With `foeFirst` the archer is listed last. */
function cornered(
  { boxes, doorways = [], foe }: Back,
  foeFirst: boolean,
  { skills = [SHOT, STAB], lights = LIT }: Given = {},
): Cast {
  const share = FRIEND / Math.hypot(foe.x, foe.z);
  const facing = (Math.atan2(foe.z, foe.x) * 180) / Math.PI;
  const it = { ...placed({ stats: ARCHER, skills, control: 'brain', facing }) };
  const characters = [
    { ...it, personality: BOWMAN },
    placed({ stats: STURDY, ...foe, facing: facing + 180 }),
    placed({ stats: GOBLIN, x: foe.x * share, z: foe.z * share, facing }),
  ];
  if (foeFirst) characters.reverse();
  const sim = createSim({
    seed: 1,
    world: new FakeWorld(boxes),
    boxes,
    lights,
    rules: BURNING,
    doorways,
    characters,
  });
  return foeFirst ? { sim, archer: 2, foe: 1, friend: 0 } : { sim, archer: 0, foe: 1, friend: 2 };
}

/** What the archer began over so many ticks: its stabs and its arrows. */
function deeds({ sim, archer }: Cast, ticks: number): { stabs: number; shots: number } {
  let stabs = 0;
  let shots = 0;
  for (let count = 0; count < ticks; count += 1) {
    step(sim);
    for (const event of sim.events) {
      if (event.kind === 'loosed' && event.character === archer) shots += 1;
      if (event.kind === 'skillStarted' && event.character === archer && event.skill === STAB.id) {
        stabs += 1;
      }
    }
  }
  return { stabs, shots };
}

describe.each([
  ['the archer listed first', false],
  ['the archer listed last', true],
])('an archer shut in with a friend in its line, %s', (_, foeFirst) => {
  it.each(SHUT_IN)('stabs a foe whom its knife reaches: %s', (_kind, back) => {
    for (const far of CLOSE) {
      for (const distance of [1.8, 2.1]) {
        const { stabs, shots } = deeds(cornered(back(far, distance), foeFirst), 180);

        expect({ far, distance, stabbed: stabs > 0, shots }).toEqual({
          far,
          distance,
          stabbed: true,
          shots: 0,
        });
      }
    }
  });

  it.each(SHUT_IN)('waits for one further off and looks at him: %s', (_kind, back) => {
    for (const far of CLOSE) {
      for (const distance of [3, 4.5, 10]) {
        const cast = cornered(back(far, distance), foeFirst);
        const { sim, archer, foe } = cast;
        const me = sim.characters[archer] ?? expect.fail();
        const him = sim.characters[foe] ?? expect.fail();
        // It has to have noticed them first.
        deeds(cast, 60);
        const stood = { ...me.position };
        let strayed = 0;
        let turned = 0;
        let looked = 1;
        let facing = { ...me.facing };
        const done = { stabs: 0, shots: 0 };
        for (let count = 0; count < 240; count += 1) {
          const { stabs, shots } = deeds(cast, 1);
          done.stabs += stabs;
          done.shots += shots;
          const { x, z } = me.position;
          strayed = Math.max(strayed, Math.hypot(x - stood.x, z - stood.z));
          turned = Math.max(turned, Math.hypot(me.facing.x - facing.x, me.facing.z - facing.z));
          facing = { ...me.facing };
          const dx = him.position.x - x;
          const dz = him.position.z - z;
          looked = Math.min(looked, (facing.x * dx + facing.z * dz) / Math.hypot(dx, dz));
        }

        expect({ far, distance, ...done, why: decisionOf(sim, archer).why }).toEqual({
          far,
          distance,
          stabs: 0,
          shots: 0,
          why: WAITS,
        });
        expect(strayed).toBeLessThan(0.01);
        expect(turned).toBeLessThan(0.001);
        expect(looked).toBeGreaterThan(0.999);
      }
    }
  });

  it.each(SHUT_IN)('shoots again once its friend leaves the line: %s', (_kind, back) => {
    const cast = cornered(back(0.6, 4), foeFirst);
    const friend = cast.sim.characters[cast.friend] ?? expect.fail();
    expect(deeds(cast, 180).shots).toBe(0);

    // Out of the line, whatever it stands over: a body does not fall by itself.
    Object.assign(friend.position, { x: 1.5, z: 6 });

    expect(deeds(cast, 120).shots).toBeGreaterThan(0);
  });
});

/** Why it does what it does, on each of so many ticks after it has noticed them. */
function reasons({ sim, archer }: Cast, ticks: number): Set<string> {
  const said = new Set<string>();
  while (sim.tick < 30) step(sim);
  for (let count = 0; count < ticks; count += 1) {
    step(sim);
    said.add(decisionOf(sim, archer).why);
  }
  return said;
}

/** With a wall behind it and one along its side towards `side` of z, and nothing on the other. */
const inNook =
  (side: 1 | -1) =>
  (far: number, distance: number): Back => ({
    boxes: [
      FLOOR,
      wall(far),
      side === 1 ? block(-far - 0.5, 8, far, far + 0.5) : block(-far - 0.5, 8, -far - 0.5, -far),
    ],
    foe: at(distance),
  });

describe('an archer with a friend in its line', () => {
  it.each([
    ['both sides', (far: number, distance: number) => beforeWall(far, distance)],
    ['its side towards −z', inNook(1)],
    ['its side towards +z', inNook(-1)],
  ])('is not shut in with a way open to %s', (_, back) => {
    expect(reasons(cornered(back(0.6, 4), false), 240)).not.toContain(WAITS);
  });

  it.each(SHUT_IN)('does not wait with a bow alone, for it has no blade: %s', (_, back) => {
    expect(reasons(cornered(back(0.6, 4), false, { skills: [SHOT] }), 240)).not.toContain(WAITS);
  });

  it('is shut in by a fire behind it as by a wall, and walks out of one that burns it', () => {
    const fireAt = (x: number): readonly LightPlacement[] => [
      ...LIT,
      {
        source: source({ burns: { radius: 0.9, edge: 0.45, effect: 'scorched' } }),
        position: { x, y: 1, z: 0 },
      },
    ];
    const sides: Back = { boxes: [FLOOR, ...jambs(-3, 0.6)], foe: at(4) };
    const behind = cornered(sides, false, { lights: fireAt(-1.3) });
    // Its back is to the middle of it: from the middle itself every way leads out.
    const under = cornered(sides, false, { lights: fireAt(-0.5) });

    expect(reasons(behind, 60)).toContain(WAITS);

    expect(reasons(under, 240)).not.toContain(WAITS);
    const { x, z } = under.sim.characters[under.archer]?.position ?? expect.fail();
    expect(Math.hypot(x + 0.5, z)).toBeGreaterThan(0.9);
  });
});
