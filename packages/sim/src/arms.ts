// The weapons of a run (docs/adr/0013-what-is-found-and-carried.md): whom one fits, which one a
// character holds, and the change that puts each skill of a weapon at the place of one of his own.
// What he holds is read from his skills, which the hash walks, so it is no state of its own. The hand
// does the changing (`combat/hand.ts`).
import type { Item, Skill, Wield } from '@mastema/contracts';

import { relearn } from './brain';
import { ofCharacter, placeOf, type RunningCharacter, type SimCharacter } from './characters';
import { effectOf } from './effects/stats';
import type { RunningSim, Sim, SimRules } from './sim';

/** An item that is a weapon. */
type Weapon = Item & { wield: Wield };

export interface Arms {
  /** The weapons among the items of the rules. */
  readonly weapons: readonly Weapon[];
  /**
   * For each character, by id, his skills as the setup gave them, those of his own weapon. They
   * follow from the setup, so the hash leaves them out.
   */
  readonly own: readonly (readonly Skill[])[];
}

const isWeapon = (item: Item): item is Weapon => item.wield !== null;

/** The place of the skill of an id in a list, or -1. A loop, for a hand asks on every frame. */
function placeIn(skills: readonly Skill[], id: string): number {
  for (let place = 0; place < skills.length; place += 1) {
    if (skills[place]?.id === id) return place;
  }
  return -1;
}

/**
 * The weapons of a new run, or `null` for one without a weapon among its items. It throws for a skill
 * of a weapon that the rules do not hold, that looses an arrow, that gives an effect that there is
 * not, or that another weapon gives too, for what one holds is read from his skills. And it throws
 * for a weapon that replaces a skill that looses arrows: one in the air is still his who has it
 * (`combat/hits.ts`). Asked now, so that a run never stops as one changes.
 */
export function createArms(
  characters: readonly SimCharacter[],
  rules: SimRules | undefined,
): Arms | null {
  const weapons = Object.values(rules?.items ?? {}).filter(isWeapon);
  if (!rules || weapons.length === 0) return null;
  const given = new Set<string>();
  const shoots = characters.flatMap(({ skills }) =>
    skills.flatMap((skill) => (skill.ammunition === null ? [] : [skill.id])),
  );
  for (const { id, wield: does } of weapons) {
    for (const { for: replaced, skill: name } of does.skills) {
      if (given.has(name)) throw new Error(`Two weapons give the skill ${name}`);
      given.add(name);
      if (shoots.includes(replaced)) throw new Error(`${id} cannot replace ${replaced}, a shot`);
      const skill = rules.skills?.[name];
      if (!skill) throw new Error(`The weapon ${id} needs the rules of the skill ${name}`);
      // No arrow is made in a run, and a bow has none but those of the setup.
      if (skill.ammunition !== null) throw new Error(`The skill ${name} of ${id} cannot shoot`);
      for (const { effect } of skill.gives) effectOf(rules.effects, effect);
    }
  }
  return { weapons, own: characters.map(({ skills }) => [...skills]) };
}

/**
 * Whether a character has every skill of his own that an item replaces: for what is no weapon,
 * always.
 */
export function fits(sim: Sim, character: number, item: string): boolean {
  const { arms, rules } = sim as RunningSim;
  const does = rules?.items?.[item]?.wield;
  if (!does) return true;
  const own = arms?.own[character] ?? [];
  for (const swap of does.skills) if (placeIn(own, swap.for) < 0) return false;
  return true;
}

/** Whether a character has every skill that a weapon gives. */
function holds({ skills }: SimCharacter, { wield: does }: Weapon): boolean {
  for (const { skill } of does.skills) if (placeIn(skills, skill) < 0) return false;
  return true;
}

/** The id of the weapon that a character holds, or `null` for his own. It allocates nothing. */
export function wieldedOf(sim: Sim, character: number): string | null {
  const { arms, characters } = sim as RunningSim;
  if (!arms) return null;
  const who = ofCharacter(characters, character);
  for (const weapon of arms.weapons) if (holds(who, weapon)) return weapon.id;
  return null;
}

/**
 * Changes a character to a weapon, or from it back to his own: each skill that it gives takes the
 * place of the one that it replaces, and every brain learns what he now holds. A cooldown stays at
 * its place, and so does what he has asked for and that waits: a blow pressed as he changes is struck
 * with what he then holds.
 */
export function wield(
  sim: RunningSim,
  character: RunningCharacter,
  { id, wield: does }: Item,
): void {
  const own = sim.arms?.own[character.id];
  if (!own || !does) return;
  const inHand = wieldedOf(sim, character.id) !== id;
  const { intent, skills } = character;
  const waits = intent.request === 'use' ? placeIn(skills, intent.skill) : -1;
  for (const [place, skill] of own.entries()) character.skills[place] = skill;
  for (const swap of inHand ? does.skills : []) {
    const given = sim.rules?.skills?.[swap.skill];
    if (given) character.skills[placeIn(own, swap.for)] = given;
  }
  intent.skill = skills[waits]?.id ?? intent.skill;
  sim.events.push({
    kind: 'wielded',
    character: character.id,
    item: id,
    inHand,
    at: placeOf(character),
  });
  relearn(sim, character);
}
