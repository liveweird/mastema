// The schema of each content table, for the bounds and the help of the debug panel. Only the panel's
// own chunk imports it, so the game does not carry them.
import schemaOf from '@mastema/contracts/schema-of.json';
import ammunition from '@mastema/contracts/schemas/ammunition.schema.json';
import atmosphere from '@mastema/contracts/schemas/atmosphere.schema.json';
import burnable from '@mastema/contracts/schemas/burnable.schema.json';
import camera from '@mastema/contracts/schemas/camera.schema.json';
import character from '@mastema/contracts/schemas/character.schema.json';
import combatRules from '@mastema/contracts/schemas/combat-rules.schema.json';
import dungeon from '@mastema/contracts/schemas/dungeon.schema.json';
import effect from '@mastema/contracts/schemas/effect.schema.json';
import feel from '@mastema/contracts/schemas/feel.schema.json';
import fight from '@mastema/contracts/schemas/fight.schema.json';
import groupRules from '@mastema/contracts/schemas/group-rules.schema.json';
import item from '@mastema/contracts/schemas/item.schema.json';
import level from '@mastema/contracts/schemas/level.schema.json';
import lightSource from '@mastema/contracts/schemas/light-source.schema.json';
import look from '@mastema/contracts/schemas/look.schema.json';
import material from '@mastema/contracts/schemas/material.schema.json';
import personality from '@mastema/contracts/schemas/personality.schema.json';
import piece from '@mastema/contracts/schemas/piece.schema.json';
import room from '@mastema/contracts/schemas/room.schema.json';
import sensesRules from '@mastema/contracts/schemas/senses-rules.schema.json';
import skill from '@mastema/contracts/schemas/skill.schema.json';
import template from '@mastema/contracts/schemas/template.schema.json';

import type { Schema } from './model';

const BY_NAME: Readonly<Record<string, Schema>> = {
  ammunition,
  atmosphere,
  burnable,
  camera,
  character,
  'combat-rules': combatRules,
  dungeon,
  effect,
  feel,
  fight,
  'group-rules': groupRules,
  item,
  level,
  'light-source': lightSource,
  look,
  material,
  personality,
  piece,
  room,
  'senses-rules': sensesRules,
  skill,
  template,
};

/** By the folder of content/. */
export const SCHEMAS: Readonly<Record<string, Schema>> = Object.fromEntries(
  Object.entries(schemaOf).map(([folder, name]) => {
    const schema = BY_NAME[name];
    if (!schema) throw new Error(`The panel has no schema '${name}'`);
    return [folder, schema];
  }),
);
