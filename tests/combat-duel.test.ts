// The fight with the skills and characters of content/. It is here, and not under packages/sim,
// because a package may not read content/.
import {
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
  CHARACTERS,
  COMBAT_RULES,
  entry,
  PERSONALITIES,
  ROOMS,
  SENSES_RULES,
  SKILLS,
} from '../apps/game/src/content';

const room = entry(ROOMS, 'practice');
const WARRIOR = 0;
const DUMMY = 1;

function practice(): Sim {
  return createSim({
    seed: 1,
    world: new FakeWorld(room.boxes),
    lights: [],
    rules: { combat: entry(COMBAT_RULES, 'rules'), senses: entry(SENSES_RULES, 'rules') },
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
  // Windup, commitment, active phase and recovery, as docs/milestones/m1.md states them.
  it.each([
    ['cleave', WARRIOR, [27, 16, 6, 24]],
    ['shield-bash', WARRIOR, [15, 9, 3, 27]],
    ['overhead-smash', WARRIOR, [54, 32, 3, 42]],
    ['goblin-stab', DUMMY, [24, 14, 3, 21]],
    ['goblin-lunge', DUMMY, [36, 22, 6, 36]],
  ] as const)('%s', (skill, character, [windup, commit, active, recovery]) => {
    const sim = practice();
    until(sim, 1);

    until(sim, 2, { kind: 'use', character, skill });

    expect(attackOf(sim, character)?.ticks).toEqual({ windup, commit, active, recovery });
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
