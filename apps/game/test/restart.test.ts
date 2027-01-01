import { hashSim } from '@mastema/sim';
import { FakeWorld } from '@mastema/sim/testing';
import { describe, expect, it } from 'vitest';

import { BURNABLES, entry, PIECES, ROOMS } from '../src/content';
import { createDuel, createFight, type Duel, playerOf } from '../src/duel';
import { dungeonOf } from '../src/dungeon';
import {
  createRestart,
  END_DELAY,
  endShows,
  otherSeed,
  withDungeon,
  withSeed,
} from '../src/restart';
import { worldBoxesOf } from '../src/world/pieces';
import { withExit, withoutHeld } from './rooms';

const room = entry(ROOMS, 'practice');
const world = new FakeWorld(worldBoxesOf(room, PIECES, BURNABLES));

/** A fight in which the Warrior stood until the dummy killed him, and the end screen shows. */
function lost(seed = 7): Duel {
  const duel = createDuel({ room, seed, world });
  while (!duel.ending && duel.sim.tick < 2000) duel.tick();
  for (let tick = 0; tick < END_DELAY; tick++) duel.tick();
  return duel;
}

function newRestart(duel: Duel, next: number, inDungeon = false) {
  const shown: number[] = [];
  const reasons: (string | null)[] = [];
  const restart = createRestart({
    duel,
    anyTime: inDungeon,
    newSeed: () => next,
    showSeed: (seed) => {
      shown.push(seed);
    },
    refused: (reason) => {
      reasons.push(reason);
    },
  });
  return { restart, shown, reasons };
}

/** A fight in a room that no new one can be built from: the dummy now stands inside the Warrior. */
function spoilt(): Duel {
  const own = structuredClone(room);
  const duel = createDuel({ room: own, seed: 7, world });
  duel.tick();
  const [first, second] = own.spawns;
  if (!first || !second) throw new Error('The room has two');
  second.position = { ...first.position };
  return duel;
}

describe('a restart that cannot build a fight', () => {
  it('leaves the fight and its seed as they were, and says why', () => {
    const duel = spoilt();
    const sim = duel.sim;

    expect(duel.restart(9)).toContain('no room');

    expect(duel.sim).toBe(sim);
    expect([duel.seed, duel.sim.tick]).toEqual([7, 1]);
  });

  it('keeps the seed in the URL, and passes the reason on instead of throwing', () => {
    const duel = spoilt();
    const { restart, shown, reasons } = newRestart(duel, 9);

    expect([restart('new', true), restart('same', true)]).toEqual([false, false]);

    expect(shown).toEqual([]);
    expect(duel.seed).toBe(7);
    expect(reasons).toEqual([
      expect.stringContaining('no room'),
      expect.stringContaining('no room'),
    ]);
  });

  it('takes the reason back once a restart goes well', () => {
    const duel = createDuel({ room, seed: 7, world });
    const { restart, reasons } = newRestart(duel, 9);

    restart('same', true);

    expect(reasons).toEqual([null]);
  });
});

describe('a restart from the debug panel', () => {
  it('does not wait for the end of the fight', () => {
    const duel = createDuel({ room, seed: 7, world });
    duel.tick();
    const { restart, shown } = newRestart(duel, 9);

    expect(restart('same', true)).toBe(true);
    expect([duel.sim.tick, duel.seed]).toEqual([0, 7]);

    expect(restart('new', true)).toBe(true);
    expect([duel.seed, shown]).toEqual([9, [9]]);
  });
});

describe('a restart from the end screen', () => {
  it('does nothing while the fight goes on', () => {
    const duel = createDuel({ room, seed: 7, world });
    duel.tick();
    const { restart, shown } = newRestart(duel, 9);
    const sim = duel.sim;

    expect([restart('same'), restart('new')]).toEqual([false, false]);
    expect(duel.sim).toBe(sim);
    expect(shown).toEqual([]);
  });

  it('does nothing while the loser falls, so that a late key does not skip the result', () => {
    const duel = createDuel({ room, seed: 7, world });
    while (!duel.ending) duel.tick();
    const { restart } = newRestart(duel, 9);

    for (let tick = 1; tick < END_DELAY; tick++) duel.tick();
    expect(restart('new')).toBe(false);
    duel.tick();
    expect(restart('new')).toBe(true);
  });

  it('runs the same seed again, and leaves the URL alone', () => {
    const duel = lost();
    const { restart, shown } = newRestart(duel, 9);

    expect(restart('same')).toBe(true);

    expect(duel.sim.tick).toBe(0);
    expect(duel.seed).toBe(7);
    expect(hashSim(duel.sim)).toBe(hashSim(createFight(room, 7, world)));
    expect(shown).toEqual([]);
  });

  it('starts a new seed, and shows it', () => {
    const duel = lost();
    const { restart, shown } = newRestart(duel, 9);

    expect(restart('new')).toBe(true);

    expect(duel.seed).toBe(9);
    expect(hashSim(duel.sim)).toBe(hashSim(createFight(room, 9, world)));
    expect(shown).toEqual([9]);
    // The fight is new, so the keys do nothing again.
    expect(restart('same')).toBe(false);
  });
});

// Nobody has to be beaten first: a run is given up where it stands (docs/milestones/m4-filling.md).
describe('a restart in the middle of a dungeon', () => {
  const dungeon = dungeonOf(1).room;
  const running = (): Duel => {
    const duel = createDuel({
      room: dungeon,
      seed: 1,
      world: new FakeWorld(worldBoxesOf(dungeon, PIECES, BURNABLES)),
    });
    duel.tick();
    return duel;
  };

  it('starts over with its enemies alive', () => {
    const duel = running();
    const { restart, shown } = newRestart(duel, 9, true);
    const { characters } = duel.sim;

    expect(characters.length).toBeGreaterThan(1);
    expect(duel.ending).toBeNull();

    expect(restart('same')).toBe(true);
    expect([duel.sim.tick, duel.seed, shown]).toEqual([0, 1, []]);
  });

  it('waits for the end where it is not told that it is one', () => {
    const { restart } = newRestart(running(), 9);

    expect([restart('same'), restart('new')]).toEqual([false, false]);
  });
});

// In a dungeon another dungeon takes another page (docs/milestones/m4-filling.md, "The exit").
describe('a new dungeon', () => {
  /** A dungeon's restarts, which count how often a new page is asked for. */
  function newPages(duel: Duel) {
    const asked: number[] = [];
    const restart = createRestart({
      duel,
      anyTime: true,
      newSeed: () => 9,
      showSeed: () => undefined,
      refused: () => undefined,
      elsewhere: () => {
        asked.push(duel.sim.tick);
      },
    });
    return { restart, asked };
  }
  const ticked = (): Duel => {
    const duel = createDuel({ room, seed: 7, world });
    duel.tick();
    return duel;
  };

  it('is asked of another page by N, and the run here stays', () => {
    const duel = ticked();
    const { restart, asked } = newPages(duel);

    expect(restart('new')).toBe(true);

    expect(asked).toEqual([1]);
    expect([duel.sim.tick, duel.seed]).toEqual([1, 7]);
  });

  it('gives the run here up before the page is asked for', () => {
    const duel = ticked();
    const told: string[] = [];
    duel.listen({ abandoned: () => told.push('abandoned') });
    const { restart, asked } = newPages(duel);

    restart('new');
    restart('same');

    expect([told, asked]).toEqual([['abandoned'], [1]]);
  });

  it('is no matter to R, which gives the same one again', () => {
    const duel = ticked();
    const { restart, asked } = newPages(duel);

    expect(restart('same')).toBe(true);

    expect([asked, duel.sim.tick]).toEqual([[], 0]);
  });

  it('is not what the debug panel asks for: it keeps what it has changed', () => {
    const duel = ticked();
    const { restart, asked } = newPages(duel);

    expect(restart('new', true)).toBe(true);

    expect([asked, duel.seed, duel.sim.tick]).toEqual([[], 9, 0]);
  });
});

describe('the end screen after an escape', () => {
  it('does not wait, as it does for a fall to be seen', () => {
    const duel = createDuel({ room: withExit(room), seed: 1, world });
    duel.play([{ kind: 'interact', character: 0 }]);
    while (!duel.ending && duel.sim.tick < 200) {
      expect(endShows(duel)).toBe(false);
      duel.tick();
    }

    expect(duel.ending).toEqual({ at: duel.sim.tick, winner: 'adventurers', escaped: true });
    expect(endShows(duel)).toBe(true);
    expect(newRestart(duel, 9).restart('same')).toBe(true);
  });
});

describe('the dungeon in the URL', () => {
  it.each([
    ['http://localhost:5180/?dungeon=1', 'http://localhost:5180/?dungeon=9'],
    ['http://localhost:5180/?dungeon=1&seed=4&hud=1', 'http://localhost:5180/?dungeon=9&hud=1'],
    ['http://localhost:5180/?shot=dungeon-exit', 'http://localhost:5180/?dungeon=9'],
    [
      'http://localhost:5180/?dungeon=1&class=warrior',
      'http://localhost:5180/?dungeon=9&class=warrior',
    ],
  ])('of %s is put into it, and nothing of the last one stays', (before, after) => {
    expect(withDungeon(before, 9)).toBe(after);
  });
});

describe('a new seed', () => {
  it('is what is drawn', () => {
    expect(otherSeed(7, () => 1234)).toBe(1234);
  });

  it('is never the one that has just been played', () => {
    const drawn = [7, 7, 8];

    expect(otherSeed(7, () => drawn.shift() ?? 0)).toBe(8);
  });
});

describe('the seed in the URL', () => {
  it.each([
    ['http://localhost:5180/', 'http://localhost:5180/?seed=9'],
    ['http://localhost:5180/?room=practice', 'http://localhost:5180/?room=practice&seed=9'],
    [
      'http://localhost:5180/?seed=7&room=practice#x',
      'http://localhost:5180/?seed=9&room=practice#x',
    ],
  ])('of %s is put into it', (before, after) => {
    expect(withSeed(before, 9)).toBe(after);
  });
});

describe('a room where nobody stands against the player', () => {
  const alone = withoutHeld({ ...room, spawns: room.spawns.slice(0, 1) });

  // No fight can end there, so there is no end screen to wait for.
  it('starts over whenever it is asked', () => {
    const duel = createDuel({
      room: alone,
      seed: 7,
      world: new FakeWorld(worldBoxesOf(alone, PIECES, BURNABLES)),
    });
    expect(playerOf(alone)).toBe(0);
    duel.tick();
    const { restart } = newRestart(duel, 9);

    expect(restart('same')).toBe(true);
    expect([duel.sim.tick, duel.seed]).toEqual([0, 7]);
  });
});
