// What the debug panel holds: every number of every content file, with the bounds and the help of
// its schema, and when a change takes hold. No DOM and no engine, so that tests run it in Node.
import type { CONTENT } from '../content';

/** The part of a JSON Schema that the panel reads. */
export interface Schema {
  readonly type?: string;
  readonly description?: string;
  readonly properties?: Readonly<Record<string, Schema>>;
  readonly items?: Schema;
  readonly oneOf?: readonly Schema[];
  readonly allOf?: readonly Schema[];
  readonly $ref?: string;
  readonly definitions?: Readonly<Record<string, Schema>>;
  readonly enum?: readonly unknown[];
  readonly minimum?: number;
  readonly maximum?: number;
}

/** A content table, by the name of its folder. */
export type ContentKind = keyof typeof CONTENT;

/**
 * When a changed number takes hold: `now`; at the next `restart`, for the fight holds its own copy
 * of what it was made of; or after a save and a `reload`, for the picture is built from it once.
 */
export type When = 'now' | 'restart' | 'reload';

const WHEN: Readonly<Record<ContentKind, When>> = {
  ammunition: 'restart',
  atmospheres: 'now',
  burnables: 'restart',
  cameras: 'now',
  characters: 'restart',
  combat: 'restart',
  dungeons: 'reload',
  effects: 'restart',
  feel: 'now',
  fights: 'reload',
  groups: 'restart',
  items: 'restart',
  levels: 'restart',
  'light-sources': 'restart',
  looks: 'reload',
  materials: 'reload',
  personalities: 'restart',
  pieces: 'reload',
  rooms: 'reload',
  senses: 'restart',
  skills: 'restart',
  templates: 'reload',
};

export interface NumberField {
  readonly kind: 'number';
  readonly label: string;
  readonly help: string;
  readonly min: number;
  readonly max: number;
  readonly step: number;
  read(): number;
  /** Pulls the value into the bounds. What is no number changes nothing. */
  write(value: number): void;
}

export interface FieldGroup {
  readonly kind: 'group';
  readonly label: string;
  readonly fields: readonly Field[];
}

export type Field = NumberField | FieldGroup;

export interface ContentFile {
  /** From content/, such as `skills/cleave.json`. */
  readonly path: string;
  readonly name: string;
  readonly fields: readonly Field[];
  /** The whole file as it would be saved. */
  body(): string;
  /** Whether it differs from what was last saved, or loaded. */
  changed(): boolean;
  /** The file now holds `body`. */
  saved(body: string): void;
}

export interface Section {
  readonly kind: ContentKind;
  readonly when: When;
  readonly files: readonly ContentFile[];
}

export interface ModelOptions {
  /** The tables that the game reads, by folder and then by file name. */
  readonly content: Readonly<Record<ContentKind, Readonly<Record<string, unknown>>>>;
  /** The schema of each folder. */
  readonly schemas: Readonly<Record<string, Schema>>;
  /** Told when a number that takes hold at once has changed, and in which folder. */
  readonly atOnce?: (kind: ContentKind) => void;
}

type Json = Record<string, unknown>;

/** What a written number is rounded to, so that 0.1 + 0.2 is saved as 0.3. */
const DIGITS = 6;
/** A range wider than this, holding a whole number, goes in whole steps. */
const WIDE = 500;

const isObject = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * Follows a `$ref` to a definition of the same file. An `allOf` of one is how a schema puts its own
 * description beside a `$ref`.
 */
function follow(schema: Schema, root: Schema): Schema {
  const [only, ...more] = schema.allOf ?? [];
  if (only && more.length === 0) return follow(only, root);
  if (schema.$ref === undefined) return schema;
  const target = root.definitions?.[schema.$ref.replace('#/definitions/', '')];
  if (!target) throw new Error(`The schema has no ${schema.$ref}`);
  return target;
}

/** Whether a value is of this shape, as far as telling the shapes of a `oneOf` apart needs. */
function fits(schema: Schema, value: unknown): boolean {
  if (schema.type === 'null') return value === null;
  if (schema.type === 'number' || schema.type === 'integer') return typeof value === 'number';
  if (schema.type !== 'object' || !isObject(value)) return false;
  return Object.entries(schema.properties ?? {}).every(
    ([key, property]) => !property.enum || property.enum.includes(value[key]),
  );
}

/** The one shape of a value among those that its schema allows. */
function shapeOf(schema: Schema, root: Schema, value: unknown): Schema {
  const followed = follow(schema, root);
  if (!followed.oneOf) return followed;
  const found = followed.oneOf.map((one) => follow(one, root)).find((one) => fits(one, value));
  if (!found) throw new Error(`No shape of the schema fits ${JSON.stringify(value)}`);
  return found;
}

const decimalsOf = (value: number): number => String(value).split('.')[1]?.length ?? 0;

/** Where a value lies: in the draft that is saved and, unless it waits for a reload, in the table. */
interface Place {
  readonly draft: Json;
  readonly live: Json | undefined;
}

interface Walk {
  readonly root: Schema;
  readonly changed: () => void;
}

function numberField(
  { root, changed }: Walk,
  place: Place,
  key: string,
  schema: Schema,
  help: string,
): NumberField {
  const { minimum: min, maximum: max, type } = shapeOf(schema, root, place.draft[key]);
  if (min === undefined || max === undefined) throw new Error(`'${key}' has no bounds`);
  const integer = type === 'integer';
  const read = (): number => place.draft[key] as number;
  const whole = integer || (max - min > WIDE && Number.isInteger(read()));
  return {
    kind: 'number',
    label: key,
    help,
    min,
    max,
    // As fine as the file writes it, or the panel would round what is typed.
    step: whole ? 1 : 10 ** -Math.max(2, decimalsOf(read())),
    read,
    write: (value) => {
      if (!Number.isFinite(value)) return;
      const rounded = integer ? Math.round(value) : Number(value.toFixed(DIGITS));
      const settled = Math.min(max, Math.max(min, rounded));
      if (settled === read()) return;
      place.draft[key] = settled;
      if (place.live) place.live[key] = settled;
      changed();
    },
  };
}

/** The numbers under an object or a list, each in the folders that lead to it. */
function fieldsOf(walk: Walk, { draft, live }: Place, schema: Schema, help: string): Field[] {
  const listed = Array.isArray(draft);
  return Object.keys(draft).flatMap((key): Field[] => {
    const value = draft[key];
    const stated = listed ? schema.items : schema.properties?.[key];
    if (typeof value !== 'number' && (typeof value !== 'object' || value === null)) return [];
    if (!stated) throw new Error(`The schema does not describe '${key}'`);
    const said = stated.description ?? (listed ? help : undefined);
    if (typeof value === 'number') {
      const text = said ?? shapeOf(stated, walk.root, value).description ?? '';
      return [numberField(walk, { draft, live }, key, stated, text)];
    }
    const shape = shapeOf(stated, walk.root, value);
    const place = { draft: value as Json, live: live?.[key] as Json | undefined };
    const fields = fieldsOf(walk, place, shape, said ?? shape.description ?? '');
    return fields.length > 0 ? [{ kind: 'group', label: key, fields }] : [];
  });
}

function fileOf(
  { content, schemas, atOnce }: ModelOptions,
  kind: ContentKind,
  name: string,
): ContentFile {
  const table = content[kind][name] as Json;
  const root = schemas[kind];
  if (!root) throw new Error(`There is no schema for ${kind}/`);
  const draft = structuredClone(table);
  let onDisk = JSON.stringify(draft);
  const when = WHEN[kind];
  const walk: Walk = { root, changed: when === 'now' ? () => atOnce?.(kind) : () => undefined };
  const place = { draft, live: when === 'reload' ? undefined : table };
  return {
    path: `${kind}/${name}.json`,
    name,
    fields: fieldsOf(walk, place, shapeOf(root, root, draft), ''),
    body: () => JSON.stringify(draft),
    changed: () => JSON.stringify(draft) !== onDisk,
    saved: (body) => {
      onDisk = body;
    },
  };
}

/** The folders of the panel: one for each content table, with one for each of its files. */
export function createPanelModel(options: ModelOptions): readonly Section[] {
  const kinds = Object.keys(options.content) as ContentKind[];
  return kinds.map((kind) => ({
    kind,
    when: WHEN[kind],
    files: Object.keys(options.content[kind]).map((name) => fileOf(options, kind, name)),
  }));
}
