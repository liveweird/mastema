// The fight with the skills and characters of content/. It is here, and not under packages/sim,
// because a package may not read content/.
import {
  actionOf,
  attackOf,
  type Command,
  createSim,
  describeCombat,
  type Sim,
  type SimEvent,
  step,
} from '@mastema/sim';
import { FakeWorld } from '@mastema/sim/testing';
import { describe, expect, it } from 'vitest';

import {
  BURNABLES,
  CHARACTERS,
  CONTENT,
  entry,
  PERSONALITIES,
  PIECES,
  ROOMS,
  SKILLS,
} from '../apps/game/src/content';
import { rulesOf } from '../apps/game/src/duel';
import { boxesOf } from '../apps/game/src/world/pieces';

const room = entry(ROOMS, 'practice');
const WARRIOR = 0;
const DUMMY = 1;

function practice(): Sim {
  return createSim({
    seed: 1,
    world: new FakeWorld(boxesOf(room, PIECES, BURNABLES)),
    lights: [],
    rules: rulesOf(CONTENT),
    characters: room.spawns.map(({ character, control, personality, position, facing }) => ({
      character: entry(CHARACTERS, character),
      skills: entry(CHARACTERS, character).skills.map((id) => entry(SKILLS, id)),
      personality: entry(PERSONALITIES, personality),
      control,
      position,
      facing,
    })),
  });
}

/** Steps until `tick`, with the commands on the first step, and gives the events. */
function until(sim: Sim, tick: number, ...commands: Command[]): SimEvent[] {
  const events: SimEvent[] = [];
  for (let first = true; sim.tick < tick; first = false) {
    step(sim, first ? commands : []);
    events.push(...sim.events);
  }
  return events;
}

describe('the phases of each skill, in ticks', () => {
  // Windup, commitment, active phase, recovery and interval. The milestones state the first ones, and docs/playtests/m1.md what
  // changed since.
  it.each([
    ['cleave', WARRIOR, [24, 14, 6, 27, 0]],
    ['shield-bash', WARRIOR, [15, 9, 3, 27, 0]],
    ['overhead-smash', WARRIOR, [54, 32, 3, 42, 0]],
    ['whirlwind', WARRIOR, [30, 18, 96, 36, 24]],
    ['hold-ground', WARRIOR, [12, 7, 3, 12, 0]],
    ['goblin-stab', DUMMY, [24, 14, 3, 21, 0]],
    ['goblin-lunge', DUMMY, [36, 22, 6, 36, 0]],
  ] as const)('%s', (skill, character, [windup, commit, active, recovery, every]) => {
    const sim = practice();
    until(sim, 1);

    until(sim, 2, { kind: 'use', character, skill });

    expect(attackOf(sim, character)?.ticks).toEqual({
      windup,
      commit,
      active,
      recovery,
      every,
    });
  });
});

describe('the practice room', () => {
  it('lets a Cleave take 20 health from the dummy', () => {
    const sim = practice();
    until(sim, 1);

    until(sim, 60, { kind: 'use', character: WARRIOR, skill: 'cleave' });

    expect(describeCombat(sim, DUMMY).health).toBe(40);
  });

  it('lets the dummy kill a Warrior who stands still', () => {
    const sim = practice();

    const events = until(sim, 1800);

    expect(events.filter(({ kind }) => kind === 'ended')).toEqual([
      { kind: 'ended', winner: 'greenskins' },
    ]);
  });
});

describe('the dummy, met with each verb', () => {
  /** The practice room on the last tick before the dummy's first stab can hit, at tick 144. */
  function struck(): Sim {
    const sim = practice();
    until(sim, 143);
    expect(attackOf(sim, DUMMY)).toMatchObject({ skill: 'goblin-stab', phase: 'windup' });
    return sim;
  }

  it('is staggered for 72 by a guard raised 6 ticks before the blow', () => {
    const sim = practice();
    until(sim, 137);

    until(sim, 138, { kind: 'guard', character: WARRIOR, up: true });
    const events = until(sim, 144);

    expect(events).toContainEqual(expect.objectContaining({ kind: 'parried', character: WARRIOR }));
    expect(events).toContainEqual(
      expect.objectContaining({ kind: 'staggered', character: DUMMY, ticks: 72 }),
    );
    expect(describeCombat(sim, WARRIOR)).toMatchObject({ health: 100, energy: 100 });
  });

  it('takes 18 energy from a Warrior whose guard was raised early', () => {
    const sim = practice();
    until(sim, 100);

    // The most that one tick takes: the blow. Holding the guard takes a little on each of them.
    let most = 0;
    let before = 100;
    for (let tick = 101; tick <= 150; tick += 1) {
      until(sim, tick, { kind: 'guard', character: WARRIOR, up: true });
      const { energy } = describeCombat(sim, WARRIOR);
      most = Math.max(most, before - energy);
      before = energy;
    }

    expect(most).toBeCloseTo(18, 0);
    expect(describeCombat(sim, WARRIOR)).toMatchObject({ health: 100 });
  });

  it('misses one who dodges on the tick of the blow', () => {
    const sim = struck();

    until(sim, 170, { kind: 'dodge', character: WARRIOR });

    expect(describeCombat(sim, WARRIOR)).toMatchObject({ health: 100 });
  });

  it('can be hit by the slowest skill after a parry: the parry pays', () => {
    const sim = practice();
    until(sim, 137);
    until(sim, 138, { kind: 'guard', character: WARRIOR, up: true });
    until(sim, 144, { kind: 'guard', character: WARRIOR, up: false });
    // The reaction of the bot, 17 ticks, and then a Smash.
    until(sim, 160);

    until(sim, 161, { kind: 'use', character: WARRIOR, skill: 'overhead-smash' });
    until(sim, 214);
    expect(actionOf(sim, DUMMY).kind).toBe('stagger');
    until(sim, 215);

    expect(describeCombat(sim, DUMMY).health).toBe(15);
  });
});
