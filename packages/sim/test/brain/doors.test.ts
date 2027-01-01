// A brain and the doors (slice 16b of docs/milestones/m4-doors.md, defaults 19 to 25): it goes by
// what it believes of each, and opens the one that its way leads through.
import type { Character, RoomDoorway, Skill, UtilityPersonality } from '@mastema/contracts';
import { describe, expect, it } from 'vitest';

import {
  type Box,
  type BurnablePlacement,
  type CharacterSpawn,
  type Command,
  createSim,
  type LightPlacement,
  type Sim,
  step,
  vitalsOf,
} from '../../src';
import { putOut } from '../../src/burnables';
import { stagger } from '../../src/combat/actions';
import { createDoorQuery, createDoors, flipDoor } from '../../src/doors';
import { createNear } from '../../src/near';
import type { RunningSim } from '../../src/sim';
import { FakeWorld } from '../../src/testing/fake-world';
import { barrel, boxOf, doorThing, kindle, SCORCHING, stageOf } from '../combat/fire';
import { GOBLIN, GOBLIN_SKILLS, placed, type Placed, RULES, WARRIOR } from '../combat/fixtures';
import { source } from '../fixtures';
import { block, slab, stair } from '../walks';
import {
  anyone,
  decisionOf,
  fc,
  givenTo,
  GOBLINS,
  mindOf,
  ordersOf,
  only,
  personalityOf,
  tell,
  viewOf,
} from './scenes';

/** A hall 16 by 8 m, cut in two along x = 0 by a wall with a gap from z = -1 to 1. */
const WALLS: Box[] = [
  slab(-8.3, 8.3, -4.3, 4.3, 0),
  block(-8.3, -8, -4.3, 4.3),
  block(8, 8.3, -4.3, 4.3),
  block(-8.3, 8.3, -4.3, -4),
  block(-8.3, 8.3, 4, 4.3),
  block(-0.15, 0.15, -4.05, -0.95),
  block(-0.15, 0.15, 0.95, 4.05),
];

const doorway = (door: RoomDoorway['door'] = 'shut'): RoomDoorway => ({
  centre: { x: 0, y: 1.5, z: 0 },
  size: { x: 0.3, y: 3, z: 2 },
  between: [0, 1],
  door,
});

/** A Warrior is heard as far behind a shut door as before it, so that a test need not reckon. */
const CLEAR_EARS = { ...RULES, senses: { ...RULES.senses, door: { muffles: 0 } } };

const BRAIN = (who: Placed, personality = GOBLINS): CharacterSpawn => ({
  ...placed({ stats: GOBLIN, skills: GOBLIN_SKILLS, ...who, control: 'brain' }),
  personality,
});

const PLAYER = (who: Placed): CharacterSpawn => placed({ stats: WARRIOR, ...who });

interface Options {
  readonly door?: RoomDoorway['door'];
  readonly doorways?: readonly RoomDoorway[];
  readonly lit?: boolean;
  readonly seed?: number;
  readonly boxes?: readonly Box[];
}

function hall(characters: readonly CharacterSpawn[], options: Options = {}): Sim {
  const { door = 'shut', lit = true, seed = 1, boxes = WALLS } = options;
  const { doorways = [doorway(door)] } = options;
  const lamps = [-4, 4].map((x) => ({
    source: source({ reach: 100 }),
    position: { x, y: 2.5, z: 0 },
  }));
  return createSim({
    seed,
    world: new FakeWorld(boxes),
    boxes,
    lights: lit ? lamps : [],
    rules: CLEAR_EARS,
    characters,
    doorways,
  });
}

/** A Warrior on the far side who runs up and down, so that he is heard. */
const noise = (sim: Sim, id: number, until = 90): Command[] => {
  if (sim.tick >= until) return [{ kind: 'move', character: id, x: 0, z: 0, pace: 'walk' }];
  const z = Math.floor((sim.tick + 10) / 20) % 2 === 0 ? 1 : -1;
  // One runs only the way that one looks.
  const at = sim.characters[id]?.position ?? expect.fail();
  return [
    { kind: 'aim', character: id, x: at.x, z: at.z + 5 * z },
    { kind: 'move', character: id, x: 0, z, pace: 'run' },
  ];
};

interface Told {
  /** Each command `interact` of a brain: who, on which tick, in which stage. */
  readonly asked: { tick: number; who: number; stage: string; x: number; z: number }[];
  /** Each door that opened or shut. */
  readonly flips: { tick: number; kind: 'opened' | 'shut'; who: number }[];
}

function watch(
  sim: Sim,
  ticks: number,
  script: (sim: Sim) => readonly Command[] = () => [],
  after: (sim: Sim, told: Told) => void = () => undefined,
  told: Told = { asked: [], flips: [] },
): Told {
  for (let count = 0; count < ticks; count += 1) {
    step(sim, script(sim));
    for (const order of ordersOf(sim)) {
      if (order.kind !== 'interact') continue;
      const { x, z } = sim.characters[order.character]?.position ?? expect.fail();
      const { stage } = mindOf(sim, order.character);
      told.asked.push({ tick: sim.tick, who: order.character, stage, x, z });
    }
    for (const event of sim.events) {
      if (event.kind === 'opened' || event.kind === 'shut') {
        told.flips.push({ tick: sim.tick, kind: event.kind, who: event.character });
      }
    }
    after(sim, told);
  }
  return told;
}

const running = (sim: Sim): RunningSim => sim as RunningSim;
const isShut = (sim: Sim): boolean => running(sim).doors?.shut[0] === 1;
const knows = (sim: Sim, id: number): number => running(sim).doors?.known[id]?.[0] ?? -1;
const xOf = (sim: Sim, id: number): number => sim.characters[id]?.position.x ?? 0;
const flip = (sim: Sim): void => {
  flipDoor(running(sim).doors ?? expect.fail(), 0, sim.tick);
};
/** The ticks of a work at a door, by `RULES`. */
const WORK = 30;

const through = (sim: Sim, id: number): boolean => {
  const { x } = running(sim).characters[id]?.position ?? expect.fail();
  return x > 0.5;
};

describe('a brain’s world', () => {
  it('has the doors as it believes them', () => {
    // Both goblins look away. One is near the door and sees it open, the other does not.
    const sim = hall(
      [
        BRAIN({ x: -7, facing: 180 }),
        BRAIN({ x: -1.5, z: 0, facing: 180 }),
        PLAYER({ x: 7, z: 3 }),
      ],
      { lit: false },
    );
    const across = (world: RunningSim['world']): boolean =>
      world.lineOfSight({ x: -1, y: 1, z: 0 }, { x: 1, y: 1, z: 0 });
    step(sim);
    expect([across(sim.world), across(viewOf(sim, 0).world), across(viewOf(sim, 1).world)]).toEqual(
      [false, false, false],
    );

    flip(sim);
    step(sim);

    expect(across(sim.world)).toBe(true);
    expect(across(viewOf(sim, 0).world)).toBe(false);
    expect(across(viewOf(sim, 1).world)).toBe(true);
    // And so is each told of a door on its way.
    const onWay = (id: number): number | undefined =>
      viewOf(sim, id).doors?.before(GOBLIN, { x: -1, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }, false);
    expect([onWay(0), onWay(1)]).toEqual([0, -1]);
  });
});

describe('a brain and the door on its way', () => {
  it('goes to the handle, asks once, waits for the door and walks on', () => {
    const sim = hall([BRAIN({ x: -4, z: 0.6 }), PLAYER({ x: 3, facing: 180 })]);
    const stood: number[] = [];
    const told = watch(
      sim,
      300,
      (now) => noise(now, 1),
      (now, { asked, flips }) => {
        if (asked.length === 1 && flips.length === 0) stood.push(xOf(now, 0));
      },
    );

    const [ask] = told.asked;
    expect(told.asked).toHaveLength(1);
    expect(told.flips).toEqual([{ tick: (ask?.tick ?? 0) + WORK, kind: 'opened', who: 0 }]);
    // Within a hand’s reach of the handle, which is 1 cm off the door at its middle.
    expect(Math.hypot((ask?.x ?? 0) + 0.16, ask?.z ?? 0)).toBeLessThanOrEqual(1.5);
    // And there it stands while its hand works.
    expect(Math.max(...stood) - Math.min(...stood)).toBeLessThan(0.02);
    expect(isShut(sim)).toBe(false);
    expect(through(sim, 0)).toBe(true);
  });

  it('asks again only after the time of the work when it was broken off', () => {
    const sim = hall([BRAIN({ x: -4 }), PLAYER({ x: 3, facing: 180 })]);
    let broken = false;
    const told = watch(
      sim,
      200,
      (now) => noise(now, 1),
      (now, { asked }) => {
        if (broken || asked.length !== 1) return;
        const self = running(now).characters[0] ?? expect.fail();
        stagger(running(now), self, CLEAR_EARS, 6, null);
        broken = true;
      },
    );

    const [first, second] = told.asked;
    expect((second?.tick ?? 0) - (first?.tick ?? 0)).toBeGreaterThan(WORK);
    expect(told.flips.map(({ kind }) => kind)).toEqual(['opened']);
  });

  it('walks up to a door that it believed open, sees it and opens it', () => {
    const sim = hall([BRAIN({ x: -7.5 }), PLAYER({ x: 5, facing: 180 })], {
      door: 'open',
      lit: false,
    });
    step(sim);
    flip(sim);
    let learned = Infinity;
    const told = watch(
      sim,
      300,
      (now) => noise(now, 1),
      (now) => {
        if (knows(now, 0) === 1) learned = Math.min(learned, xOf(now, 0));
      },
    );

    // It was on its way when it saw it, from as far as it sees in the dark.
    expect(learned).toBeGreaterThan(-7);
    expect(learned).toBeLessThan(-5);
    expect(told.flips.map(({ kind, who }) => [kind, who])).toEqual([['opened', 0]]);
    expect(through(sim, 0)).toBe(true);
  });

  it('goes to a door that it believed shut, sees it open and walks through', () => {
    const sim = hall([BRAIN({ x: -7.5 }), PLAYER({ x: 2, facing: 180 })], { lit: false });
    step(sim);
    flip(sim);
    expect(knows(sim, 0)).toBe(1);
    const told = watch(sim, 300, (now) => noise(now, 1));

    expect(knows(sim, 0)).toBe(0);
    expect(told.asked).toEqual([]);
    expect(through(sim, 0)).toBe(true);
  });

  it('lets each of several who come and are in reach lay a hand on it, and all walk on', () => {
    const sim = hall([
      BRAIN({ x: -3, z: -0.6 }),
      BRAIN({ x: -3, z: 0.6 }),
      PLAYER({ x: 3, facing: 180 }),
    ]);
    const passed = new Set<number>();
    const told = watch(
      sim,
      400,
      (now) => noise(now, 2),
      (now) => {
        for (const id of [0, 1]) if (through(now, id)) passed.add(id);
      },
    );

    expect(new Set(told.asked.map(({ who }) => who))).toEqual(new Set([0, 1]));
    expect(told.flips.map(({ kind }) => kind)).toEqual(['opened']);
    expect([...passed].sort()).toEqual([0, 1]);
  });

  it('opens a door at the head of a stair', () => {
    // Treads of 0.125 m up to a landing at 1 m, and a door on the landing at x = 4.
    const boxes: Box[] = [
      ...stair(8, 0.125, 0.3),
      block(3.85, 4.15, -4, -0.95, 4),
      block(3.85, 4.15, 0.95, 4, 4),
    ];
    const high: RoomDoorway = { ...doorway(), centre: { x: 4, y: 2.5, z: 0 } };
    const sim = hall(
      [BRAIN({ x: -3 }), { ...PLAYER({ x: 7.5, facing: 180 }), position: { x: 7.5, y: 1, z: 0 } }],
      { boxes, doorways: [high] },
    );
    const told = watch(sim, 500, (now) => noise(now, 1));

    expect(told.flips.map(({ kind, who }) => [kind, who])).toEqual([['opened', 0]]);
    expect(xOf(sim, 0)).toBeGreaterThan(4.5);
  });
});

describe('which door is before one who goes from one place to another', () => {
  const walls = new FakeWorld(WALLS);
  const doors = createDoors([doorway()]) ?? expect.fail();
  const query = createDoorQuery(doors, walls, createNear(doors.doorways), doors.live);
  const body = { radius: 0.55, height: 2.1 };
  const before = (x: number, z: number, fromZ = 0, onward = false): number =>
    query.before(body, { x: -2, y: 0, z: fromZ }, { x, y: 0, z }, onward);

  it('is the shut door that its way meets', () => {
    expect(before(2, 0)).toBe(0);
    // Into the doorway itself.
    expect(before(0, 0)).toBe(0);
  });

  it('is none for a place on this side of it, however near', () => {
    // The body would reach into the door there, and the place itself does not.
    expect(before(-0.5, 0)).toBe(-1);
    expect(before(-1, 0.3)).toBe(-1);
  });

  it('is the door that keeps it from a waypoint just short of it, from where its way goes on', () => {
    expect(before(-0.5, 0, 0, true)).toBe(0);
    // It has room to stand at this one.
    expect(before(-1, 0, 0, true)).toBe(-1);
  });

  it('is none where a wall comes first or as soon, and the door for one who passes near it', () => {
    expect(before(2, 3, 3)).toBe(-1);
    // In the 5 cm where the wall and the door overlap.
    expect(before(2, 0.97, 0.97)).toBe(-1);
    // Its shoulder would meet the end of the wall, but its front meets the door first.
    expect(before(2, 0.6, 0.6)).toBe(0);
  });

  it('is none for a door that it believes open', () => {
    const open = createDoorQuery(doors, walls, createNear(doors.doorways), [undefined]);
    expect(open.before(body, { x: -2, y: 0, z: 0 }, { x: 2, y: 0, z: 0 }, false)).toBe(-1);
  });
});

const CALL: Skill = {
  ...(GOBLIN_SKILLS[0] ?? expect.fail()),
  id: 'goblin-call',
  aim: { kind: 'self' },
  call: true,
  damage: 0,
  harm: 'none',
};

describe('a broad one at a door', () => {
  it('looks at the handle, though the place that it searches lies off to the side', () => {
    // As the orc brute: at a door's face its middle is too far from the handle to find it at its
    // feet, so it has to face it.
    const broad = { ...GOBLIN, radius: 0.55, height: 2.1, eyeHeight: 1.85 };
    const sim = hall([BRAIN({ stats: broad, x: -4 }), PLAYER({ x: 0.6, z: 3.55, facing: 90 })]);
    const run = (now: Sim): Command[] =>
      now.tick < 6
        ? [{ kind: 'move', character: 1, x: 0, z: 1, pace: 'walk' }]
        : [{ kind: 'move', character: 1, x: 0, z: 0, pace: 'walk' }];
    const told: Told = { asked: [], flips: [] };
    for (let tick = 0; tick < 900 && mindOf(sim, 0).stage !== 'searching'; tick += 1) {
      watch(sim, 1, run, undefined, told);
    }
    expect(mindOf(sim, 0).stage).toBe('searching');
    // The Warrior is gone, and the goblin's place is before the shut door again.
    const [self, him] = running(sim).characters;
    Object.assign(him?.position ?? expect.fail(), { x: 7.5, z: -3.5 });
    // Within a hand's reach of the handle, and the place 60 degrees and more off to the side.
    Object.assign(self?.position ?? expect.fail(), { x: -1.2, z: 0 });
    Object.assign(self?.facing ?? expect.fail(), { x: 0.45, z: 0.893 });
    if (!isShut(sim)) flip(sim);
    const before = told.flips.length;
    watch(sim, 240, undefined, undefined, told);

    expect(told.flips.slice(before).map(({ kind }) => kind)).toEqual(['opened']);
  });
});

describe('who opens a door', () => {
  it('one that searches, heeds a call or goes back to its post does, and leaves it open', () => {
    // The caller stands beyond the door. The Warrior is far off and never heard.
    const caller = { ...PLAYER({ stats: GOBLIN, x: 3 }), skills: [CALL] };
    const sim = hall([BRAIN({ x: -4 }), caller, PLAYER({ x: 7.5, z: 3.5 })]);
    const call = (now: Sim): Command[] =>
      now.tick === 1 ? [{ kind: 'use', character: 1, skill: CALL.id }] : [];
    const told: Told = { asked: [], flips: [] };
    /** Puts the goblin back before the door, or leaves it where it is, and shuts the door. */
    const shutAt = (stage: string, x: number | null): void => {
      for (let tick = 0; tick < 2000 && mindOf(sim, 0).stage !== stage; tick += 1) {
        watch(sim, 1, call, undefined, told);
      }
      expect(mindOf(sim, 0).stage).toBe(stage);
      const self = running(sim).characters[0] ?? expect.fail();
      if (x !== null) Object.assign(self.position, { x, z: 0 });
      if (!isShut(sim)) flip(sim);
    };

    watch(sim, 200, call, undefined, told);
    expect(told.asked.map(({ stage }) => stage)).toEqual(['suspicious']);
    // It searches beyond the door, and is put back before it.
    shutAt('searching', -3);
    watch(sim, 120, call, undefined, told);
    expect(told.asked.map(({ stage }) => stage)).toEqual(['suspicious', 'searching']);
    // It gives up beyond the door, which is shut behind it, and goes home.
    shutAt('gaveUp', null);
    watch(sim, 600, call, undefined, told);

    expect(told.asked.map(({ stage }) => stage)).toEqual(['suspicious', 'searching', 'gaveUp']);
    expect(told.flips.map(({ kind }) => kind)).toEqual(['opened', 'opened', 'opened']);
    expect(isShut(sim)).toBe(false);
    expect(xOf(sim, 0)).toBeLessThan(-2);
  });

  const AFRAID: UtilityPersonality = personalityOf({ courage: 0, weights: only('flee') });

  it('one that flees does not', () => {
    // The Warrior drives it towards the door. Its one ally is far off, so it is alone and afraid.
    const nearestTo = (door: RoomDoorway['door']) => {
      const sim = hall(
        [BRAIN({ x: -3, facing: 180 }, AFRAID), PLAYER({ x: -6 }), PLAYER({ stats: GOBLIN, x: 7 })],
        { door },
      );
      let nearest = -3;
      let fled = false;
      const told = watch(sim, 300, undefined, (now) => {
        nearest = Math.max(nearest, xOf(now, 0));
        fled ||= now.events.some(({ kind }) => kind === 'fled');
      });
      expect(fled).toBe(true);
      return { nearest, told, shut: isShut(sim) };
    };

    const { nearest, told, shut } = nearestTo('shut');
    expect(told.asked).toEqual([]);
    expect(shut).toBe(true);
    expect(nearest).toBeLessThan(-0.15);
    // With the door open it runs through the doorway.
    expect(nearestTo('open').nearest).toBeGreaterThan(0.15);
  });

  it('one that roams does not', () => {
    const roams = personalityOf({ roams: true });
    let came = 0;
    for (let seed = 1; seed <= 4; seed += 1) {
      const sim = hall([BRAIN({ x: -4 }, roams), PLAYER({ x: 7.5, z: 3.5 })], { seed, lit: false });
      let nearest = -4;
      const told = watch(sim, 900, undefined, (now) => {
        nearest = Math.max(nearest, xOf(now, 0));
      });
      expect(told.asked).toEqual([]);
      expect(isShut(sim)).toBe(true);
      if (nearest > -2) came += 1;
    }
    expect(came).toBeGreaterThan(0);
  });
});

describe('in a place without doors', () => {
  it('a brain gives the commands that it gave', () => {
    const play = (doorways: readonly RoomDoorway[]) => {
      const sim = hall([BRAIN({ x: -4 }), PLAYER({ x: 3, facing: 180 })], { doorways });
      const orders: Command[] = [];
      watch(
        sim,
        400,
        (now) => noise(now, 1),
        () => orders.push(...ordersOf(sim)),
      );
      return { sim, orders };
    };
    const without = play([]);
    const withNone = play([doorway('none')]);

    expect(without.orders.length).toBeGreaterThan(20);
    expect(withNone.orders).toEqual(without.orders);
    expect(viewOf(without.sim, 0).doors).toBeNull();
    expect(viewOf(without.sim, 0).world).toBe(without.sim.world);
  });
});

/** The hall turned a quarter round: the door runs along x. */
const turned = ({ centre, size }: Box): Box => ({
  centre: { x: centre.z, y: centre.y, z: centre.x },
  size: { x: size.z, y: size.y, z: size.x },
});

describe('a brain never shuts a door', () => {
  const what = fc.record({
    who: fc.nat(1),
    act: fc.oneof(
      { weight: 3, arbitrary: fc.constant(null) },
      { weight: 3, arbitrary: fc.constant('work' as const) },
      { weight: 4, arbitrary: anyone },
    ),
  });

  it.each([
    ['the hall', false, false],
    ['the hall, the other listed first', false, true],
    ['the hall turned', true, false],
    ['the hall turned, the other listed first', true, true],
  ])('in %s, in random fights', async (_name, turn, reversed) => {
    let opened = 0;
    let shut = 0;
    await fc.assert(
      fc.property(fc.array(what, { minLength: 40, maxLength: 60 }), fc.nat(999), (orders, seed) => {
        const at = (along: number, across: number) =>
          turn ? { x: across, z: along } : { x: along, z: across };
        const cast = [
          BRAIN({ ...at(-2, -0.5) }),
          BRAIN({ ...at(-2.5, 0.8) }),
          PLAYER({ ...at(1.2, 0), facing: turn ? 270 : 180 }),
        ];
        if (reversed) cast.reverse();
        const player = reversed ? 0 : 2;
        const centre = { x: 0, y: 1.5, z: 0 };
        const sim = hall(cast, {
          seed,
          boxes: turn ? WALLS.map(turned) : WALLS,
          doorways: [turn ? turned({ ...doorway(), centre }) : doorway()].map((box) => ({
            ...doorway(),
            ...box,
          })),
        });
        let next = 0;
        watch(
          sim,
          orders.length * 20,
          (now) => {
            if (now.tick % 20 !== 0) return [];
            const given = orders[next++];
            if (!given || given.act === null) return [];
            if (given.act !== 'work') return givenTo(player, [given.act]);
            return givenTo(player, [
              { kind: 'move', x: 0, z: 0, pace: 'walk' },
              { kind: 'aim', x: 0, z: 0 },
              { kind: 'interact' },
            ]);
          },
          (now) => {
            for (const event of now.events) {
              if (event.kind !== 'opened' && event.kind !== 'shut') continue;
              const brain = event.character !== player;
              if (brain && event.kind === 'shut') expect(event).toBeNull();
              if (brain) opened += 1;
              else if (event.kind === 'shut') shut += 1;
            }
          },
        );
      }),
      { seed: 319, numRuns: 30 },
    );

    // Proof that doors were there to open.
    expect(opened).toBeGreaterThan(15);
    expect(shut).toBeGreaterThan(3);
  });
});

const FEARS: Character = { ...GOBLIN, health: 500, fearsFire: { keeps: 3, near: 5, fear: 0 } };
/** As broad as an orc, who keeps out of the flames and no farther. */
const ORC: Character = { ...GOBLIN, health: 500, radius: 0.55, height: 2.1, eyeHeight: 1.85 };
const WAITS = 'it waits for the door to burn through';
/** A door burns for 15 s. */
const BURNS = 900;

interface Burning {
  readonly doorways?: readonly RoomDoorway[];
  readonly boxes?: readonly Box[];
  /** What else can burn, after the doors. */
  readonly things?: readonly BurnablePlacement[];
  /** How many lights there are to lend to what burns. */
  readonly lights?: number;
  readonly torch?: number;
}

/** The hall of above, in a run with the rules of fire, where each doorway has a door that can burn. */
function fireHall(characters: readonly CharacterSpawn[], options: Burning = {}): Sim {
  const { doorways = [doorway()], things = [], lights = 3, torch } = options;
  const fire = SCORCHING.combat.fire ?? expect.fail();
  const boxes = [...(options.boxes ?? WALLS), ...things.map(boxOf)];
  const lamps: LightPlacement[] = [-4, 4].map((x) => ({
    source: source({ reach: 100 }),
    position: { x, y: 2.5, z: 0 },
  }));
  if (torch !== undefined) {
    lamps.push({ source: source(), position: { x: 0, y: 1.5, z: 0 }, carriedBy: torch });
  }
  return createSim({
    seed: 1,
    world: new FakeWorld(boxes),
    boxes,
    lights: lamps,
    rules: {
      ...SCORCHING,
      senses: CLEAR_EARS.senses,
      combat: { ...SCORCHING.combat, fire: { ...fire, lights } },
    },
    characters,
    doorways,
    burnables: [...doorways.map(doorThing), ...things],
  });
}

/** How far from the middle of the door at x = `x` it is, seen from above. */
const off = (sim: Sim, id: number, x = 0): number => {
  const at = sim.characters[id]?.position ?? expect.fail();
  return Math.hypot(at.x - x, at.z);
};

/** Each goblin is told on every tick that the Warrior is there, beyond the door. */
const alerted =
  (warrior: number, ...goblins: number[]) =>
  (sim: Sim): Command[] => {
    const place = sim.characters[warrior]?.position ?? expect.fail();
    for (const id of goblins) tell(sim, 'alerted', place, id, warrior);
    return [];
  };

const HIM: Placed = { x: 5, facing: 180 };

describe('a brain and a door that burns', () => {
  it('sets no door alight, though it holds a lit torch at one', () => {
    const sim = fireHall([BRAIN({ stats: FEARS, x: -4 }), PLAYER(HIM)], { torch: 0 });
    let lit = 0;
    const told = watch(sim, 200, alerted(1, 0), (now) => {
      lit += now.events.filter(({ kind }) => kind === 'ignited').length;
    });

    expect(told.flips.map(({ kind }) => kind)).toEqual(['opened']);
    expect(lit).toBe(0);
    expect(stageOf(sim)).toBe('whole');
  });

  it.each([
    ['a goblin, which keeps 3 m off', FEARS, 3.05],
    ['an orc, which keeps out of the flames', ORC, 1.05],
  ])('has %s come to the rim, look at the door and wait', (_, stats, room) => {
    const sim = fireHall([BRAIN({ stats, x: -6 }), PLAYER(HIM)]);
    kindle(sim);
    const places: number[] = [];
    const told = watch(sim, 500, alerted(1, 0), (now) => {
      if (now.tick > 300) places.push(off(now, 0));
    });

    expect(told.asked).toEqual([]);
    expect(Math.min(...places)).toBeGreaterThan(room - 0.1);
    expect(Math.max(...places)).toBeLessThanOrEqual(room + 0.01);
    const { facing } = sim.characters[0] ?? expect.fail();
    expect(facing.x).toBeGreaterThan(0.99);
    expect(decisionOf(sim, 0).scores.approach).toEqual({ score: 0, why: WAITS });
  });

  it('waits on its way to a noise beyond it too, before it is alerted', () => {
    const sim = fireHall([BRAIN({ stats: FEARS, x: -6 }), PLAYER(HIM)]);
    kindle(sim);
    let nearest = Infinity;
    const told = watch(
      sim,
      600,
      (now) => noise(now, 1),
      (now) => {
        nearest = Math.min(nearest, off(now, 0));
      },
    );

    expect(told.asked).toEqual([]);
    expect(nearest).toBeGreaterThan(2.95);
    expect(nearest).toBeLessThan(3.1);
  });

  it('comes through once it has burnt through, and so does the one beside it', () => {
    const sim = fireHall([
      BRAIN({ stats: FEARS, x: -6, z: -0.6 }),
      BRAIN({ stats: FEARS, x: -6, z: 0.6 }),
      PLAYER(HIM),
    ]);
    kindle(sim);
    const passed = new Set<number>();
    watch(sim, BURNS + 180, alerted(2, 0, 1), (now) => {
      for (const id of [0, 1]) if (through(now, id)) passed.add(id);
    });

    expect(stageOf(sim)).toBe('burnt');
    expect([...passed].sort()).toEqual([0, 1]);
    // What it saw of the fire it has seen to be gone.
    expect(viewOf(sim, 0).seen.count).toBe(0);
  });

  it('comes through two of them whose circles overlap', () => {
    const second: RoomDoorway = { ...doorway(), centre: { x: 2.4, y: 1.5, z: 0 }, between: [1, 2] };
    const boxes = [...WALLS, block(2.25, 2.55, -4.05, -0.95), block(2.25, 2.55, 0.95, 4.05)];
    const sim = fireHall(
      [BRAIN({ stats: FEARS, x: -6 }), BRAIN({ stats: FEARS, x: 1.2 }), PLAYER(HIM)],
      { boxes, doorways: [doorway(), second] },
    );
    kindle(sim, 0);
    kindle(sim, 1);
    const passed = new Set<number>();
    watch(sim, BURNS + 300, alerted(2, 0, 1), (now) => {
      for (const id of [0, 1]) if (xOf(now, id) > 2.9) passed.add(id);
    });

    expect([...passed].sort()).toEqual([0, 1]);
  });

  it('opens it once it has seen that it was put out', () => {
    const sim = fireHall([BRAIN({ stats: FEARS, x: -6 }), PLAYER(HIM)]);
    kindle(sim);
    const told = watch(sim, 300, alerted(1, 0));
    expect(viewOf(sim, 0).seen.count).toBe(1);

    putOut(running(sim), 0);
    watch(sim, 30, alerted(1, 0), undefined, told);
    // The door hides its middle again, where the flame was.
    expect(viewOf(sim, 0).seen.count).toBe(0);
    watch(sim, 180, alerted(1, 0), undefined, told);

    expect(told.flips.map(({ kind }) => kind)).toEqual(['opened']);
    expect(through(sim, 0)).toBe(true);
  });

  it('is scorched where it did not know, steps out and remembers', () => {
    // With no light to lend, the door burns unseen.
    const sim = fireHall([BRAIN({ stats: FEARS, x: -0.8 }), PLAYER(HIM)], { lights: 0 });
    kindle(sim);
    let scorched = -1;
    watch(sim, 120, alerted(1, 0), (now) => {
      if (scorched < 0 && now.events.some(({ kind }) => kind === 'afflicted')) scorched = now.tick;
    });
    expect(scorched).toBeGreaterThan(-1);
    expect(off(sim, 0)).toBeGreaterThan(0.9);
    const { health } = vitalsOf(sim, 0);

    const told = watch(sim, 300, alerted(1, 0));
    expect(told.asked).toEqual([]);
    expect(vitalsOf(sim, 0).health).toBe(health);

    // It comes through once it no longer remembers, at the latest.
    watch(sim, 2 * BURNS, alerted(1, 0));
    expect(through(sim, 0)).toBe(true);
  });

  it('finds no work where it walks up to one unseen, and goes on once it is gone', () => {
    const sim = fireHall([BRAIN({ stats: FEARS, x: -4 }), PLAYER(HIM)], { lights: 0 });
    kindle(sim);
    const told = watch(sim, 300, alerted(1, 0));
    expect(told.asked.length).toBeGreaterThan(0);
    expect(told.flips).toEqual([]);

    watch(sim, BURNS, alerted(1, 0), undefined, told);
    expect(through(sim, 0)).toBe(true);
  });

  it('takes a door that burnt down unseen to be shut until it sees the handle', () => {
    const sim = fireHall([BRAIN({ stats: FEARS, x: -7, facing: 180 }), PLAYER(HIM)], { lights: 0 });
    kindle(sim);
    watch(sim, BURNS + 30);
    expect(isShut(sim)).toBe(false);
    expect(knows(sim, 0)).toBe(1);

    const told = watch(sim, 400, alerted(1, 0));
    expect(knows(sim, 0)).toBe(0);
    expect(told.asked).toEqual([]);
    expect(through(sim, 0)).toBe(true);
  });

  /** One that was scorched by the door, and has stepped out and seen its light since. */
  const scorched = (): Sim => {
    const sim = fireHall([BRAIN({ stats: FEARS, x: -0.8 }), PLAYER(HIM)]);
    kindle(sim);
    let felt = false;
    watch(sim, 300, alerted(1, 0), (now) => {
      felt ||= now.events.some(({ kind }) => kind === 'afflicted');
    });
    expect(felt).toBe(true);
    expect(viewOf(sim, 0).seen.count).toBe(1);
    return sim;
  };

  it('waits still at the rim where it was scorched there and sees it', () => {
    const sim = scorched();
    const places: number[] = [];
    const told = watch(sim, 400, alerted(1, 0), (now) => {
      places.push(off(now, 0));
    });

    expect(told.asked).toEqual([]);
    // Where it stops running out: 0.3 m inside the 3 m that it keeps.
    expect(Math.min(...places)).toBeGreaterThan(2.7);
    expect(Math.max(...places) - Math.min(...places)).toBeLessThan(0.1);
    expect(decisionOf(sim, 0).scores.approach).toEqual({ score: 0, why: WAITS });
  });

  it('opens it soon after it was put out, though it was scorched there', () => {
    const sim = scorched();
    putOut(running(sim), 0);
    const told = watch(sim, 240, alerted(1, 0));

    expect(told.flips.map(({ kind }) => kind)).toEqual(['opened']);
    expect(through(sim, 0)).toBe(true);
  });

  it('walks through soon after it has burnt through, though it was scorched there', () => {
    const sim = scorched();
    const { fuel } = running(sim).burnables ?? expect.fail();
    fuel[0] = 30;
    watch(sim, 240, alerted(1, 0));

    expect(stageOf(sim)).toBe('burnt');
    expect(through(sim, 0)).toBe(true);
  });

  it('has two from the same side both wait at one door, and both go through after', () => {
    const sim = fireHall([
      BRAIN({ stats: FEARS, x: -6, z: -0.6 }),
      BRAIN({ stats: FEARS, x: -6, z: 0.6 }),
      PLAYER(HIM),
    ]);
    kindle(sim);
    const places: number[][] = [[], []];
    watch(sim, 600, alerted(2, 0, 1), (now) => {
      if (now.tick > 400) for (const id of [0, 1]) places[id]?.push(off(now, id));
    });
    for (const [id, seen] of places.entries()) {
      expect(Math.min(...seen)).toBeGreaterThan(2.95);
      expect(Math.max(...seen)).toBeLessThan(4);
      expect(Math.max(...seen) - Math.min(...seen)).toBeLessThan(0.3);
      expect(decisionOf(sim, id).scores.approach).toEqual({ score: 0, why: WAITS });
    }
    const passed = new Set<number>();
    watch(sim, BURNS - 600 + 240, alerted(2, 0, 1), (now) => {
      for (const id of [0, 1]) if (through(now, id)) passed.add(id);
    });
    expect([...passed].sort()).toEqual([0, 1]);
  });

  it('walks round a friend who waits before it, and comes up beside him', () => {
    const sim = fireHall([
      BRAIN({ stats: FEARS, x: -3.1 }),
      BRAIN({ stats: FEARS, x: -6 }),
      PLAYER(HIM),
    ]);
    kindle(sim);
    // The one in front has seen the fire and stepped back to where he waits.
    watch(sim, 40, alerted(2, 0, 1));
    const { x, z } = sim.characters[0]?.position ?? expect.fail();
    watch(sim, 360, alerted(2, 0, 1));

    const at = sim.characters[0]?.position ?? expect.fail();
    expect(Math.hypot(at.x - x, at.z - z)).toBeLessThan(0.05);
    expect(off(sim, 1)).toBeLessThanOrEqual(3.07);
  });

  // The corridors of the dungeons are 3 m wide. In a narrower one the broad would pace: BACKLOG.md.
  it.each([
    ['goblin', FEARS],
    ['orc', ORC],
  ] as const)(
    'stands still, a second %s in a corridor behind one who waits before it',
    (_, stats) => {
      const sim = fireHall([BRAIN({ stats, x: -3.1 }), BRAIN({ stats, x: -6 }), PLAYER(HIM)], {
        boxes: [...WALLS, block(-8, -0.15, -4, -1.5), block(-8, -0.15, 1.5, 4)],
      });
      kindle(sim);
      watch(sim, 300, alerted(2, 0, 1));
      const { x, z } = sim.characters[1]?.position ?? expect.fail();
      let farthest = 0;
      watch(sim, 300, alerted(2, 0, 1), (now) => {
        const at = now.characters[1]?.position ?? expect.fail();
        farthest = Math.max(farthest, Math.hypot(at.x - x, at.z - z));
      });

      expect(farthest).toBeLessThan(0.05);
    },
  );

  it('goes round another fire on its way to one, as anywhere', () => {
    const other = barrel(-3.5, 1.2, 0, { lasts: 60, warms: 10_000 });
    const sim = fireHall([BRAIN({ stats: FEARS, x: -5.9, z: -1.5 }), PLAYER(HIM)], {
      things: [other],
    });
    kindle(sim, 0);
    kindle(sim, 1);
    let nearest = Infinity;
    watch(
      sim,
      400,
      (now) => noise(now, 1),
      (now) => {
        const { x, z } = now.characters[0]?.position ?? expect.fail();
        nearest = Math.min(nearest, Math.hypot(x + 3.5, z - 1.2));
      },
    );

    // It keeps 3 m off: walked into straight, it would be shy of it and walk in again.
    expect(nearest).toBeGreaterThan(2.95);
  });

  it('takes no crate to burn for the light of a door near it', () => {
    const crate = barrel(-1.2, -1.4, 0, { lasts: 60, warms: 10_000 });
    const sim = fireHall([BRAIN({ stats: ORC, x: -6 }), PLAYER(HIM)], { things: [crate] });
    kindle(sim);
    watch(sim, 100, alerted(1, 0));

    expect(stageOf(sim, 1)).toBe('whole');
    expect(viewOf(sim, 0).fires.list.map(({ x }) => x)).toEqual([0]);
  });

  it('takes no door to burn for a fire that burns near it', () => {
    const near = barrel(-1.2, -1.4, 0, { lasts: 60 });
    const sim = fireHall([BRAIN({ stats: ORC, x: -6 }), PLAYER(HIM)], { things: [near] });
    kindle(sim, 1);
    const told = watch(sim, 300, alerted(1, 0));

    expect(stageOf(sim, 1)).toBe('burning');
    expect(told.flips.map(({ kind }) => kind)).toEqual(['opened']);
    expect(viewOf(sim, 0).fires.list.map(({ x }) => x)).not.toContain(0);
  });
});
