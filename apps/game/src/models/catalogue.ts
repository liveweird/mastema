// What the model browser shows: every character of content, then the things, by their groups. The
// title reads it (options.ts), so it takes nothing of the simulation. No engine, so that tests run
// it in Node.
import type { Character, Look } from '@mastema/contracts';

import { BURNABLES, CHARACTERS, entry, ITEMS, LOOKS } from '../content';

/** The groups of the list, in their order. */
export const GROUPS = [
  { id: 'classes', name: 'Classes' },
  { id: 'enemies', name: 'Enemies' },
  { id: 'finds', name: 'Finds and weapons' },
  { id: 'burning', name: 'Things that burn' },
  { id: 'doors', name: 'Doors and webs' },
  { id: 'walls', name: 'Walls' },
  { id: 'storeys', name: 'Storeys and stairs' },
  { id: 'pillars', name: 'Pillars' },
  { id: 'floors', name: 'Floors' },
  { id: 'mine', name: 'The old mine' },
  { id: 'graves', name: 'Graves' },
  { id: 'lights', name: 'Lights and rubble' },
  { id: 'kaykit', name: 'The old KayKit look' },
] as const;

export type Group = (typeof GROUPS)[number]['id'];

interface Listed {
  /** What the address names (`models=`). */
  readonly id: string;
  /** As the list names it. */
  readonly name: string;
  readonly group: Group;
}

export interface Figure extends Listed {
  readonly kind: 'figure';
  readonly character: Character;
  readonly look: Look;
  /** Whether it is drawn as the player's own figure is: the classes alone. */
  readonly own: boolean;
}

/** Which list of a room a thing stands in, and so how the game draws it (things.ts). */
export type Stand =
  | { readonly as: 'piece' }
  | { readonly as: 'find'; readonly item: string }
  | { readonly as: 'treasure' }
  | { readonly as: 'burnable'; readonly burnable: string }
  /** What a flask spills, which stands in no list of a room: a find of the flask brings it. */
  | { readonly as: 'pool'; readonly item: string; readonly burnable: string }
  | { readonly as: 'door' }
  | { readonly as: 'web' }
  | { readonly as: 'web-over'; readonly over: 'treasure' | 'brazier' | 'torch' };

/** One way that the game shows a thing. */
export interface State {
  /** As the address names it (`clip=`). */
  readonly id: string;
  readonly name: string;
}

export interface Thing extends Listed {
  readonly kind: 'thing';
  /** The piece of content that it shows. */
  readonly piece: string;
  readonly stand: Stand;
  /** The ways that it can be shown, the first at first; none for one that is only ever one way. */
  readonly states: readonly State[];
}

export type Model = Figure | Thing;

/** `orc-brute` reads "Orc brute". */
const nameOf = (id: string): string =>
  `${id.charAt(0).toUpperCase()}${id.slice(1).replaceAll('-', ' ')}`;

const statesOf = (...ids: readonly string[]): State[] =>
  ids.map((id) => ({ id, name: nameOf(id) }));

const DOOR = statesOf('shut', 'open', 'burning', 'charred', 'burnt');
const WEB = statesOf('whole', 'cut', 'burnt');
const FIRE = statesOf('whole', 'burning', 'charred', 'burnt');
const POOL = statesOf('dark', 'burning', 'burnt');

const thing = (
  group: Group,
  id: string,
  name: string,
  piece = id,
  stand: Stand = { as: 'piece' },
  states: readonly State[] = [],
): Thing => ({ kind: 'thing', group, id, name, piece, stand, states });

/** Pieces that stand by themselves, each as its id and name. */
const pieces = (group: Group, names: Readonly<Record<string, string>>): Thing[] =>
  Object.entries(names).map(([id, name]) => thing(group, id, name));

const item = (id: string): Thing => {
  const { name, piece } = entry(ITEMS, id);
  return thing('finds', id, name, piece, { as: 'find', item: id });
};

const burnable = (id: string): Thing =>
  thing(
    'burning',
    id,
    nameOf(id),
    entry(BURNABLES, id).piece,
    { as: 'burnable', burnable: id },
    FIRE,
  );

const webOver = (over: 'treasure' | 'brazier' | 'torch', id: string, name: string): Thing =>
  thing('doors', id, name, id, { as: 'web-over', over }, WEB);

const FIGURES: readonly Figure[] = Object.values(CHARACTERS)
  .map((character): Figure => ({
    kind: 'figure',
    group: character.side === 'adventurers' ? 'classes' : 'enemies',
    id: character.id,
    name: nameOf(character.id),
    character,
    look: entry(LOOKS, character.id),
    own: character.side === 'adventurers',
  }))
  // The classes first, and each group in the order of the table.
  .toSorted((a, b) => Number(b.own) - Number(a.own));

const THINGS: readonly Thing[] = [
  item('axe'),
  item('healing-potion'),
  item('oil-flask'),
  item('elixir-of-swiftness'),
  item('elixir-of-stoneskin'),
  item('elixir-of-owls-eyes'),
  thing('finds', 'reliquary', 'Reliquary', 'reliquary', { as: 'treasure' }),
  burnable('barrel'),
  burnable('crate'),
  thing(
    'burning',
    'oil',
    'Pool of oil',
    'oil-flask',
    { as: 'pool', item: 'oil-flask', burnable: 'oil' },
    POOL,
  ),
  ...pieces('burning', { 'charred-heap': 'Charred heap' }),
  thing('doors', 'door', 'Door', 'door-leaf', { as: 'door' }, DOOR),
  ...pieces('doors', { gate: 'Gate', 'well-grate': 'Well grate' }),
  thing('doors', 'web', 'Web across a way', 'web-half', { as: 'web' }, WEB),
  webOver('treasure', 'web-chest', 'Web over a reliquary'),
  webOver('brazier', 'web-brazier', 'Web over a brazier'),
  webOver('torch', 'web-wall', 'Web before a torch'),
  ...pieces('doors', {
    'cobweb-corner': 'Cobweb in a corner',
    'cobweb-span': 'Cobweb from a pier to a wall',
    'cobweb-piers': 'Cobweb between two piers',
  }),
  ...pieces('walls', {
    'wall-a': 'Wall A',
    'wall-b': 'Wall B',
    'wall-c': 'Wall C',
    'wall-low-a': 'Low wall A',
    'wall-low-b': 'Low wall B',
    'wall-low-c': 'Low wall C',
    'wall-ruin': 'Ruined wall',
    niche: 'Niche',
  }),
  ...pieces('storeys', {
    'storey-wall-a': 'Storey wall A',
    'storey-wall-b': 'Storey wall B',
    'storey-wall-c': 'Storey wall C',
    'storey-loculus': 'Storey wall with loculi',
    'storey-corner': 'Storey corner',
    'storey-low-a': 'Low storey wall A',
    'storey-low-b': 'Low storey wall B',
    'storey-low-corner': 'Low storey corner',
    'stair-flight-1': 'Stair flight 1',
    'stair-flight-2': 'Stair flight 2',
    'stair-flight-3': 'Stair flight 3',
    'stair-flight-4': 'Stair flight 4',
    'stair-head': 'Stair head',
    'stair-down': 'Stair down',
    steps: 'Steps',
  }),
  ...pieces('pillars', {
    'pier-a': 'Pier A',
    'pier-b': 'Pier B',
    'pier-arch-a': 'Pier with arch A',
    'pier-arch-b': 'Pier with arch B',
    'pier-broken': 'Broken pier',
    'pier-fallen': 'Fallen pier',
    'pier-stump': 'Pier stump',
  }),
  ...pieces('floors', {
    'floor-slab-a': 'Floor slab A',
    'floor-slab-b': 'Floor slab B',
    'floor-slab-c': 'Floor slab C',
    'floor-edge': 'Floor edge',
  }),
  ...pieces('mine', {
    'rock-wall-a': 'Rock wall A',
    'rock-wall-b': 'Rock wall B',
    'rock-wall-c': 'Rock wall C',
    'rock-low-a': 'Broken rock A',
    'rock-low-b': 'Broken rock B',
    'rock-low-c': 'Broken rock C',
    'rock-pillar': 'Rock pillar',
    'rock-boulder': 'Boulder',
    'rock-scree-a': 'Scree A',
    'rock-scree-b': 'Scree B',
    'mine-floor-a': 'Mine floor A',
    'mine-floor-b': 'Mine floor B',
    'mine-floor-c': 'Mine floor C',
    'mine-frame': 'Timber frame',
    'mine-frame-narrow': 'Narrow timber frame',
    'mine-prop': 'Timber prop',
    'mine-rail': 'Rails',
    'mine-rail-end': 'Rails that end',
    'mine-cart': 'Mine cart',
    'mine-cart-tipped': 'Tipped mine cart',
    'ore-heap': 'Ore heap',
    'mine-boards': 'Loose boards',
    'mine-tools': 'Pick and shovel',
  }),
  ...pieces('graves', {
    'sarcophagus-a': 'Sarcophagus A',
    'sarcophagus-b': 'Sarcophagus B',
    tomb: 'Tomb',
    'tomb-open': 'Open tomb',
    'ledger-a': 'Ledger stone A',
    'ledger-b': 'Ledger stone B',
    'ledger-c': 'Ledger stone C',
    bier: 'Bier',
    skulls: 'Skulls',
    bones: 'Bones',
  }),
  ...pieces('lights', {
    brazier: 'Brazier',
    'fire-basket': 'Fire basket',
    'pyre-bed': 'Pyre bed',
    'cinders-a': 'Cinders A',
    'cinders-b': 'Cinders B',
    'rubble-a': 'Rubble A',
    'rubble-b': 'Rubble B',
  }),
  ...pieces('kaykit', {
    'kaykit-wall': 'KayKit wall',
    'kaykit-floor': 'KayKit floor',
    'kaykit-pillar': 'KayKit pillar',
    'kaykit-gate': 'KayKit gate',
    'kaykit-rubble': 'KayKit rubble',
    'kaykit-torch': 'KayKit torch',
    'kaykit-candles': 'KayKit candles',
  }),
];

export const MODELS: readonly Model[] = [...FIGURES, ...THINGS];

/** The model of this id, or the first where there is none. */
export function modelNamed(id: string | null): Model {
  const found = MODELS.find((model) => model.id === id) ?? MODELS[0];
  if (!found) throw new Error('content/ has no character');
  return found;
}

/** The id of the state of a thing that `asked` names, or its first; `asked` for one without. */
export function stateNamed({ states }: Thing, asked: string): string {
  return states.find(({ id }) => id === asked)?.id ?? states[0]?.id ?? asked;
}
