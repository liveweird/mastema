import { FakeWorld } from '@mastema/sim/testing';
import { describe, expect, it } from 'vitest';

import { CLASSES, DEFAULT_CLASS } from '../src/classes';
import { BURNABLES, CHARACTERS, entry, FIGHTS, PERSONALITIES, PIECES, ROOMS } from '../src/content';
import { createFight, playerOf, roomOf, withClass } from '../src/duel';
import { dungeonOf } from '../src/dungeon';
import { KEYS } from '../src/input/keys';
import { boxesOf } from '../src/world/pieces';

const room = entry(ROOMS, 'duel');
/** No class of the game: it shows what a class changes while there is only one. */
const stranger = { character: 'goblin-archer', personality: 'goblin-archer' };

/** How many places among a character's skills have a key. */
const places = Object.values(KEYS).filter(({ act }) => act === 'use').length;

describe('the classes', () => {
  it('begin with the Warrior, played by the frozen bot', () => {
    expect(DEFAULT_CLASS).toBe('warrior');
    expect(CLASSES.warrior).toEqual({ character: 'warrior', personality: 'average-player' });
  });

  it.each(Object.entries(CLASSES))(
    'have a character and a bot in content, and a key for each skill: %s',
    (_, { character, personality }) => {
      const { skills } = entry(CHARACTERS, character);

      expect(entry(PERSONALITIES, personality)).toBeDefined();
      expect(skills.length).toBeLessThanOrEqual(places);
      // So that its key is the same for all.
      expect(skills.at(-1)).toBe('bandage');
    },
  );
});

describe('a room with the player of a class', () => {
  it('has the character and the bot of the class in the place of the player, and no other change', () => {
    const [player, ...others] = room.spawns;
    const made = withClass(room, stranger);

    expect(made.spawns).toEqual([{ ...player, ...stranger }, ...others]);
    expect({ ...made, spawns: room.spawns }).toEqual(room);
    expect(entry(ROOMS, 'duel').spawns[0]).toEqual(player);
  });

  it('is the room of content for the Warrior', () => {
    expect(withClass(room, CLASSES.warrior)).toEqual(room);
  });

  it('finds the player wherever he stands in the list, as in a fight', () => {
    const fight = roomOf(entry(FIGHTS, 'two-skirmishers'));
    const turned = { ...fight, spawns: [...fight.spawns].reverse() };
    const id = playerOf(turned);

    const made = withClass(turned, stranger);

    expect(made.spawns.map(({ character }) => character)).toEqual(
      turned.spawns.map((spawn, at) => (at === id ? stranger.character : spawn.character)),
    );
  });

  it('makes a fight in which the player has the skills of his class', () => {
    const made = withClass(room, stranger);
    const sim = createFight(made, 1, new FakeWorld(boxesOf(made, PIECES, BURNABLES)));

    expect(sim.characters[0]?.skills.map(({ id }) => id)).toEqual(
      entry(CHARACTERS, stranger.character).skills,
    );
  });
});

describe('a dungeon with the player of a class', () => {
  it('is the Warrior’s when no class is named', () => {
    expect(dungeonOf(1)).toEqual(dungeonOf(1, CLASSES.warrior));
    expect(dungeonOf(1).room.spawns[0]).toMatchObject(CLASSES.warrior);
  });

  it('puts the class at the start, with its side at the way out, and moves nothing else', () => {
    const own = dungeonOf(1);
    const made = dungeonOf(1, stranger);
    const [player, ...others] = own.room.spawns;

    expect(made.plan).toEqual(own.plan);
    expect(made.room.spawns).toEqual([{ ...player, ...stranger }, ...others]);
    expect(made.room.exits).toEqual(
      own.room.exits.map((exit) => ({ ...exit, side: entry(CHARACTERS, stranger.character).side })),
    );
    expect(made.room.lights).toEqual(own.room.lights);
  });
});
