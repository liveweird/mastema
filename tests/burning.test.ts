// Creatures that burn, with the real numbers (docs/design/light.md#creatures-that-burn): the same for
// every class, enemy and level, and every brain of the game rolls it out.
import type { Room } from '@mastema/contracts';
import { createSim, isAlight, type Setup, type Sim, step } from '@mastema/sim';
import { describe, expect, it } from 'vitest';

import {
  BURNABLES,
  CHARACTERS,
  COMBAT_RULES,
  EFFECTS,
  entry,
  LEVELS,
  PERSONALITIES,
  PIECES,
  ROOMS,
} from '../apps/game/src/content';
import { setupOf } from '../apps/game/src/duel';
import type { LevelName } from '../apps/game/src/level';
import { boxesOf } from '../apps/game/src/world/pieces';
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
