// The one typed door to content/. No engine here.
import goblinSkirmisher from '@mastema/content/characters/goblin-skirmisher.json';
import warrior from '@mastema/content/characters/warrior.json';
import combatRules from '@mastema/content/combat/rules.json';
import feelStandard from '@mastema/content/feel/standard.json';
import brazier from '@mastema/content/light-sources/brazier.json';
import fungus from '@mastema/content/light-sources/fungus.json';
import pyre from '@mastema/content/light-sources/pyre.json';
import rune from '@mastema/content/light-sources/rune.json';
import shaft from '@mastema/content/light-sources/shaft.json';
import torch from '@mastema/content/light-sources/torch.json';
import averagePlayer from '@mastema/content/personalities/average-player.json';
import goblinPersonality from '@mastema/content/personalities/goblin-skirmisher.json';
import trainingDummy from '@mastema/content/personalities/training-dummy.json';
import duel from '@mastema/content/rooms/duel.json';
import lightKinds from '@mastema/content/rooms/light-kinds.json';
import practice from '@mastema/content/rooms/practice.json';
import torchRoom from '@mastema/content/rooms/torch-room.json';
import sensesRules from '@mastema/content/senses/rules.json';
import cleave from '@mastema/content/skills/cleave.json';
import goblinLunge from '@mastema/content/skills/goblin-lunge.json';
import goblinStab from '@mastema/content/skills/goblin-stab.json';
import overheadSmash from '@mastema/content/skills/overhead-smash.json';
import shieldBash from '@mastema/content/skills/shield-bash.json';
import type {
  Character,
  CombatRules,
  Feel,
  LightSource,
  Personality,
  Room,
  SensesRules,
  Skill,
} from '@mastema/contracts';

/** The content of one kind, by id. */
export type Table<T> = Readonly<Record<string, T>>;

function byId<T extends { readonly id: string }>(items: readonly T[]): Table<T> {
  return Object.fromEntries(items.map((item) => [item.id, item]));
}

/** What the table holds under the id. It throws for an id that content does not have. */
export function entry<T>(table: Table<T>, id: string): T {
  const found = Object.hasOwn(table, id) ? table[id] : undefined;
  if (found === undefined) throw new Error(`content/ has no '${id}'`);
  return found;
}

// `make check` validates every file in content/ against its schema, so a cast is enough where the
// compiler reads a plain string for a name. Elsewhere `satisfies` lets it check the shape itself.
export const CHARACTERS = byId([warrior as Character, goblinSkirmisher as Character]);
export const COMBAT_RULES = byId([combatRules satisfies CombatRules]);
export const FEEL = byId([feelStandard as Feel]);
export const LIGHT_SOURCES = byId([
  torch as LightSource,
  brazier as LightSource,
  pyre as LightSource,
  shaft as LightSource,
  fungus as LightSource,
  rune as LightSource,
]);
export const PERSONALITIES = byId([
  goblinPersonality as Personality,
  averagePlayer as Personality,
  trainingDummy as Personality,
]);
export const ROOMS = byId([duel as Room, practice as Room, torchRoom as Room, lightKinds as Room]);
export const SENSES_RULES = byId([sensesRules satisfies SensesRules]);
export const SKILLS = byId([
  cleave as Skill,
  shieldBash as Skill,
  overheadSmash as Skill,
  goblinStab as Skill,
  goblinLunge as Skill,
]);

/** Every table, under the name of its folder in content/. */
export const CONTENT = {
  characters: CHARACTERS,
  combat: COMBAT_RULES,
  feel: FEEL,
  'light-sources': LIGHT_SOURCES,
  personalities: PERSONALITIES,
  rooms: ROOMS,
  senses: SENSES_RULES,
  skills: SKILLS,
};
