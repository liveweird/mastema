// The levels of difficulty (`src/level.ts`): what a factor moves and what it leaves be, what the
// player carries at the start, and that a run takes them into its setup.
import type { Character, Level, Personality, Room, UtilityPersonality } from '@mastema/contracts';
import { carriedOf } from '@mastema/sim';
import { FakeWorld, hurt } from '@mastema/sim/testing';
import { describe, expect, it } from 'vitest';

import { CLASSES } from '../src/classes';
import {
  BURNABLES,
  CHARACTERS,
  entry,
  FIGHTS,
  LEVELS,
  PERSONALITIES,
  PIECES,
  POTION,
  ROOMS,
} from '../src/content';
import { createDuel, hasFire, playerOf, roomOf, setupOf, withClass } from '../src/duel';
import { dungeonOf } from '../src/dungeon';
import { isKeptLevel, keptLevel, LEVEL_NAMES, levelNamed, type LevelName } from '../src/level';
import { onLevel } from '../src/level-factors';
import { fingerprintOf } from '../src/save/fingerprint';
import { worldBoxesOf } from '../src/world/pieces';
import { createWorld } from '../src/world/world';
import { withBot } from './difficulty/batch';

const FACTORS = [
  'health',
  'energy',
  'reaction',
  'timingError',
  'lapses',
  'courage',
  'harmTaken',
] as const;

const TWO_POTIONS = [POTION, POTION];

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

  it('halve what the player takes and give him two potions on Easy alone', () => {
    const { easy, normal, hard } = LEVELS;

    expect([easy?.harmTaken, normal?.harmTaken, hard?.harmTaken]).toEqual([0.5, 1, 1]);
    expect([easy?.carries, normal?.carries, hard?.carries]).toEqual([TWO_POTIONS, [], []]);
  });

  it('move no number on Easy towards a harder fight, and none on Hard towards an easier', () => {
    const { easy, hard } = LEVELS;
    for (const factor of ['health', 'energy', 'courage', 'harmTaken'] as const) {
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

    expect(made.character).toMatchObject({ health: 73, energy: 62 });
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
    'moves no number of %s by a factor of the enemies, for he is none',
    (id) => {
      const character = entry(CHARACTERS, id);
      const personality = entry(PERSONALITIES, 'average-player');

      expect(onLevel(harsh, character, personality)).toStrictEqual({ character, personality });
    },
  );

  it.each(friends.map((character: Character) => character.id))(
    'moves with harmTaken what %s takes from a blow, and nothing else',
    (id) => {
      const character = entry(CHARACTERS, id);
      const personality = entry(PERSONALITIES, 'average-player');

      const made = onLevel(level({ harmTaken: 0.5 }), character, personality);

      const { slash, pierce, blunt } = character.resists;
      expect(changed(character, made.character)).toEqual(['resists']);
      expect(made.character.resists).toEqual({
        slash: slash / 2,
        pierce: pierce / 2,
        blunt: blunt / 2,
      });
      expect(made.personality).toBe(personality);
      // In the same order of their keys, for the fingerprint is taken of the text.
      expect(Object.keys(made.character)).toEqual(Object.keys(character));
      expect(Object.keys(made.character.resists)).toEqual(Object.keys(character.resists));
    },
  );

  it('moves with harmTaken nothing of an enemy', () => {
    for (const character of enemies) {
      const made = onLevel(level({ harmTaken: 0.5 }), character, cautious);

      expect(made, character.id).toStrictEqual({ character, personality: cautious });
    }
  });

  it('keeps what is taken within the bounds of its schema', () => {
    const odd = { ...entry(CHARACTERS, 'warrior'), resists: { slash: 2, pierce: 0, blunt: 0.5 } };
    const made = onLevel(level({ harmTaken: 10 }), odd, cautious);

    expect(made.character.resists).toEqual({ slash: 10, pierce: 0, blunt: 5 });
  });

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
      expect(Object.hasOwn(normal.rules, 'items'), room.id).toBe(room.finds.length > 0);
      for (const [id, spawn] of normal.characters.entries()) {
        const made = room.spawns[id];
        if (!made) throw new Error(`${room.id} has no spawn ${String(id)}`);
        expect(Object.keys(spawn), room.id).toEqual([
          'character',
          'skills',
          'personality',
          'control',
          'position',
          'facing',
        ]);
        // A character says what it fears of fire only in a run that has some.
        const { fearsFire, ...unburnt } = entry(CHARACTERS, made.character);
        expect(JSON.stringify([spawn.character, spawn.personality]), room.id).toBe(
          JSON.stringify([
            hasFire(room) ? { ...unburnt, fearsFire } : unburnt,
            entry(PERSONALITIES, made.personality),
          ]),
        );
      }
    }
  });

  it('gives nobody anything to carry on Hard', () => {
    for (const room of everyRoom()) {
      const hard = setupOf(room, 7, undefined, 'hard');

      expect(Object.hasOwn(hard.rules, 'items'), room.id).toBe(room.finds.length > 0);
      for (const spawn of hard.characters) expect(spawn, room.id).not.toHaveProperty('carries');
    }
  });

  it.each(['easy', 'hard'] as const)('has on %s the numbers of that level', (name) => {
    for (const room of everyRoom()) {
      const normal = setupOf(room, 7);
      const other = setupOf(room, 7, undefined, name);

      const unchanged = { characters: [], rules: {} };
      expect({ ...other, ...unchanged }, room.id).toStrictEqual({ ...normal, ...unchanged });
      // A run with items has the rules of them and of their weapons' skills.
      const { items, skills, ...rules } = other.rules;
      const { items: before, skills: had, ...base } = normal.rules;
      expect(rules, room.id).toStrictEqual(base);
      if (before) expect([items, skills], room.id).toStrictEqual([before, had]);
      for (const [id, spawn] of other.characters.entries()) {
        const was = normal.characters[id];
        if (!was) throw new Error(`${room.id} has no spawn ${String(id)}`);
        const made = onLevel(entry(LEVELS, name), was.character, was.personality);
        const { carries, ...rest } = spawn;
        expect(rest, room.id).toStrictEqual({ ...was, ...made });
        if (carries) expect(items, room.id).toBeDefined();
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
    const world = await createWorld(worldBoxesOf(room, PIECES, BURNABLES));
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

/** Who carries what at the start, by the place of its spawn. */
const carriersOf = (room: Room, level: LevelName): [number, readonly string[]][] =>
  setupOf(room, 7, undefined, level).characters.flatMap(({ carries }, id) =>
    carries ? [[id, carries] as [number, readonly string[]]] : [],
  );

describe('what the player carries at the start', () => {
  const played = everyRoom().filter((room) => playerOf(room) !== undefined);

  it('is two potions on Easy, on his spawn alone', () => {
    expect(played.length).toBeGreaterThan(5);
    for (const room of played) {
      expect(carriersOf(room, 'easy'), room.id).toEqual([[playerOf(room), TWO_POTIONS]]);
      expect(setupOf(room, 7, undefined, 'easy').rules.items, room.id).toBeDefined();
    }
  });

  it('is the bot’s too, where it has his place', () => {
    for (const played of Object.values(CLASSES)) {
      const room = withBot(withClass(entry(ROOMS, 'duel'), played), played.personality);

      expect(carriersOf(room, 'easy'), played.character).toEqual([[0, TWO_POTIONS]]);
    }
  });

  it('is nothing of another of the adventurers', () => {
    const duel = entry(ROOMS, 'duel');
    const [player, goblin] = duel.spawns;
    if (!player || !goblin) throw new Error('The duel room has two spawns');
    const friend = { ...player, control: 'brain' as const, position: { x: 7, y: 0, z: 3 } };
    const room = { ...duel, spawns: [goblin, friend, player] };

    expect(carriersOf(room, 'easy')).toEqual([[2, TWO_POTIONS]]);
    const bot = { ...room, spawns: room.spawns.map((s) => ({ ...s, control: 'brain' as const })) };
    // With everyone a brain, the first of the adventurers stands in the player's place.
    expect(carriersOf(bot, 'easy')).toEqual([[1, TWO_POTIONS]]);
  });

  it('is nothing in a room without one', () => {
    const bay = entry(ROOMS, 'bay');

    expect(carriersOf(bay, 'easy')).toEqual([]);
    expect(setupOf(bay, 7, undefined, 'easy').rules).not.toHaveProperty('items');
  });

  it.each([
    ['a dungeon', dungeonOf(1).room],
    ['the duel room', entry(ROOMS, 'duel')],
    ['a fight', roomOf(entry(FIGHTS, 'two-skirmishers'))],
    ['the practice room', entry(ROOMS, 'practice')],
  ])('is there from the start in %s, and again after a restart', (_, room) => {
    const world = new FakeWorld(worldBoxesOf(room, PIECES, BURNABLES));
    const duel = createDuel({ room, seed: 1, world, level: 'easy' });
    const carried = (): number => carriedOf(duel.sim, 0, POTION);
    expect(carried()).toBe(2);

    hurt(duel.sim, 0, 60);
    duel.play([{ kind: 'use', character: 0, skill: POTION }]);
    for (let tick = 0; tick < 90; tick++) duel.tick();
    expect(carried()).toBe(1);

    duel.restart();
    expect(carried()).toBe(2);
  });

  it('is nothing on Normal', () => {
    const room = entry(ROOMS, 'duel');
    const duel = createDuel({
      room,
      seed: 1,
      world: new FakeWorld(worldBoxesOf(room, PIECES, BURNABLES)),
    });

    expect(carriedOf(duel.sim, 0, POTION)).toBe(0);
  });
});

/** The duel room with this foe so far before the player, facing him, and with its brain. */
function faced(character: string, away: number): Room {
  const duel = entry(ROOMS, 'duel');
  const [player, goblin] = duel.spawns;
  if (!player || !goblin) throw new Error('The duel room has two spawns');
  const { x, y, z } = player.position;
  const foe = {
    ...goblin,
    character,
    personality: character,
    position: { x: x - away, y, z },
    facing: 0,
  };
  return { ...duel, spawns: [player, foe] };
}

/**
 * What the player, who does nothing, takes from the first blow of each skill and from the first beat
 * of each effect. `turned`: with his back to the foe.
 */
function taken(room: Room, level: LevelName, turned = false) {
  const world = new FakeWorld(worldBoxesOf(room, PIECES, BURNABLES));
  const duel = createDuel({ room, seed: 1, world, level });
  const blows = new Map<string, number>();
  const beats = new Map<string, number>();
  for (let tick = 0; tick < 900 && !duel.ending; tick++) {
    if (turned) duel.play([{ kind: 'aim', character: 0, x: 100, z: 0 }]);
    duel.tick();
    for (const event of duel.sim.events) {
      if (event.kind === 'hit' && event.character === 0 && !blows.has(event.skill)) {
        blows.set(event.skill, event.damage);
      }
      if (event.kind === 'hurt' && event.character === 0 && !beats.has(event.effect)) {
        beats.set(event.effect, event.damage);
      }
    }
  }
  return { blows, beats };
}

describe('a fight on Easy', () => {
  it('takes half from the player with a blade, and bleeds him as on Normal', () => {
    const room = faced('goblin-skirmisher', 1.4);
    const normal = taken(room, 'normal', true);
    const easy = taken(room, 'easy', true);
    const [first] = normal.blows;
    if (!first) throw new Error('The goblin never struck');
    const [skill, damage] = first;

    expect(damage).toBeGreaterThan(0);
    expect(easy.blows.get(skill)).toBeCloseTo(damage / 2, 9);
    expect(normal.beats.get('bleeding')).toBeGreaterThan(0);
    expect(easy.beats.get('bleeding')).toBe(normal.beats.get('bleeding'));
  });

  it('takes half from him with an arrow, and poisons him as on Normal', () => {
    const room = faced('goblin-archer', 6);
    const normal = taken(room, 'normal');
    const easy = taken(room, 'easy');
    const damage = normal.blows.get('goblin-shot');

    expect(damage).toBeGreaterThan(0);
    expect(easy.blows.get('goblin-shot')).toBeCloseTo((damage ?? 0) / 2, 9);
    expect(normal.beats.get('poison')).toBeGreaterThan(0);
    expect(easy.beats.get('poison')).toBe(normal.beats.get('poison'));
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
