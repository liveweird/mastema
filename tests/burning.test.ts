// Creatures that burn, with the real numbers (docs/design/light.md#creatures-that-burn): the same for
// every class, enemy and level, and every brain of the game rolls it out.
import type { Room } from '@mastema/contracts';
import {
  burnableOf,
  CLEARANCE,
  createSim,
  isAlight,
  secondsToTicks,
  type Setup,
  type Sim,
  step,
} from '@mastema/sim';
import { describe, expect, it } from 'vitest';

import {
  BURNABLES,
  CHARACTERS,
  COMBAT_RULES,
  EFFECTS,
  entry,
  LEVELS,
  LIGHT_SOURCES,
  PERSONALITIES,
  PIECES,
  ROOMS,
} from '../apps/game/src/content';
import { setupOf } from '../apps/game/src/duel';
import type { LevelName } from '../apps/game/src/level';
import { worldBoxesOf } from '../apps/game/src/world/pieces';
import { ignite } from '../packages/sim/src/burnables';
import { reachOf } from '../packages/sim/src/fires';
import type { RunningSim } from '../packages/sim/src/sim';
import { FakeWorld } from '../packages/sim/src/testing/fake-world';

const { catches } = entry(COMBAT_RULES, 'rules').fire;
const room: Room = entry(ROOMS, 'fire');
/** Those whom a player plays. */
const OURS = new Set(['warrior', 'rogue', 'hunter']);
const PYRE = {
  source: 'pyre',
  position: { x: 0, y: 1.2, z: 0 },
  lit: true,
  mount: 'none' as const,
  towards: null,
  carriedBy: null,
};

/**
 * The hall of the room of fire with nothing in it but a pyre in the middle, in which one stands, and a
 * dummy for his foe in the corner that is farthest from where he goes: a brain without a foe rests.
 */
function inPyre(
  character: string,
  { level = 'normal', personality }: { level?: LevelName; personality?: string } = {},
): Sim {
  const hall: Room = {
    ...room,
    burnables: [],
    lights: [PYRE],
    spawns: [
      {
        character,
        control: personality === undefined ? 'player' : 'brain',
        personality: personality ?? 'training-dummy',
        position: { x: 0, y: 0, z: 0 },
        facing: 0,
      },
      {
        character: OURS.has(character) ? 'goblin-skirmisher' : 'warrior',
        control: 'brain',
        personality: 'training-dummy',
        position: { x: -6.5, y: 0, z: -4 },
        facing: 180,
      },
    ],
  };
  const setup: Setup = setupOf(hall, 1, undefined, level);
  return createSim({ ...setup, world: new FakeWorld(worldBoxesOf(hall, PIECES, BURNABLES)) });
}

/** Holds the first of the two at a place for so many ticks, and gives what was told of him. */
function hold(sim: Sim, x: number, ticks: number) {
  const told: (readonly [tick: number, kind: string, effect: string, damage: number])[] = [];
  const [body] = sim.characters;
  for (let tick = 0; tick < ticks; tick += 1) {
    Object.assign(body?.position ?? {}, { x, z: 0 });
    step(sim);
    for (const event of sim.events) {
      if ('character' in event && event.character !== 0) continue;
      if (event.kind === 'hurt') told.push([sim.tick, event.kind, event.effect, event.damage]);
      if (event.kind === 'afflicted' || event.kind === 'relieved') {
        told.push([sim.tick, event.kind, event.effect, 0]);
      }
    }
  }
  return told;
}

/**
 * What burning has done to the first of a run on the last tick: the health that it took, and how often
 * he caught it and a dodge rolled it out. Blows reach him too, so his health alone tells nothing.
 */
function ofBurning(sim: Sim) {
  const own = sim.events.filter((event) => 'character' in event && event.character === 0);
  const burning = own.filter((event) => 'effect' in event && event.effect === catches.effect);
  const dodged = own.some(({ kind }) => kind === 'dodged');
  return {
    lost: burning.reduce((all, event) => all + (event.kind === 'hurt' ? event.damage : 0), 0),
    caught: burning.filter(({ kind }) => kind === 'afflicted').length,
    rolled: dodged ? burning.filter(({ kind }) => kind === 'relieved').length : 0,
  };
}

/** For 1.2 s in the fire, and then 5 s out of it. */
const burnt = (sim: Sim) => [...hold(sim, 0, 72), ...hold(sim, 4, 300)];

describe('burning, by the numbers of content', () => {
  it('takes 5 health a second for 5 s, and a dodge takes it off', () => {
    expect(entry(EFFECTS, catches.effect)).toMatchObject({
      harm: { health: 5, every: 1 },
      lasts: 5,
      rolledOut: true,
      bandage: false,
    });
  });

  it('is the same for every class and enemy, on every level', () => {
    const first = burnt(inPyre('warrior'));
    expect(first.filter(([, , effect]) => effect === 'burning').map(([, kind]) => kind)).toEqual([
      'afflicted',
      'hurt',
      'hurt',
      'hurt',
      'hurt',
      'hurt',
      'hurt',
      'relieved',
    ]);

    for (const character of Object.keys(CHARACTERS)) {
      for (const level of Object.keys(LEVELS) as LevelName[]) {
        expect(burnt(inPyre(character, { level })), `${character}, ${level}`).toEqual(first);
      }
    }
  });
});

describe('every brain of the game', () => {
  /** Whom each plays: the enemies by their own names, and the bots of the classes. */
  const PLAYS: Readonly<Record<string, string>> = {
    'average-player': 'warrior',
    'average-rogue': 'rogue',
    'average-hunter': 'hunter',
    'late-rogue': 'rogue',
    'late-hunter': 'hunter',
  };
  const brains = Object.entries(PERSONALITIES).filter(([, { brain }]) => brain !== 'dummy');

  it.each(brains.map(([id]) => id))('rolls it out once it is out of the fire: %s', (id) => {
    const sim = inPyre(PLAYS[id] ?? id, { personality: id });
    hold(sim, 0, 72);
    expect(isAlight(sim, 0)).toBe(true);
    hold(sim, 4, 1);

    let rolled = 0;
    // No later than its reaction and what it may have begun just before.
    for (let tick = 0; tick < 60; tick += 1) {
      step(sim);
      rolled += sim.events.filter((e) => e.kind === 'dodged' && e.character === 0).length;
    }

    expect(rolled).toBe(1);
    expect(isAlight(sim, 0)).toBe(false);
  });
});

describe('a brain at its post beside a barrel that is set alight', () => {
  const { lasts } = entry(BURNABLES, 'barrel');
  const burns = entry(LIGHT_SOURCES, 'wood-fire').burns ?? expect.fail();

  /** The hall with one barrel in the middle, and one as near to it as its body lets it stand. */
  function beside(character: string, personality: string): Sim {
    const barrel = { kind: 'barrel', position: { x: 0, y: 0, z: 0 }, turn: 0 as const };
    const hall: Room = {
      ...room,
      burnables: [barrel],
      lights: [],
      spawns: [
        {
          character,
          control: 'brain',
          personality,
          position: { x: 0.37 + entry(CHARACTERS, character).radius, y: 0, z: 0 },
          facing: 0,
        },
        {
          character: OURS.has(character) ? 'goblin-skirmisher' : 'warrior',
          control: 'brain',
          personality: 'training-dummy',
          position: { x: -6.5, y: 0, z: -4 },
          facing: 180,
        },
      ],
    };
    const setup: Setup = setupOf(hall, 1);
    return createSim({ ...setup, world: new FakeWorld(worldBoxesOf(hall, PIECES, BURNABLES)) });
  }

  it.each([
    ['goblin-skirmisher', 'goblin-skirmisher'],
    ['goblin-archer', 'goblin-archer'],
    ['orc-warrior', 'orc-warrior'],
    ['orc-brute', 'orc-brute'],
    ['warrior', 'average-player'],
  ])('steps out of its flames, and rolls it out: %s', (character, personality) => {
    const sim = beside(character, personality);
    const thinks = entry(PERSONALITIES, personality);
    if (thinks.brain !== 'utility') expect.fail();
    const reaction = secondsToTicks(thinks.reaction);
    const [body] = sim.characters;
    const reach = reachOf(burns, body?.stats.radius ?? 0);
    const off = (): number => Math.hypot(body?.position.x ?? 0, body?.position.z ?? 0);
    const inside = (): boolean => off() <= reach;
    ignite(sim as RunningSim, 0, -1);
    const lit = sim.tick;
    let late = 0;
    const burnt = { lost: 0, caught: 0, rolled: 0 };
    while (sim.tick < lit + secondsToTicks(lasts)) {
      step(sim);
      // The tick to feel them, its reaction, and half a second to get out.
      if (sim.tick > lit + 1 + reaction + 30 && inside()) late += 1;
      const now = ofBurning(sim);
      burnt.lost += now.lost;
      burnt.caught += now.caught;
      burnt.rolled += now.rolled;
    }

    expect({ late, dead: body?.dead }).toEqual({ late: 0, dead: false });
    // It catches once, and rolls it out before the first harm.
    expect(burnt).toEqual({ lost: 0, caught: 1, rolled: 1 });
    expect(isAlight(sim, 0)).toBe(false);
    // One that fears fire goes on until it is about as far as it keeps off.
    if ((body?.stats.fearsFire?.keeps ?? 0) > 0) expect(off()).toBeGreaterThanOrEqual(2.7);
  });
});

// Where the piles stand: a post against a wall or in a corner, or among barrels.
describe('a brain with little room round it as a barrel is set alight', () => {
  const { lasts } = entry(BURNABLES, 'barrel');
  /** The inner faces of the hall's walls, towards -x and -z. */
  const WALL = { x: -7.75, z: -5.75 };
  /** Half a barrel and what it keeps off a wall or a body. */
  const HALF = 0.37;
  // No body comes nearer to a wall than its clearance.
  const GAPS = [CLEARANCE, 0.02, 0.05, 0.1, 0.15, 0.18, 0.2, 0.25, 0.3];
  /** Half a second to get out. */
  const WALK = 30;

  type Flat = readonly [x: number, z: number];

  /** Where the brain stands, and the barrels round it, the first of which is set alight. */
  type Place = (radius: number, gap: number) => { post: Flat; barrels: readonly Flat[] };

  const off = (radius: number): number => HALF + radius;
  const flush = (at: number, wall: number): number => Math.max(at, wall + HALF);

  const PLACES: Readonly<Record<string, Place>> = {
    'a wall behind, the barrel in front': (radius, gap) => {
      const x = WALL.x + radius + gap;
      return { post: [x, 0], barrels: [[x + off(radius), 0]] };
    },
    'a wall on one side, the barrel along it': (radius, gap) => {
      const x = WALL.x + radius + gap;
      return { post: [x, 0], barrels: [[flush(x, WALL.x), off(radius)]] };
    },
    'a corner, the barrel in front of one wall': (radius, gap) => {
      const [x, z] = [WALL.x + radius + gap, WALL.z + radius + gap];
      return { post: [x, z], barrels: [[x + off(radius), flush(z, WALL.z)]] };
    },
    'a corner, the barrel along the other wall': (radius, gap) => {
      const [x, z] = [WALL.x + radius + gap, WALL.z + radius + gap];
      return { post: [x, z], barrels: [[flush(x, WALL.x), z + off(radius)]] };
    },
    'a second barrel behind': (radius, gap) => ({
      post: [0, 0],
      barrels: [
        [off(radius), 0],
        [-off(radius) - gap, 0],
      ],
    }),
    'barrels on three sides': (radius, gap) => ({
      post: [0, 0],
      barrels: [
        [off(radius), 0],
        [-off(radius) - gap, 0],
        [0, off(radius) + gap],
      ],
    }),
  };

  /**
   * Whether it dies, stands too long in the flames, or for how long it is in them again once it has had
   * the time to get out; what burning did to it, and whether it burns at the end.
   */
  function stands(character: string, place: Place, gap: number) {
    const { post, barrels } = place(entry(CHARACTERS, character).radius, gap);
    const hall: Room = {
      ...room,
      pieces: [],
      burnables: barrels.map(([x, z]) => ({
        kind: 'barrel',
        position: { x, y: 0, z },
        turn: 0 as const,
      })),
      lights: [],
      spawns: [
        {
          character,
          control: 'brain',
          personality: character,
          position: { x: post[0], y: 0, z: post[1] },
          facing: 0,
        },
        {
          character: 'warrior',
          control: 'brain',
          personality: 'training-dummy',
          position: { x: 6.5, y: 0, z: 4 },
          facing: 180,
        },
      ],
    };
    const sim = createSim({
      ...setupOf(hall, 1),
      world: new FakeWorld(worldBoxesOf(hall, PIECES, BURNABLES)),
    }) as RunningSim;
    const thinks = entry(PERSONALITIES, character);
    if (thinks.brain !== 'utility') expect.fail();
    ignite(sim, 0, -1);
    // The tick to feel them, its reaction, and the walk.
    const most = 1 + secondsToTicks(thinks.reaction) + WALK;
    const out = sim.tick + most;
    let entered = false;
    let stay = 0;
    let longest = 0;
    let late = 0;
    const burnt = { lost: 0, caught: 0, rolled: 0 };
    while (sim.tick < out + secondsToTicks(lasts)) {
      step(sim);
      const now = ofBurning(sim);
      burnt.lost += now.lost;
      burnt.caught += now.caught;
      burnt.rolled += now.rolled;
      const inside = sim.flames?.felt[0] === sim.tick;
      entered ||= inside;
      stay = inside ? stay + 1 : 0;
      longest = Math.max(longest, stay);
      // Flames that it is in later are of the first fire, so long as no other barrel has caught.
      const alone = barrels.every((_, at) => at === 0 || burnableOf(sim, at)?.stage !== 'burning');
      if (inside && alone && sim.tick > out) late += 1;
    }
    return {
      entered,
      stayed: longest > most,
      late,
      alight: isAlight(sim, 0),
      dead: sim.characters[0]?.dead,
      ...burnt,
    };
  }

  /**
   * Every brain that burns takes flight, if it fears fire. Out of one corner the way of that flight
   * leads a goblin through the flames again until the barrel is burnt, at these gaps. There it is in
   * them again for `late` ticks at the most, and one bite of the burning may get at it.
   */
  const DRIVEN_BACK = {
    place: 'a corner, the barrel in front of one wall',
    by: {
      'goblin-skirmisher': { gaps: [CLEARANCE, 0.02, 0.05, 0.1, 0.15, 0.18, 0.2], late: 95 },
      'goblin-archer': { gaps: [0.1, 0.18], late: 76 },
    } as Readonly<Record<string, { readonly gaps: readonly number[]; readonly late: number }>>,
  };
  const BITE = entry(EFFECTS, catches.effect).harm?.health ?? 0;

  /** What is allowed of one who stands so: nothing, but where its flight drives it back. */
  function allowed(name: string, character: string, gap: number) {
    const driven = name === DRIVEN_BACK.place ? DRIVEN_BACK.by[character] : undefined;
    return driven?.gaps.includes(gap) ? { late: driven.late, lost: BITE } : { late: 0, lost: 0 };
  }

  describe.each(Object.keys(PLACES))('with %s', (name) => {
    it.each(['goblin-skirmisher', 'goblin-archer', 'orc-warrior', 'orc-brute'])(
      'gets out: %s',
      (character) => {
        const place = PLACES[name] ?? expect.fail();

        const stayed = GAPS.flatMap((gap) => {
          const its = stands(character, place, gap);
          const most = allowed(name, character, gap);
          const failed =
            !its.entered ||
            its.stayed ||
            its.dead !== false ||
            its.alight ||
            its.late > most.late ||
            its.lost > most.lost ||
            // A dodge rolls it out each time: none burns out by itself.
            its.caught === 0 ||
            its.rolled !== its.caught;
          return failed ? [{ gap, ...its }] : [];
        });

        expect(stayed).toEqual([]);
      },
    );
  });
});

describe('how far a fire reaches', () => {
  it.each(['pyre', 'wood-fire'])(
    'is the radius of %s for everybody but the orc brute',
    (source) => {
      const burns = entry(LIGHT_SOURCES, source).burns ?? expect.fail();
      for (const [id, { radius }] of Object.entries(CHARACTERS)) {
        // To the last bit, so that no run without a brute goes another way than it did.
        expect(reachOf(burns, radius), id).toBe(id === 'orc-brute' ? 1 : burns.radius);
      }
    },
  );

  /** The orc brute, whom the test walks into what stands in the middle of the hall. */
  function walksInto(changes: Pick<Room, 'burnables' | 'lights' | 'pieces'>): Sim {
    const hall: Room = {
      ...room,
      ...changes,
      spawns: [
        {
          character: 'orc-brute',
          control: 'player',
          personality: 'training-dummy',
          position: { x: 2, y: 0, z: 0 },
          facing: 180,
        },
        {
          character: 'warrior',
          control: 'brain',
          personality: 'training-dummy',
          position: { x: -6.5, y: 0, z: -4 },
          facing: 180,
        },
      ],
    };
    const sim = createSim({
      ...setupOf(hall, 1),
      world: new FakeWorld(worldBoxesOf(hall, PIECES, BURNABLES)),
    });
    return sim;
  }

  /** Whether he catches fire as he presses against it for 3 s, and how near his middle comes. */
  function presses(sim: Sim) {
    let nearest = Infinity;
    let caught = false;
    for (let tick = 0; tick < 180; tick += 1) {
      step(sim, [{ kind: 'move', character: 0, x: -1, z: 0, pace: 'walk' }]);
      nearest = Math.min(nearest, sim.characters[0]?.position.x ?? Infinity);
      caught ||= isAlight(sim, 0);
    }
    return { caught, nearest };
  }

  it('lets the orc brute catch fire as he presses against a barrel that burns', () => {
    const barrel = { kind: 'barrel', position: { x: 0, y: 0, z: 0 }, turn: 0 as const };
    const sim = walksInto({ burnables: [barrel], lights: [], pieces: [] });
    ignite(sim as RunningSim, 0, -1);

    const { caught, nearest } = presses(sim);

    expect(nearest).toBeGreaterThan(0.9);
    expect(caught).toBe(true);
  });

  it('lets him catch fire as he presses against a pyre', () => {
    const bed = { piece: 'pyre-bed', position: { x: 0, y: 0, z: 0 }, turn: 0 as const };
    const sim = walksInto({ burnables: [], lights: [PYRE], pieces: [bed] });

    const { caught, nearest } = presses(sim);

    expect(nearest).toBeGreaterThan(0.9);
    expect(caught).toBe(true);
  });
});
