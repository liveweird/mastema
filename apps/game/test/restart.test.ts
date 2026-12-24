import { hashSim } from '@mastema/sim';
import { FakeWorld } from '@mastema/sim/testing';
import { describe, expect, it } from 'vitest';

import { entry, PIECES, ROOMS } from '../src/content';
import { createDuel, createFight, type Duel } from '../src/duel';
import { createRestart, END_DELAY, otherSeed, withSeed } from '../src/restart';
import { boxesOf } from '../src/world/pieces';

const room = entry(ROOMS, 'practice');
const world = new FakeWorld(boxesOf(room, PIECES));

/** A fight in which the Warrior stood until the dummy killed him, and the end screen shows. */
function lost(seed = 7): Duel {
  const duel = createDuel({ room, seed, world });
  while (!duel.ending && duel.sim.tick < 2000) duel.tick();
  for (let tick = 0; tick < END_DELAY; tick++) duel.tick();
  return duel;
}

function newRestart(duel: Duel, next: number) {
  const shown: number[] = [];
  const restart = createRestart({
    duel,
    newSeed: () => next,
    showSeed: (seed) => {
      shown.push(seed);
    },
  });
  return { restart, shown };
}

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
