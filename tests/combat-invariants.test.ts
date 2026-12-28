// The four invariants under "Starting numbers" in docs/milestones/m1.md, held against the numbers of
// content/ for every two who meet: in the duel room and in the fights of content/fights. Changing a
// number there must keep each of them. Decision 41 of docs/milestones/m3.md states four clauses:
// only a skill that harms is an attack; beyond the duel's pair, a skill of under 10 harm need not be
// answerable, for the Shield Bash is the tool against the slow; a parry must pay only for those who
// parry; and a channel counts from when it is broken off.
//
// The other classes (docs/milestones/m5.md) meet everyone in the Warrior's place. That every attack
// can be answered is there for what is done to the player: it is held for what is done to each class,
// and for the Warrior's own as before, but not for what another class does. The Rogue's Stab and
// Backstab are quicker than an orc can answer, and are meant to be. Nor does a broken
// guard pay for the shot after which the Hunter has to load: RELOADS.
//
// They hold on every level (docs/design/levels.md), with the enemies as that level makes them.
import { secondsToTicks } from '@mastema/sim';
import type { Skill, Spawn } from '@mastema/contracts';
import { describe, expect, it } from 'vitest';

import { CLASSES, DEFAULT_CLASS } from '../apps/game/src/classes';
import {
  AMMUNITION,
  CHARACTERS,
  COMBAT_RULES,
  entry,
  FIGHTS,
  LEVELS,
  PERSONALITIES,
  ROOMS,
  SKILLS,
} from '../apps/game/src/content';
import { roomOf, withClass } from '../apps/game/src/duel';
import { LEVEL_NAMES, type LevelName } from '../apps/game/src/level';
import { onLevel } from '../apps/game/src/level-factors';

/**
 * The Hunter's Crippling Bolt: its recovery is the reload of his crossbow (docs/milestones/m5.md, 2.2),
 * longer than the stagger of a broken guard.
 */
const RELOADS = 'crippling-bolt';

/** How many ticks longer than the opponent's reaction every windup is, at least. */
const TO_ANSWER = 3;
/** The least damage of a skill worth breaking a guard for, and of one that must be answerable. */
const WORTH_A_BREAK = 10;

const rules = entry(COMBAT_RULES, 'rules');

/**
 * The most that a blow of it takes from the front: on one who has not been alerted to the attacker it
 * counts for `ambush` times its damage, and such a one has still to be able to answer it.
 */
const mostOf = ({ damage, ambush }: Skill): number => damage * ambush;

/**
 * An attack is a skill that harms, itself or by its arrow. The numbers of a shot are then its own and
 * its arrow's, added, and of the arrow's kind of harm.
 */
function attacksOf(skill: Skill): Skill[] {
  if (skill.ammunition === null) return skill.harm === 'none' ? [] : [skill];
  const arrow = entry(AMMUNITION, skill.ammunition);
  const numbers = {
    damage: skill.damage + arrow.damage,
    harm: arrow.harm,
    guardCost: skill.guardCost + arrow.guardCost,
    stagger: skill.stagger + arrow.stagger,
  };
  return [{ ...skill, ...numbers }];
}

/** A character as it is fought: what it can do, how late it reacts and whether it parries. */
function fighterOf({ character, personality }: Spawn, level: LevelName) {
  const { character: put, personality: fought } = onLevel(
    entry(LEVELS, level),
    entry(CHARACTERS, character),
    entry(PERSONALITIES, personality),
  );
  const { id, side, skills } = put;
  if (fought.brain !== 'utility') throw new Error(`${personality} states no reaction`);
  return {
    name: `${id} as ${personality}`,
    id,
    side,
    reaction: secondsToTicks(fought.reaction),
    parries: fought.parryShare > 0,
    skills: skills.flatMap((skill) => attacksOf(entry(SKILLS, skill))),
  };
}

type Fighter = ReturnType<typeof fighterOf>;

const otherClasses = Object.entries(CLASSES).flatMap(([name, its]) =>
  name === DEFAULT_CLASS ? [] : [its],
);
/** Whether it is the player as a class other than the Warrior. */
const isAnotherClass = ({ id }: { readonly id: string }): boolean =>
  otherClasses.some(({ character }) => character === id);

/** The duel room, as content has it and with each other class in the player's place. */
const inDuel = [
  entry(ROOMS, 'duel'),
  ...otherClasses.map((its) => withClass(entry(ROOMS, 'duel'), its)),
].map(({ spawns }) => spawns);
/** Who starts in the duel room, and in each fight. */
const meetings = [
  ...inDuel,
  ...Object.values(FIGHTS).flatMap((fight) => {
    const room = roomOf(fight);
    return [room, ...otherClasses.map((its) => withClass(room, its))].map(({ spawns }) => spawns);
  }),
];
/** Everyone who meets anyone, as they are on a level, and whom each of them meets. */
function metOn(level: LevelName) {
  const of = (spawn: Spawn) => fighterOf(spawn, level);
  const fighters = [
    ...new Map(meetings.flat().map((spawn) => [of(spawn).name, of(spawn)])).values(),
  ];

  /** Those of another side whom a fighter meets somewhere. */
  const opponentsOf = ({ name }: Fighter): Fighter[] => {
    const met = meetings.flatMap((spawns) => {
      const here = spawns.map(of);
      const own = here.find((other) => other.name === name);
      return own ? here.filter(({ side }) => side !== own.side) : [];
    });
    return fighters.filter((other) => met.some((one) => one.name === other.name));
  };

  const duellists = inDuel.flat().map((spawn) => of(spawn).name);
  /** The pair that the rules were made for, which keeps them as M1 wrote them. */
  const isTheDuel = (a: Fighter, b: Fighter): boolean =>
    duellists.includes(a.name) && duellists.includes(b.name);

  return { fighters, opponentsOf, isTheDuel };
}

const { fighters, opponentsOf } = metOn('normal');

const windup = (skill: Skill) => secondsToTicks(skill.windup);
/** How long after its first blow its user is free, at the soonest. */
const freeAfter = ({ channel, active, recovery }: Skill) =>
  (channel ? 0 : secondsToTicks(active)) + secondsToTicks(recovery);

it('holds them for everyone who meets in content', () => {
  expect(Object.fromEntries(fighters.map(({ id, reaction }) => [id, reaction]))).toEqual({
    warrior: 17,
    'goblin-skirmisher': 12,
    'goblin-archer': 12,
    'orc-warrior': 18,
    'orc-brute': 21,
    rogue: 17,
    hunter: 17,
  });
  const pairs = fighters.flatMap((fighter) =>
    opponentsOf(fighter).map((other) => `${fighter.id} against ${other.id}`),
  );
  expect(pairs.sort()).toEqual([
    'goblin-archer against hunter',
    'goblin-archer against rogue',
    'goblin-archer against warrior',
    'goblin-skirmisher against hunter',
    'goblin-skirmisher against rogue',
    'goblin-skirmisher against warrior',
    'hunter against goblin-archer',
    'hunter against goblin-skirmisher',
    'hunter against orc-brute',
    'hunter against orc-warrior',
    'orc-brute against hunter',
    'orc-brute against rogue',
    'orc-brute against warrior',
    'orc-warrior against hunter',
    'orc-warrior against rogue',
    'orc-warrior against warrior',
    'rogue against goblin-archer',
    'rogue against goblin-skirmisher',
    'rogue against orc-brute',
    'rogue against orc-warrior',
    'warrior against goblin-archer',
    'warrior against goblin-skirmisher',
    'warrior against orc-brute',
    'warrior against orc-warrior',
  ]);
});

it('counts the shot as an attack, with the harm of its arrow, and no call', () => {
  const skillsOf = (name: string) =>
    Object.fromEntries(
      (fighters.find(({ id }) => id === name)?.skills ?? []).map(({ id, damage }) => [id, damage]),
    );

  expect(skillsOf('goblin-archer')).toEqual({ 'goblin-shot': 12, 'goblin-stab': 15 });
  expect(Object.keys(skillsOf('orc-warrior'))).toEqual(['orc-hew', 'orc-shield-punch']);
});

describe.each(LEVEL_NAMES)('on %s', (level) => {
  const { fighters, opponentsOf, isTheDuel } = metOn(level);

  describe.each(fighters)('$name', (fighter) => {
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
        expect(Math.min(...shown), opponent.id).toBeLessThan(opponent.reaction);
      }
    });

    it.skipIf(isAnotherClass(fighter))(
      'can have every attack answered, or every one that hurts much',
      () => {
        for (const opponent of opponentsOf(fighter)) {
          const least = isTheDuel(fighter, opponent) ? 0 : WORTH_A_BREAK;
          for (const skill of skills.filter((skill) => mostOf(skill) >= least)) {
            expect(windup(skill), `${skill.id} against ${opponent.id}`).toBeGreaterThanOrEqual(
              opponent.reaction + TO_ANSWER,
            );
          }
        }
      },
    );

    it.runIf(fighter.parries)('is paid by a parry: its slowest skill lands in the stagger', () => {
      const longest = Math.max(...skills.map(windup));
      expect(secondsToTicks(rules.parry.stagger)).toBeGreaterThanOrEqual(reaction + longest);
    });

    it('is paid by a broken guard: its quickest skill worth the name lands in the stagger', () => {
      // By its plain damage: who has blocked him is alerted to him, so no ambush counts here.
      const worth = skills.filter(({ damage }) => damage >= WORTH_A_BREAK);
      const fastest = Math.min(...worth.map(windup));
      const broken = secondsToTicks(rules.guard.breakStagger);
      expect(broken).toBeGreaterThanOrEqual(reaction + fastest);
      // Whichever skill broke it: its own recovery comes before the next blow.
      for (const skill of skills.filter(({ id }) => id !== RELOADS)) {
        expect(broken, skill.id).toBeGreaterThanOrEqual(freeAfter(skill) + fastest);
      }
    });
  });
});
