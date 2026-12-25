// What the overlay shows of a fight. The drawing itself is seen in the browser test.
import type { Room } from '@mastema/contracts';
import { type Command, describeSenses, lightLevelAt, sightRange } from '@mastema/sim';
import { FakeWorld } from '@mastema/sim/testing';
import { describe, expect, it } from 'vitest';

import { entry, PIECES, ROOMS } from '../src/content';
import {
  createNoises,
  decisionOf,
  LINGER,
  memoryOf,
  phasesOf,
  sightOf,
} from '../src/debug/reading';
import { createDuel, type Duel } from '../src/duel';
import { boxesOf } from '../src/world/pieces';

const practice = entry(ROOMS, 'practice');
/** The practice room with a goblin that thinks in place of the dummy. */
const thinking: Room = {
  ...practice,
  spawns: practice.spawns.map((spawn) =>
    spawn.control === 'brain' ? { ...spawn, personality: 'goblin-skirmisher' } : spawn,
  ),
};
const WARRIOR = 0;
const GOBLIN = 1;

function fight(room: Room = practice): Duel {
  return createDuel({ room, seed: 1, world: new FakeWorld(boxesOf(room, PIECES)) });
}

function run(duel: Duel, ticks: number, ...commands: Command[]): void {
  duel.play(commands);
  for (let tick = 0; tick < ticks; tick++) duel.tick();
}

describe('the sight cone', () => {
  it('reaches as far as the enemy would be seen where it stands now', () => {
    const duel = fight();
    run(duel, 1);
    const [warrior, goblin] = duel.sim.characters;
    if (!warrior || !goblin) throw new Error('The room has two');
    const { x, y, z } = warrior.position;
    const level = lightLevelAt(duel.sim, { x, y: y + warrior.stats.height / 2, z });

    expect(sightOf(duel.sim, GOBLIN)).toEqual({
      arc: goblin.stats.sight.cone,
      around: goblin.stats.sight.around,
      range: sightRange(goblin.stats.sight, level),
    });
  });

  it('is none for the dead', () => {
    const duel = fight();
    while (!duel.ending && duel.sim.tick < 2000) duel.tick();

    expect(sightOf(duel.sim, WARRIOR)).toBeNull();
  });
});

describe('what is remembered', () => {
  it('is the last place noticed, how and how long ago, and the stage', () => {
    const duel = fight();
    run(duel, 40);
    const known = describeSenses(duel.sim, GOBLIN).others[WARRIOR];
    if (!known) throw new Error('The goblin keeps something of the Warrior');

    expect(memoryOf(duel.sim, GOBLIN)).toEqual([
      {
        other: WARRIOR,
        stage: known.stage,
        place: known.place,
        sense: known.sense,
        ago: duel.sim.tick - known.tick,
      },
    ]);
    expect(known.sense).not.toBe('none');
  });

  it('has no place while nothing has been noticed', () => {
    const duel = fight(entry(ROOMS, 'duel'));
    run(duel, 1);

    expect(memoryOf(duel.sim, GOBLIN)).toMatchObject([
      { stage: 'unaware', place: null, sense: 'none' },
    ]);
  });
});

describe('the decision', () => {
  it('lists every option with its score as a bar, its reason, and the choice marked', () => {
    const duel = fight(thinking);
    run(duel, 120);

    const decision = decisionOf(duel.sim, GOBLIN);
    if (!decision) throw new Error('The goblin decides');

    expect(decision.rows.map(({ option }) => option)).toEqual([
      'approach',
      'circle',
      'retreat',
      'attack',
      'heavyAttack',
      'interrupt',
      'feint',
      'block',
      'dodge',
      'treat',
      'buff',
      'fetch',
      'call',
      'snuff',
      'flee',
    ]);
    expect(decision.option).not.toBe('none');
    expect(decision.rows.filter(({ chosen }) => chosen).map(({ option }) => option)).toEqual([
      decision.option,
    ]);
    expect(Math.max(...decision.rows.map(({ share }) => share))).toBeLessThanOrEqual(1);
    expect(decision.why).not.toBe('');
  });

  it('is none for one that does not score its options', () => {
    const duel = fight();
    run(duel, 1);

    expect(decisionOf(duel.sim, GOBLIN)).toBeNull();
  });
});

describe('the phases of an action', () => {
  const cleave: Command = { kind: 'use', character: WARRIOR, skill: 'cleave' };

  it('are the windup, the active phase and the recovery, with commitment marked', () => {
    const duel = fight();
    run(duel, 1, cleave);
    run(duel, 9);

    // A Cleave: 27 ticks of windup, committed after 16, 6 active and 33 of recovery.
    expect(phasesOf(duel.sim, WARRIOR)).toEqual({
      name: 'cleave',
      parts: [
        { phase: 'windup', from: 0, to: 27 / 66 },
        { phase: 'active', from: 27 / 66, to: 33 / 66 },
        { phase: 'recovery', from: 33 / 66, to: 1 },
      ],
      commit: 16 / 66,
      committed: false,
      at: 9 / 66,
    });
    run(duel, 10);
    expect(phasesOf(duel.sim, WARRIOR)).toMatchObject({ committed: true });
  });

  it('are the movement and the recovery of a dodge', () => {
    const duel = fight();
    run(duel, 1, { kind: 'dodge', character: WARRIOR });

    expect(phasesOf(duel.sim, WARRIOR)).toMatchObject({
      name: 'dodge',
      parts: [
        { phase: 'move', from: 0, to: 18 / 27 },
        { phase: 'recovery', from: 18 / 27, to: 1 },
      ],
      commit: null,
    });
  });

  it('are none while it is free, and the guard is named', () => {
    const duel = fight();
    run(duel, 1);
    expect(phasesOf(duel.sim, WARRIOR)).toMatchObject({ name: 'free', parts: [] });

    run(duel, 1, { kind: 'guard', character: WARRIOR, up: true });

    expect(phasesOf(duel.sim, WARRIOR)).toMatchObject({ name: 'guard, parry window', parts: [] });
  });
});

describe('the noises', () => {
  const walk: Command = { kind: 'move', character: WARRIOR, x: 1, z: 0, pace: 'walk' };
  const stand: Command = { kind: 'move', character: WARRIOR, x: 0, z: 0, pace: 'walk' };

  function listening(open = { panel: true }) {
    const duel = fight();
    const noises = createNoises(duel, () => open.panel);
    return { duel, noises, open };
  }

  it('are a ring at the place of each, as far as each listener hears it, for a moment', () => {
    const { duel, noises } = listening();
    run(duel, 3, walk);
    const [warrior, goblin] = duel.sim.characters;
    if (!warrior || !goblin) throw new Error('The room has two');

    // A walk carries 6 m, and the goblin hears 1.3 times as far.
    expect(goblin.stats.hearing).toBe(1.3);
    expect(noises(duel.sim)).toEqual([
      { character: WARRIOR, listener: GOBLIN, reach: 6 * 1.3, ...warrior.position, age: 0 },
    ]);

    run(duel, LINGER - 1, stand);
    expect(noises(duel.sim)).toHaveLength(1);
    run(duel, 2);
    expect(noises(duel.sim)).toEqual([]);
  });

  it('keep apart the noises of different reach', () => {
    const { duel, noises } = listening();
    run(duel, 1, walk);
    run(duel, 1, stand, { kind: 'use', character: WARRIOR, skill: 'cleave' });

    expect(noises(duel.sim).map(({ reach }) => reach)).toEqual([6 * 1.3, 20 * 1.3]);
  });

  it('have no ring for a listener who is dead', () => {
    const { duel, noises } = listening();
    while (!duel.ending && duel.sim.tick < 2000) duel.tick();

    // The Warrior fell, so his own death is heard, and nothing of the goblin's by him.
    expect(noises(duel.sim).map(({ character }) => character)).not.toContain(GOBLIN);
    expect(noises(duel.sim).map(({ listener }) => listener)).toContain(GOBLIN);
  });

  it('are not gathered while the panel is closed, and end with the fight', () => {
    const { duel, noises, open } = listening({ panel: false });
    run(duel, 3, walk);
    expect(noises(duel.sim)).toEqual([]);

    open.panel = true;
    run(duel, 1);
    expect(noises(duel.sim)).toHaveLength(1);
    duel.restart();
    expect(noises(duel.sim)).toEqual([]);
  });
});
