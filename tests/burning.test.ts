// Creatures that burn, with the real numbers (docs/design/light.md#creatures-that-burn): the same for
// every class, enemy and level, and every brain of the game rolls it out.
import type { Room } from '@mastema/contracts';
import { createSim, isAlight, secondsToTicks, type Setup, type Sim, step } from '@mastema/sim';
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
import { boxesOf } from '../apps/game/src/world/pieces';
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
  return createSim({ ...setup, world: new FakeWorld(boxesOf(hall, PIECES, BURNABLES)) });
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

/** For 1.2 s in the fire, and then 5 s out of it. */
const burnt = (sim: Sim) => [...hold(sim, 0, 72), ...hold(sim, 4, 300)];

describe('burning, by the numbers of content', () => {
  it('takes 3 health a second for 4 s, and a dodge takes it off', () => {
    expect(entry(EFFECTS, catches.effect)).toMatchObject({
      harm: { health: 3, every: 1 },
      lasts: 4,
      rolledOut: true,
      bandage: false,
    });
    expect(catches.after).toBe(0.5);
  });

  it('is the same for every class and enemy, on every level', () => {
    const first = burnt(inPyre('warrior'));
    expect(first.filter(([, , effect]) => effect === 'burning').map(([, kind]) => kind)).toEqual([
      'afflicted',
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
    return createSim({ ...setup, world: new FakeWorld(boxesOf(hall, PIECES, BURNABLES)) });
  }

  it.each([
    ['goblin-skirmisher', 'goblin-skirmisher'],
    ['goblin-archer', 'goblin-archer'],
    ['orc-warrior', 'orc-warrior'],
    ['orc-brute', 'orc-brute'],
    ['warrior', 'average-player'],
  ])('steps out of its flames and does not catch: %s', (character, personality) => {
    const sim = beside(character, personality);
    const thinks = entry(PERSONALITIES, personality);
    if (thinks.brain !== 'utility') expect.fail();
    const reaction = secondsToTicks(thinks.reaction);
    const [body] = sim.characters;
    const reach = reachOf(burns, body?.stats.radius ?? 0);
    const inside = (): boolean => Math.hypot(body?.position.x ?? 0, body?.position.z ?? 0) <= reach;
    ignite(sim as RunningSim, 0, -1);
    const lit = sim.tick;
    let late = 0;
    let caught = false;
    while (sim.tick < lit + secondsToTicks(lasts)) {
      step(sim);
      // The tick to feel them, its reaction, and half a second to get out.
      if (sim.tick > lit + 1 + reaction + 30 && inside()) late += 1;
      caught ||= isAlight(sim, 0);
    }

    expect({ late, caught, dead: body?.dead }).toEqual({ late: 0, caught: false, dead: false });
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
      world: new FakeWorld(boxesOf(hall, PIECES, BURNABLES)),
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
