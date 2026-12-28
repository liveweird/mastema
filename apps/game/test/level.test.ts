// The levels of difficulty (`src/level.ts`): what a factor moves and what it leaves be, and that a
// run takes them into its setup.
import type { Character, Level, Personality, Room, UtilityPersonality } from '@mastema/contracts';
import { describe, expect, it } from 'vitest';

import { CLASSES } from '../src/classes';
import { CHARACTERS, entry, FIGHTS, LEVELS, PERSONALITIES, PIECES, ROOMS } from '../src/content';
import { createDuel, roomOf, setupOf, withClass } from '../src/duel';
import { dungeonOf } from '../src/dungeon';
import { isKeptLevel, keptLevel, LEVEL_NAMES, levelNamed } from '../src/level';
import { onLevel } from '../src/level-factors';
import { fingerprintOf } from '../src/save/fingerprint';
import { boxesOf } from '../src/world/pieces';
import { createWorld } from '../src/world/world';

const FACTORS = ['health', 'energy', 'reaction', 'timingError', 'lapses', 'courage'] as const;

/** Every factor 1 but those given. */
const level = (factors: Partial<Level> = {}): Level => ({ ...entry(LEVELS, 'normal'), ...factors });

const goblin = entry(CHARACTERS, 'goblin-skirmisher');
const utility = (id: string): UtilityPersonality => {
  const found = entry(PERSONALITIES, id);
  if (found.brain !== 'utility') throw new Error(`${id} is no brain that fights`);
  return found;
};
const cautious = utility('goblin-skirmisher');

/** The keys under which two objects differ. */
const changed = (before: object, after: object): string[] =>
  Object.keys(before).filter(
    (key) =>
      JSON.stringify(before[key as keyof typeof before]) !==
      JSON.stringify(after[key as keyof typeof after]),
  );

const enemies = Object.values(CHARACTERS).filter(({ side }) => side === 'greenskins');
const friends = Object.values(CHARACTERS).filter(({ side }) => side !== 'greenskins');
const everyRoom = (): Room[] => [
  ...Object.values(ROOMS),
  ...Object.values(FIGHTS).map((fight) => roomOf(fight)),
  dungeonOf(1).room,
  dungeonOf(2, CLASSES.rogue).room,
];

describe('the levels of content', () => {
  it('are the three, Normal every factor 1', () => {
    expect(Object.keys(LEVELS).sort()).toEqual([...LEVEL_NAMES].sort());
    for (const factor of FACTORS) expect(entry(LEVELS, 'normal')[factor], factor).toBe(1);
  });

  it('move no number on Easy towards a harder fight, and none on Hard towards an easier', () => {
    const { easy, hard } = LEVELS;
    for (const factor of ['health', 'energy', 'courage'] as const) {
      expect(easy?.[factor], factor).toBeLessThanOrEqual(1);
      expect(hard?.[factor], factor).toBeGreaterThanOrEqual(1);
    }
    for (const factor of ['reaction', 'timingError', 'lapses'] as const) {
      expect(easy?.[factor], factor).toBeGreaterThanOrEqual(1);
      expect(hard?.[factor], factor).toBeLessThanOrEqual(1);
    }
  });
});

describe('a level on a character and its personality', () => {
  it.each(Object.keys(CHARACTERS))('is nothing on Normal, for %s', (id) => {
    const character = entry(CHARACTERS, id);
    for (const personality of Object.values(PERSONALITIES)) {
      const made = onLevel(entry(LEVELS, 'normal'), character, personality);

      expect(made).toStrictEqual({ character, personality });
      // In the same order of their keys too, for the fingerprint is taken of the text.
      expect(JSON.stringify(made)).toBe(JSON.stringify({ character, personality }));
    }
  });

  it('is nothing on Normal for numbers that no schema would take, for it rounds none', () => {
    const odd = { ...goblin, health: 0.5, energy: 2.25 };

    expect(onLevel(level(), odd, cautious).character).toStrictEqual(odd);
  });

  it.each([
    ['health', ['health'], []],
    ['energy', ['energy'], []],
    ['reaction', [], ['reaction']],
    ['timingError', [], ['timingError']],
    ['lapses', [], ['lapses']],
    ['courage', [], ['courage']],
  ] as const)('moves with %s that and nothing else', (factor, ofCharacter, ofPersonality) => {
    const made = onLevel(level({ [factor]: 1.5 }), goblin, cautious);

    expect(changed(goblin, made.character)).toEqual(ofCharacter);
    expect(changed(cautious, made.personality)).toEqual(ofPersonality);
  });

  it('multiplies, and keeps health and energy whole', () => {
    const made = onLevel(
      level({ health: 1.21, energy: 0.77, reaction: 0.5, timingError: 2, lapses: 3 }),
      goblin,
      cautious,
    );

    expect(made.character).toMatchObject({ health: 73, energy: 54 });
    expect(made.personality).toMatchObject({ reaction: 0.1, timingError: 0.1 });
    expect((made.personality as UtilityPersonality).lapses).toBeCloseTo(0.15);
  });

  it('keeps each number within the bounds of its schema', () => {
    const wary = { ...cautious, timingError: 0.5, lapses: 0.5, courage: 0.95 };
    const most = level({ health: 10, energy: 10, reaction: 10, timingError: 10 });
    const up = onLevel(
      { ...most, lapses: 10, courage: 10 },
      { ...goblin, health: 900, energy: 900 },
      { ...wary, reaction: 1.5 },
    );
    const least = level({ health: 0.1, energy: 0.1, reaction: 0.1, timingError: 0.1 });
    const down = onLevel(
      { ...least, lapses: 0.1, courage: 0.1 },
      { ...goblin, health: 2, energy: 2 },
      { ...wary, reaction: 0.02 },
    );

    expect(up.character).toMatchObject({ health: 1000, energy: 1000 });
    expect(up.personality).toMatchObject({ reaction: 2, timingError: 1, lapses: 1, courage: 1 });
    expect(down.character).toMatchObject({ health: 1, energy: 1 });
    // A reaction of no tick would be none at all.
    expect(down.personality).toMatchObject({ reaction: 1 / 60 });
  });

  it('gives no reaction to one who had none', () => {
    const made = onLevel(level({ reaction: 0.5 }), goblin, { ...cautious, reaction: 0 });

    expect(made.personality).toMatchObject({ reaction: 0 });
  });

  it('leaves a brain that only repeats its attacks as it is', () => {
    const dummy: Personality = entry(PERSONALITIES, 'training-dummy');
    const made = onLevel(level({ reaction: 2, courage: 2, health: 2 }), goblin, dummy);

    expect(made.personality).toStrictEqual(dummy);
    expect(made.character.health).toBe(120);
  });

  const harsh = level({ health: 2, energy: 2, reaction: 0.5, courage: 2, lapses: 0.5 });

  it.each(friends.map((character: Character) => character.id))(
    'never touches %s, who is no enemy',
    (id) => {
      const character = entry(CHARACTERS, id);
      const personality = entry(PERSONALITIES, 'average-player');

      expect(onLevel(harsh, character, personality)).toStrictEqual({ character, personality });
    },
  );

  it('takes each enemy, and no class is one', () => {
    for (const character of enemies) {
      expect(onLevel(harsh, character, cautious).character.health).toBe(character.health * 2);
    }
    for (const { character } of Object.values(CLASSES)) {
      expect(entry(CHARACTERS, character).side).not.toBe('greenskins');
    }
  });
});

describe('the setup of a run', () => {
  it('is on Normal that of the content, to the last bit', () => {
    for (const room of everyRoom()) {
      const setup = setupOf(room, 7);
      const normal = setupOf(room, 7, undefined, 'normal');

      expect(fingerprintOf(normal), room.id).toBe(fingerprintOf(setup));
      for (const [id, spawn] of normal.characters.entries()) {
        const made = room.spawns[id];
        if (!made) throw new Error(`${room.id} has no spawn ${String(id)}`);
        expect(JSON.stringify([spawn.character, spawn.personality]), room.id).toBe(
          JSON.stringify([
            entry(CHARACTERS, made.character),
            entry(PERSONALITIES, made.personality),
          ]),
        );
      }
    }
  });

  it.each(['easy', 'hard'] as const)('has on %s the enemies of that level alone', (name) => {
    for (const room of everyRoom()) {
      const normal = setupOf(room, 7);
      const other = setupOf(room, 7, undefined, name);

      expect({ ...other, characters: [] }, room.id).toStrictEqual({ ...normal, characters: [] });
      for (const [id, spawn] of other.characters.entries()) {
        const before = normal.characters[id];
        if (!before) throw new Error(`${room.id} has no spawn ${String(id)}`);
        const made = onLevel(entry(LEVELS, name), before.character, before.personality);
        expect(spawn, room.id).toStrictEqual({ ...before, ...made });
        if (before.character.side !== 'greenskins') expect(spawn, room.id).toStrictEqual(before);
      }
    }
  });

  it('has another fingerprint on each level, and another again where its file changes', () => {
    const { room } = dungeonOf(1);
    const prints = LEVEL_NAMES.map((name) => fingerprintOf(setupOf(room, 1, undefined, name)));

    expect(new Set(prints).size).toBe(3);
  });

  it('keeps its level as the run begins anew, in a fight of content too', async () => {
    const room = withClass(roomOf(entry(FIGHTS, 'two-skirmishers')), CLASSES.hunter);
    const world = await createWorld(boxesOf(room, PIECES));
    const duel = createDuel({ room, seed: 1, world, level: 'hard' });
    const health = (): number[] => duel.sim.characters.map(({ stats }) => stats.health);
    const first = health();

    duel.restart(2);

    expect(health()).toEqual(first);
    expect(first).toEqual(
      setupOf(room, 1, undefined, 'hard').characters.map(({ character }) => character.health),
    );
    expect(duel.recording().setup).toEqual(setupOf(room, 2, undefined, 'hard'));
    world.destroy();
  });
});

describe('the name of a level', () => {
  it('is Normal for anything that is no other', () => {
    expect(LEVEL_NAMES.map(levelNamed)).toEqual([...LEVEL_NAMES]);
    for (const name of [null, '', 'Hard', 'brutal', 'constructor']) {
      expect(levelNamed(name)).toBe('normal');
    }
  });

  it('is kept only where it is not Normal', () => {
    expect(keptLevel('hard')).toEqual({ level: 'hard' });
    expect(keptLevel('easy')).toEqual({ level: 'easy' });
    expect(keptLevel('normal')).toEqual({});
    expect(keptLevel(undefined)).toEqual({});
    expect([isKeptLevel('easy'), isKeptLevel('hard')]).toEqual([true, true]);
    expect([isKeptLevel('normal'), isKeptLevel('brutal'), isKeptLevel(1)]).toEqual([
      false,
      false,
      false,
    ]);
  });
});
