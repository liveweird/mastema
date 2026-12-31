// What the overlay shows of a fight. The drawing itself is seen in the browser test.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import type { Room } from '@mastema/contracts';
import {
  awareness,
  type Command,
  describeBrain,
  describeSenses,
  hashSim,
  lightLevelAt,
  type Sense,
  sightRange,
} from '@mastema/sim';
import { FakeWorld } from '@mastema/sim/testing';
import { describe, expect, it } from 'vitest';

import { BURNABLES, entry, FIGHTS, PERSONALITIES, PIECES, ROOMS } from '../src/content';
import {
  createNoises,
  decisionOf,
  groupOf,
  LINGER,
  memoryOf,
  phasesOf,
  sightOf,
} from '../src/debug/reading';
import { createDuel, type Duel, roomOf } from '../src/duel';
import { boxesOf } from '../src/world/pieces';
import { withBot } from './difficulty/batch';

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

function fight(room: Room = practice, seed = 1): Duel {
  return createDuel({ room, seed, world: new FakeWorld(boxesOf(room, PIECES, BURNABLES)) });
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

    // A Cleave: 24 ticks of windup, committed after 14, 6 active and 27 of recovery.
    expect(phasesOf(duel.sim, WARRIOR)).toEqual({
      name: 'cleave',
      parts: [
        { phase: 'windup', from: 0, to: 24 / 57 },
        { phase: 'active', from: 24 / 57, to: 30 / 57 },
        { phase: 'recovery', from: 30 / 57, to: 1 },
      ],
      commit: 14 / 57,
      committed: false,
      at: 9 / 57,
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

describe('one in a fight of several', () => {
  const several = roomOf(entry(FIGHTS, 'three-skirmishers'));
  const GOBLINS = [1, 2, 3];
  const toSouth: Command = { kind: 'move', character: WARRIOR, x: 0, z: 1, pace: 'walk' };
  const toWest: Command = { kind: 'move', character: WARRIOR, x: -1, z: 0, pace: 'walk' };

  /**
   * The Warrior walks south and then west past three goblins, of whom one calls, until one of them
   * is as `wanted`. Returns its id.
   */
  function untilOne(wanted: (duel: Duel, id: number) => boolean): { duel: Duel; id: number } {
    const duel = fight(several);
    duel.play([toSouth]);
    while (!duel.ending && duel.sim.tick < 1200) {
      if (duel.sim.tick === 120) duel.play([toWest]);
      duel.tick();
      const id = GOBLINS.find((each) => wanted(duel, each));
      if (id !== undefined) return { duel, id };
    }
    throw new Error('None of them ever was');
  }

  const decided = (duel: Duel, id: number) => {
    const { decision } = describeBrain(duel.sim, id);
    if (!decision) throw new Error('A goblin decides');
    return decision;
  };

  it('attends to a foe, takes a part for a reason and fears against its courage', () => {
    const { duel, id } = untilOne((each, goblin) => {
      const { fear, roleWhy } = decided(each, goblin);
      return fear > 0 && roleWhy !== '';
    });
    const { foe, role, roleWhy, fear, flees } = decided(duel, id);
    const personality = entry(PERSONALITIES, 'goblin-skirmisher');
    if (personality.brain !== 'utility') throw new Error('It scores its options');

    expect(foe).toBe(WARRIOR);
    expect(groupOf(duel.sim, id)).toMatchObject({
      foe: WARRIOR,
      role,
      roleWhy,
      fear,
      courage: personality.courage,
      flees,
    });
  });

  it('has no foe before its first tick, and no part before it has noticed anyone', () => {
    const duel = fight(several);
    expect(groupOf(duel.sim, GOBLIN)?.foe).toBeNull();
    run(duel, 1);

    expect(groupOf(duel.sim, GOBLIN)).toMatchObject({
      role: null,
      roleWhy: '',
      waypoints: [],
      heeds: null,
    });
  });

  it('has no part any more once it runs or fights no longer', () => {
    const { duel, id } = untilOne((each, goblin) => decided(each, goblin).roleWhy !== '');
    const { mind } = (
      duel.sim as unknown as { brains: { mind: { stage: string; flees: boolean } }[] }
    ).brains[id] ?? { mind: undefined };
    if (!mind) throw new Error('It has a mind');
    expect(groupOf(duel.sim, id)?.role).not.toBeNull();

    mind.flees = true;
    expect(groupOf(duel.sim, id)).toMatchObject({ foe: WARRIOR, role: null, roleWhy: '' });

    Object.assign(mind, { flees: false, stage: 'searching' });
    expect(groupOf(duel.sim, id)).toMatchObject({ foe: WARRIOR, role: null, roleWhy: '' });

    mind.stage = 'unaware';
    expect(groupOf(duel.sim, id)?.foe).toBeNull();
  });

  it('has the waypoints of its way ahead of it, each at the height of its own', () => {
    const { duel, id } = untilOne((each, goblin) => decided(each, goblin).waypoints.length > 0);
    const { mind } = (
      duel.sim as unknown as { brains: { mind: { route: { points: { y: number }[] } } }[] }
    ).brains[id] ?? { mind: undefined };
    if (!mind) throw new Error('It has a mind');
    // The floor of this room lies at 0 all over: raised here, so that a height that is made up
    // would show.
    for (const point of mind.route.points) point.y = 2;

    const shown = groupOf(duel.sim, id)?.waypoints ?? [];
    expect(shown.length).toBeGreaterThan(0);
    expect(shown.map(({ y }) => y)).toEqual(shown.map(() => 2));
  });

  it('heeds a call that it has heard, at the place of the caller and for a time', () => {
    const { duel, id } = untilOne((each, goblin) => {
      const known = describeSenses(each.sim, goblin).others[WARRIOR];
      return known?.sense === 'sign' && known.heeds > each.sim.tick;
    });
    const known = describeSenses(duel.sim, id).others[WARRIOR];
    if (!known) throw new Error('It keeps something of the Warrior');

    expect(groupOf(duel.sim, id)?.heeds).toEqual({
      place: known.place,
      left: known.heeds - duel.sim.tick,
    });
  });

  // Written into the record itself, as no fight holds each of these for sure.
  it.each<[string, Sense, number, number | null]>([
    ['heeds a sign that is a call', 'sign', 100, 100],
    ['heeds no sign that is no call, as that of a light', 'sign', -1, null],
    ['heeds no call once it has heard the foe itself', 'hearing', 100, null],
    ['heeds no call whose time is up', 'sign', 0, null],
  ])('%s', (_, sense, left, shown) => {
    const duel = fight(several);
    run(duel, 10);
    const known = awareness(duel.sim, GOBLIN, WARRIOR) as { sense: Sense; heeds: number };
    known.sense = sense;
    // A record that no call has touched holds 0.
    known.heeds = left < 0 ? 0 : duel.sim.tick + left;

    expect(groupOf(duel.sim, GOBLIN)?.heeds?.left ?? null).toBe(shown);
  });

  it('is shown for none that does not fight by its own brain, nor for the dead', () => {
    const practised = fight();
    run(practised, 1);
    expect(groupOf(practised.sim, GOBLIN)).toBeNull();
    const crowd = fight(several);
    run(crowd, 1);
    // The player: a brain keeps a mind for him, but moves him not.
    expect(groupOf(crowd.sim, WARRIOR)).toBeNull();

    // The bot wins most of its duels: the first that it wins leaves a dead goblin.
    const room = withBot(entry(ROOMS, 'duel'));
    const won = (seed: number): Duel | null => {
      const duel = fight(room, seed);
      run(duel, 1);
      expect(groupOf(duel.sim, GOBLIN)).not.toBeNull();
      while (!duel.ending && duel.sim.tick < 5400) duel.tick();
      return duel.sim.characters[GOBLIN]?.dead ? duel : null;
    };
    let duel: Duel | null = null;
    for (let seed = 1; !duel && seed <= 10; seed++) duel = won(seed);
    if (!duel) throw new Error('The bot won none of ten duels');

    expect(groupOf(duel.sim, GOBLIN)).toBeNull();
  });

  it('is read from copies: writing into what was read changes nothing', () => {
    const { duel, id } = untilOne((each, goblin) => decided(each, goblin).waypoints.length > 0);
    const hash = hashSim(duel.sim);
    const read = groupOf(duel.sim, id);
    const again = structuredClone(read);
    for (const point of read?.waypoints ?? []) Object.assign(point, { x: 99, y: 99, z: 99 });

    expect(groupOf(duel.sim, id)).toEqual(again);
    expect(hashSim(duel.sim)).toBe(hash);
  });

  // `awareness` and `recall` are of the same door, and give what the simulation writes or what only
  // a brain may read.
  it('is read from the copies that the folders of the simulation give out, and nothing else', () => {
    const taken = ['reading.ts', 'overlay.ts'].flatMap((file) => {
      const source = readFileSync(resolve(import.meta.dirname, '../src/debug', file), 'utf8');
      expect(source).not.toMatch(/packages\/sim|@mastema\/sim\//);
      // What is imported for its type alone takes nothing from a run.
      return [...source.matchAll(/import \{([^}]*)\} from '@mastema\/sim'/g)].flatMap(
        ([, names = '']) =>
          names
            .split(',')
            .map((name) => name.trim())
            .filter((name) => name !== '' && !name.startsWith('type ')),
      );
    });

    expect([...new Set(taken)].sort()).toEqual([
      'describeBrain',
      'describeCombat',
      'describeSenses',
      'guardOf',
      'isAlight',
      'lightLevelAt',
      'sightRange',
    ]);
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
