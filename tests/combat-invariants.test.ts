// The four invariants under "Starting numbers" in docs/milestones/m1.md, held against the numbers of
// content/. Changing a number there must keep each of them. Two clauses are of decision 41 in
// docs/milestones/m3.md: only a skill that harms is an attack, and a channel counts from when it is
// broken off.
import { secondsToTicks } from '@mastema/sim';
import type { Skill } from '@mastema/contracts';
import { describe, expect, it } from 'vitest';

import {
  CHARACTERS,
  COMBAT_RULES,
  entry,
  PERSONALITIES,
  ROOMS,
  SKILLS,
} from '../apps/game/src/content';

/** How many ticks longer than the opponent's reaction every windup is, at least. */
const TO_ANSWER = 3;
/** The least damage of a skill worth breaking a guard for. */
const WORTH_A_BREAK = 10;

const rules = entry(COMBAT_RULES, 'rules');

/** The fighters of the duel room, each with what it can do and how late it reacts. */
const fighters = entry(ROOMS, 'duel').spawns.map(({ character, personality }) => {
  const { id, side, skills } = entry(CHARACTERS, character);
  const fought = entry(PERSONALITIES, personality);
  if (fought.brain !== 'utility') throw new Error(`${personality} states no reaction`);
  return {
    id,
    side,
    reaction: secondsToTicks(fought.reaction),
    skills: skills.map((skill) => entry(SKILLS, skill)).filter(({ harm }) => harm !== 'none'),
  };
});

type Fighter = (typeof fighters)[number];

const windup = (skill: Skill) => secondsToTicks(skill.windup);
/** How long after its first blow its user is free, at the soonest. */
const freeAfter = ({ channel, active, recovery }: Skill) =>
  (channel ? 0 : secondsToTicks(active)) + secondsToTicks(recovery);
const opponentsOf = ({ side }: Fighter) => fighters.filter((other) => other.side !== side);

it('takes its numbers from two fighters who oppose each other', () => {
  expect(Object.fromEntries(fighters.map(({ id, reaction }) => [id, reaction]))).toEqual({
    warrior: 17,
    'goblin-skirmisher': 12,
  });
  for (const fighter of fighters) expect(opponentsOf(fighter)).toHaveLength(1);
});

describe.each(fighters)('the $id', (fighter) => {
  const { skills, reaction } = fighter;

  it('cannot lock anyone in stagger', () => {
    const shortest = Math.min(...skills.map(windup));
    for (const skill of skills) {
      const next = freeAfter(skill) + shortest;
      expect(secondsToTicks(skill.stagger), skill.id).toBeLessThan(next);
      // Nor does one time that a channel works hold him until the next.
      const every = secondsToTicks(skill.channel?.every ?? Infinity);
      expect(secondsToTicks(skill.stagger), skill.id).toBeLessThan(every);
    }
  });

  it('has a skill whose feint can fool', () => {
    for (const opponent of opponentsOf(fighter)) {
      // How long before it can hit each skill shows that it is meant.
      const shown = skills.map(
        (skill) => windup(skill) - Math.round(rules.commitmentShare * windup(skill)),
      );
      expect(Math.min(...shown)).toBeLessThan(opponent.reaction);
    }
  });

  it('can have every attack answered', () => {
    for (const opponent of opponentsOf(fighter)) {
      for (const skill of skills) {
        expect(windup(skill), skill.id).toBeGreaterThanOrEqual(opponent.reaction + TO_ANSWER);
      }
    }
  });

  it('is paid by a parry: its slowest skill lands in the stagger', () => {
    const longest = Math.max(...skills.map(windup));
    expect(secondsToTicks(rules.parry.stagger)).toBeGreaterThanOrEqual(reaction + longest);
  });

  it('is paid by a broken guard: its quickest skill worth the name lands in the stagger', () => {
    const worth = skills.filter(({ damage }) => damage >= WORTH_A_BREAK);
    const fastest = Math.min(...worth.map(windup));
    const broken = secondsToTicks(rules.guard.breakStagger);
    expect(broken).toBeGreaterThanOrEqual(reaction + fastest);
    // Whichever skill broke it: its own recovery comes before the next blow.
    for (const skill of skills) {
      expect(broken, skill.id).toBeGreaterThanOrEqual(freeAfter(skill) + fastest);
    }
  });
});
