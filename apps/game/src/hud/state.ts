// What the bars, the skill row and the end screen say: read from the fight, nothing decided here.
// No DOM, so that tests run it in Node.
import {
  type Action,
  actionOf,
  type ActiveEffect,
  arrowsIn,
  arrowsOf,
  type Attack,
  attackOf,
  type BurnableState,
  burnableOf,
  carriedIn,
  carriedOf,
  cooldownOf,
  describeCombat,
  doorOf,
  type DoorState,
  drinkOf,
  effectsOf,
  handOf,
  holdsFlame,
  itemOfFind,
  type Refusal,
  refusalOf,
  type Sim,
  TICKS_PER_SECOND,
  type Vitals,
  vitalsOf,
  wieldedOf,
  type Work,
  workOf,
  worthOf,
} from '@mastema/sim';

import { isKeyToADoor } from '../door-key';
import {
  AMMUNITION,
  BURNABLES,
  ELIXIR,
  entry,
  ITEMS,
  OIL,
  POTION,
  SKILLS,
  WEAPON,
} from '../content';
import type { Duel } from '../duel';
import { actOf } from '../input/bindings';
import type { Bindings } from '../input/input';
import { labelOf } from '../input/keys';
import type { PlayerView } from '../render/view';
import { endShows } from '../restart';
import { poolsOf } from '../oil';
import { weaponsFor } from '../weapons';
import { type ChipView, createChips, type Harm, harmOf } from './effects';
import { type Glass, glassOf } from './glass';
import { createTally, type Tally } from './tally';
import { createTreasureLine } from './treasure';

/** How long a refused skill flashes, in ticks. */
export const FLASH_TICKS = 30;

/** How long it is said why the free hand or the torch got nothing, in ticks. */
export const NOTICE_TICKS = TICKS_PER_SECOND;

/**
 * The two slots after the skills. They are no skills of the character, but ways to defend. After
 * them come the slots of the potion, of the elixir, in a run with a flask of the oil and, for one
 * whom a weapon fits, of the weapon.
 */
export const DEFENCES = ['guard', 'dodge'] as const;

/** The slot of whichever elixir he carries, and what it is called while he carries none. */
export const ELIXIR_SLOT = 'elixir';
export const NO_ELIXIR = 'Elixir';
/** The same of the weapon that he carries. */
export const WEAPON_SLOT = 'weapon';
export const NO_WEAPON = 'Weapon';
/** The slot of his torch, which the swap key takes and puts away. */
export const TORCH_SLOT = 'torch';

/** Where his torch is: in his hand lit or dark, put away, or no longer on him. */
export type TorchShows = 'lit' | 'dark' | 'away' | 'gone';

export interface SlotView {
  /**
   * The id of a skill or of the potion, one of `DEFENCES`, `ELIXIR_SLOT`, `WEAPON_SLOT` or
   * `TORCH_SLOT`. That of a skill changes with the weapon in his hand.
   */
  skill: string;
  /** What it is called now, for a slot whose name changes; else `null`. */
  name: string | null;
  /** The colour of its window, by what it asks for. */
  glass: Glass;
  /** The picture on it (`pictures.ts`). */
  picture: string;
  /** The energy it takes, where the row shows it now; `null` elsewhere. */
  cost: number | null;
  /** Why it would be refused if asked for now, or `null`. */
  refusal: Refusal | null;
  /** Ticks of cooldown left. */
  cooldown: number;
  /** How much of its cooldown is left, from 0 to 1, while that is what refuses it. */
  left: number;
  /** What a shot spends, or `null`. */
  ammunition: string | null;
  /** How many are left of what it spends, or `null` for a slot that spends nothing. */
  stock: number | null;
  /** Whether it is the skill of the running attack. */
  inUse: boolean;
  /** Whether it has just been asked for and refused. */
  refused: boolean;
  /** Whether asking now would get nothing: it would be refused, or the player is dead. */
  unusable: boolean;
  /** Of the slot of the torch, where that is; `null` for every other, and once he is done. */
  torch: TorchShows | null;
}

export interface FoeView {
  readonly id: number;
  /** Once it is hurt, while it lives and any of it is drawn. */
  shown: boolean;
  /** Its health as a share of its most, when it was last seen. */
  share: number;
  /** How much of it is drawn, from 0 to 1: its bar comes and goes with it. */
  strength: number;
  /** What its bar is coloured by, as it was when it was last seen; or `null`. */
  harm: Harm | null;
}

/** A channel that the player runs, the striking of his flint, his way out, or what he drinks or changes. */
export interface ChannelView {
  /** The name of its skill, or of what he does; `null` when none of these runs. */
  name: string | null;
  /** How much of its time has run, from 0 to 1. */
  share: number;
}

/** The line about the free hand and the torch. */
export interface HandLineView {
  /** Whether it names what a press of the key would do, and so shows the key. */
  ask: boolean;
  /** What is written, or `null` for nothing. */
  text: string | null;
}

export interface HudView {
  health: number;
  healthShare: number;
  energy: number;
  energyShare: number;
  readonly slots: readonly SlotView[];
  readonly foes: readonly FoeView[];
  /** Whether he sneaks, standing still too. */
  sneaking: boolean;
  /** Whether, as he sneaks, a lit torch in his hand gives him away. */
  torchShows: boolean;
  /** What lies on the player. */
  effects: readonly ChipView[];
  readonly channel: ChannelView;
  readonly hand: HandLineView;
  outcome: 'victory' | 'defeat' | 'escape' | null;
  /**
   * What the end screen says of the treasure: `null` while he plays, for no number of it shows then,
   * and in a place without any.
   */
  treasure: string | null;
  seed: number;
  readonly tally: Tally;
}

/**
 * What is written for a refusal. A rule may refuse for a reason that is not here: then nothing is
 * written.
 */
const WORDS: ReadonlyMap<string, string> = new Map([
  ['energy', 'no energy'],
  ['held', 'held'],
  ['supplies', 'none left'],
  ['unhurt', 'no wound'],
  ['target', 'no target'],
  ['hands', 'no hand free'],
  ['nothing', 'nothing here'],
]);

/** What a press says when it gets nothing, by what it asked for. */
const NOTICES: ReadonlyMap<string, string> = new Map([
  ['interact', 'Nothing here'],
  ['drop', 'No torch in hand'],
  ['throw', 'No torch in hand'],
  ['swap', 'No torch with you'],
  [OIL, 'No flask of oil'],
]);

/** What a press says when a door does not shut for what stands or lies in it. */
const BLOCKED = 'Something is in the way';
/** What a press says at a find that he has no room for. */
const FULL = 'You have no room for it';

/** What a press says when it gets nothing, by the reason where that says more than what he asked. */
const REASONS: ReadonlyMap<string, string> = new Map([
  ['blocked', BLOCKED],
  ['full', FULL],
]);

/** Why his leaving or the striking of his flint was broken off: a blow, or what he did himself. */
const STRUCK = 'A blow stopped you';
const STAYED = 'You broke off';
/**
 * What the bar says while he strikes his flint, leaves, drinks, changes his weapon, or takes his torch
 * or puts it away.
 */
const STRIKING = 'Striking a light';
const TAKING = 'Taking the torch';
const PUTTING_AWAY = 'Putting the torch away';
const LEAVING = 'Leaving';
const DRINKING = 'Drinking';
const CHANGING = 'Changing weapon';

/** What is written under the potion of one in full health: "no wound" is the bandage's word. */
const NOT_HURT = 'not hurt';

/** What is written of a light that a hand can put out or light, by the kind of its source. */
const wordsOf = (name: string): Readonly<Record<'quench' | 'kindle' | 'flint', string>> => ({
  quench: `Put out the ${name}`,
  kindle: `Light the ${name}`,
  flint: `Light the ${name} with your flint`,
});
const LIGHTS: ReadonlyMap<string, ReturnType<typeof wordsOf>> = new Map(
  ['torch', 'brazier'].map((name) => [name, wordsOf(name)]),
);
const A_FIRE = wordsOf('fire');

/** What is written to pick up each ammunition and each item, by its name. */
const PICK_UP = new Map<string, string>();

function pickUpWords(name: string): string {
  let words = PICK_UP.get(name);
  if (words === undefined) PICK_UP.set(name, (words = `Pick up the ${name.toLowerCase()}`));
  return words;
}

/** What is written to take a treasure, by its worth. */
const TAKE = new Map<number, string>();

function takeWords(worth: number): string {
  let words = TAKE.get(worth);
  if (words === undefined) {
    const named = worth > 0 ? `, worth ${String(worth)}` : '';
    TAKE.set(worth, (words = `Take the treasure${named}`));
  }
  return words;
}

/** What is written to set a thing that burns alight, by its name. */
const IGNITE = new Map<string, string>();

function igniteWords(name: string): string {
  let words = IGNITE.get(name);
  if (words === undefined) IGNITE.set(name, (words = `Set the ${name} alight`));
  return words;
}

const CUT_WEB = 'Cut through the web';

/**
 * What the key of the free hand would do, in words; `null` for nothing. `of` is the source of the
 * light that it would work at, the ammunition of the arrow, the item of the find, the worth of the
 * treasure, the kind of a thing that burns or `web` for a web. The words are made once, for this runs on every frame.
 */
export function promptFor(work: Work, of: string | number | undefined): string | null {
  const id = typeof of === 'string' ? of : undefined;
  switch (work) {
    case 'none':
    case 'drink':
    case 'wield':
    case 'swap':
      return null;
    case 'arrow':
      return id === undefined ? null : pickUpWords(entry(AMMUNITION, id).name);
    case 'torch':
      return 'Pick up the torch';
    case 'treasure':
      return takeWords(typeof of === 'number' ? of : 0);
    case 'find':
      return id === undefined ? null : pickUpWords(entry(ITEMS, id).name);
    case 'relight':
    case 'relightAt':
      return 'Light your torch';
    case 'lightArrow':
    case 'lightArrowAt':
      return 'Light an arrow';
    case 'flintTorch':
      return 'Light your dark torch with your flint';
    case 'open':
      return of === 'web' ? CUT_WEB : 'Open the door';
    case 'strip':
      return CUT_WEB;
    case 'burn':
    case 'burnOff':
      return 'Burn the web';
    case 'ignite':
      return id === undefined ? null : igniteWords(entry(BURNABLES, id).name);
    case 'shut':
      return 'Shut the door';
    case 'leave':
      return 'Leave the dungeon';
    case 'quench':
    case 'kindle':
    case 'flint':
      return ((id !== undefined && LIGHTS.get(id)) || A_FIRE)[work];
  }
}

/**
 * The slot that shows what was asked for: an elixir and a weapon have the one of their kind, and the
 * swap that of the torch.
 */
function slotFor(asked: string): string {
  if (asked === 'swap') return TORCH_SLOT;
  if (!Object.hasOwn(ITEMS, asked)) return asked;
  const { slot } = entry(ITEMS, asked);
  if (slot === 'elixir') return ELIXIR_SLOT;
  return slot === 'weapon' ? WEAPON_SLOT : asked;
}

/** The short reason under a slot that cannot be used. */
export function stateText(refusal: string | null, cooldown: number, skill?: string): string {
  if (refusal === 'unhurt' && skill === POTION) return NOT_HURT;
  if (refusal === 'cooldown') {
    // Up, so that it never says 0.0 while it is still refused.
    return `${(Math.ceil((cooldown * 10) / TICKS_PER_SECOND) / 10).toFixed(1)} s`;
  }
  return (refusal !== null && WORDS.get(refusal)) || '';
}

/**
 * What is printed on the key of a skill, by its place among the character's, or of an act such as a
 * defence, by its name (`actOf`); empty when no key asks for it.
 */
export function keyOf(bindings: Bindings, wanted: number | string): string {
  const name = typeof wanted === 'number' ? actOf({ act: 'use', place: wanted }) : wanted;
  const found = Object.entries(bindings).find(([, action]) => actOf(action) === name);
  if (!found) return '';
  return labelOf(found[0]);
}

/** The pictures of the slots by what they hold (`pictures.ts`). */
const skillPicture = (id: string): string => `icon/skill/${id}`;
const itemPicture = (id: string): string => `icon/item/${id}`;

function slotsOf(sim: Sim, player: number): SlotView[] {
  const who = sim.characters[player];
  const slot = (skill: string, glass: Glass, picture: string): SlotView => ({
    skill,
    name: null,
    glass,
    picture,
    cost: null,
    refusal: null,
    cooldown: 0,
    left: 0,
    ammunition: null,
    stock: null,
    inUse: false,
    refused: false,
    unusable: false,
    torch: null,
  });
  if (!who) return [];
  // Only for one who begins with a torch, in his hand or since let fall: elsewhere it is never his.
  const bears = sim.lights.some(
    ({ carriedBy, lastCarrier }) => carriedBy === player || lastCarrier === player,
  );
  // No slot for one whom no weapon fits: it would say 0 for ever.
  const armed = weaponsFor(who.skills.map(({ id }) => id)).length > 0;
  return [
    ...who.skills.map((skill) => slot(skill.id, glassOf(skill), skillPicture(skill.id))),
    ...DEFENCES.map((defence) => slot(defence, 'green', skillPicture(defence))),
    slot(POTION, 'violet', itemPicture(POTION)),
    slot(ELIXIR_SLOT, 'violet', itemPicture('elixir-none')),
    // Only where there is a flask to be found: elsewhere it would say 0 for ever.
    ...(poolsOf(sim).length > 0 ? [slot(OIL, 'violet', itemPicture(OIL))] : []),
    ...(armed ? [slot(WEAPON_SLOT, 'blue', itemPicture('weapon-none'))] : []),
    ...(bears ? [slot(TORCH_SLOT, 'blue', itemPicture('torch'))] : []),
  ];
}

/**
 * Returns a function that reads the fight for the player, `part` of the way through its last tick.
 * It gives the same object, filled again, on every call. It listens to the duel, so make it before
 * the first tick. `limited` says what of each character shows. While the game is paused it is not
 * `running`, and the line of the free hand stays empty.
 */
export function createHudReader(
  duel: Duel,
  player: number,
  limited: PlayerView,
  running = true,
): (part?: number) => HudView {
  const { characters } = duel.sim;
  const view: HudView = {
    health: 0,
    healthShare: 0,
    energy: 0,
    energyShare: 0,
    slots: slotsOf(duel.sim, player),
    foes: characters
      .filter(({ stats }) => stats.side !== characters[player]?.stats.side)
      .map(({ id }) => ({ id, shown: false, share: 1, strength: 0, harm: null })),
    sneaking: false,
    torchShows: false,
    effects: [],
    channel: { name: null, share: 0 },
    hand: { ask: false, text: null },
    outcome: null,
    treasure: null,
    seed: duel.seed,
    tally: createTally(duel, player),
  };
  const chips = createChips(player);
  const treasureLine = createTreasureLine();
  /** Gives the slots of the skills those that are now at their places. */
  const readSkills = (sim: Sim): void => {
    const skills = sim.characters[player]?.skills ?? [];
    for (let i = 0; i < skills.length; i++) {
      const slot = view.slots[i];
      const skill = skills[i];
      if (!slot || !skill || slot.skill === skill.id) continue;
      slot.skill = skill.id;
      slot.name = entry(SKILLS, skill.id).name;
      slot.glass = glassOf(skill);
      slot.picture = skillPicture(skill.id);
    }
  };
  /**
   * The simulation gives the count of the bandages only as a copy, so what he has left is read when
   * it can have changed: at a start, when an effect leaves him, as one does with each bandage, when
   * an arrow leaves his quiver or comes into it, when he takes, drinks or throws an item, and when he
   * changes his weapon, for the skills at the places may then spend another thing.
   */
  const countSupplies = (sim: Sim): void => {
    const who = sim.characters[player];
    if (!who) return;
    const { bandages } = describeCombat(sim, player).supplies;
    for (let i = 0; i < who.skills.length; i++) {
      const skill = who.skills[i];
      const slot = view.slots[i];
      if (!skill || !slot) continue;
      slot.ammunition = skill.ammunition;
      if (skill.treats) slot.stock = bandages;
      else if (skill.ammunition !== null) slot.stock = arrowsOf(sim, player, skill.ammunition);
      else slot.stock = null;
    }
    for (const slot of view.slots) {
      if (slot.skill === POTION || slot.skill === OIL) {
        slot.stock = carriedOf(sim, player, slot.skill);
      }
      if (slot.skill === ELIXIR_SLOT) {
        const elixir = carriedIn(sim, player, 'elixir');
        slot.stock = elixir === null ? 0 : 1;
        slot.name = elixir === null ? NO_ELIXIR : entry(ITEMS, elixir).name;
        slot.picture = itemPicture(elixir ?? 'elixir-none');
      }
      if (slot.skill === WEAPON_SLOT) {
        const weapon = carriedIn(sim, player, 'weapon');
        slot.stock = weapon === null ? 0 : 1;
        slot.name = weapon === null ? NO_WEAPON : entry(ITEMS, weapon).name;
        slot.picture = itemPicture(weapon ?? 'weapon-none');
      }
    }
  };
  countSupplies(duel.sim);
  /** All that hangs on the skills that he holds and on what he carries. */
  const readHeld = (sim: Sim): void => {
    readSkills(sim);
    countSupplies(sim);
  };

  const refusedAt = new Map<string, number>();
  /** Why the last press of a key of the hand or the torch got nothing, and since which tick. */
  let notice: { readonly text: string; readonly at: number } | null = null;
  /** What he was at after the last tick, of the works that say why they were broken off. */
  let breakable: 'leave' | 'strike' | null = null;
  /** Whether that work ended on this tick by doing what it was for, or by another's having done it. */
  const cameOff = (sim: Sim, work: 'leave' | 'strike'): boolean =>
    sim.events.some((event) =>
      work === 'leave'
        ? event.kind === 'left'
        : event.kind === 'kindled' && event.character === player,
    );
  /** Says why, when he is leaving or striking no more and it has come to nothing. */
  const readBrokenOff = (sim: Sim): void => {
    const work = workOf(sim, player);
    const strikes = work === 'flint' || work === 'flintTorch';
    const still = work === 'leave' ? 'leave' : strikes ? 'strike' : null;
    if (breakable !== null && still !== breakable && !cameOff(sim, breakable)) {
      // A blow need not stagger to break it off, and what does stagger need not be a blow.
      const struck = sim.events.some(
        (event) =>
          (event.kind === 'hit' || event.kind === 'staggered') && event.character === player,
      );
      // A strike also ends, with nothing to tell, when another has lit the light meanwhile.
      const outdone = breakable === 'strike' && sim.events.some(({ kind }) => kind === 'kindled');
      if (struck || !outdone) notice = { text: struck ? STRUCK : STAYED, at: sim.tick };
    }
    breakable = still;
  };
  /** A flash and a notice are of the moment. */
  const forget = (): void => {
    refusedAt.clear();
    notice = null;
  };
  duel.listen({
    takenUp: (sim) => {
      forget();
      readHeld(sim);
    },
    ticked: (sim) => {
      for (let i = 0; i < sim.events.length; i++) {
        const event = sim.events[i];
        // Nothing is told of the key that he holds to a door to set it alight.
        const told = event?.kind === 'refused' && !isKeyToADoor(sim, event);
        if (told && event.character === player) {
          // Only a dodge is refused without the name of a skill.
          refusedAt.set(slotFor(event.skill ?? 'dodge'), sim.tick);
          const text = REASONS.get(event.reason) ?? NOTICES.get(event.skill ?? '');
          if (text !== undefined) notice = { text, at: sim.tick };
        }
        const spent =
          event?.kind === 'relieved' ||
          event?.kind === 'loosed' ||
          event?.kind === 'took' ||
          event?.kind === 'drank' ||
          event?.kind === 'threw';
        if (spent && event.character === player) countSupplies(sim);
        if (event?.kind === 'wielded' && event.character === player) readHeld(sim);
      }
      for (const foe of view.foes) if (limited.live(foe.id)) readFoe(sim, foe);
      readBrokenOff(sim);
    },
    restarted: (sim) => {
      forget();
      breakable = null;
      for (const foe of view.foes) readFoe(sim, foe);
      readHeld(sim);
    },
  });

  const vitals: Vitals = { health: 0, energy: 0, elapsed: 0, left: 0 };
  /** By id: what lies on each foe, so that reading it makes nothing anew. */
  const lying = new Map(view.foes.map(({ id }) => [id, [] as ActiveEffect[]]));
  const readFoe = (sim: Sim, foe: FoeView): void => {
    const most = sim.characters[foe.id]?.stats.health;
    if (most) foe.share = vitalsOf(sim, foe.id, vitals).health / most;
    foe.harm = harmOf(effectsOf(sim, foe.id, lying.get(foe.id)));
  };
  const action: Action = { kind: 'free', phase: null, skill: null };

  /** Whether his hand is at this work. */
  const busyWith = (sim: Sim, work: Work): boolean =>
    action.kind === 'interact' && workOf(sim, player) === work;

  /** Why the slot would get nothing if asked now. */
  const refusalFor = (sim: Sim, id: string): Refusal | null => {
    let asked = id;
    if (id === ELIXIR_SLOT) asked = carriedIn(sim, player, 'elixir') ?? ELIXIR;
    else if (id === WEAPON_SLOT) asked = carriedIn(sim, player, 'weapon') ?? WEAPON;
    const refusal = refusalOf(sim, player, id === 'dodge' ? null : asked);
    // A run in which nobody carries an item has no rules of one, and so does not know its name.
    const item = id === POTION || id === OIL || id === ELIXIR_SLOT || id === WEAPON_SLOT;
    return refusal === 'unknown' && item ? 'supplies' : refusal;
  };

  const inUse = (sim: Sim, id: string): boolean => {
    if (id === POTION) return drinkOf(sim, player) === POTION;
    if (id === ELIXIR_SLOT) {
      const drunk = drinkOf(sim, player);
      return drunk !== null && slotFor(drunk) === ELIXIR_SLOT;
    }
    // Lit for as long as it is in his hand, not only while he changes to it.
    if (id === WEAPON_SLOT) return wieldedOf(sim, player) !== null;
    if (id === 'guard' || id === 'dodge') return action.kind === id;
    return (action.kind === 'attack' || action.kind === 'channel') && action.skill === id;
  };

  /** How much of the cooldown of the skill at this place is left. */
  const coolingShare = (sim: Sim, place: number, ticks: number): number => {
    const seconds = sim.characters[player]?.skills[place]?.cooldown;
    return seconds ? Math.min(1, ticks / (seconds * TICKS_PER_SECOND)) : 0;
  };

  /** Where his torch is, in a run in which he has one. */
  const torchShows = (sim: Sim): TorchShows => {
    // A loop, for this runs on every frame.
    for (let i = 0; i < sim.lights.length; i++) {
      const light = sim.lights[i];
      if (light?.carriedBy !== player) continue;
      if (light.stowed) return 'away';
      return light.lit ? 'lit' : 'dark';
    }
    return 'gone';
  };

  /** The slot of the torch: in use while it is in his hand, and dark once it lies elsewhere. */
  const readTorch = (sim: Sim, slot: SlotView, done: boolean): void => {
    const shows = done ? null : torchShows(sim);
    slot.torch = shows;
    slot.inUse = shows === 'lit' || shows === 'dark';
    slot.unusable = done || shows === 'gone';
  };

  const readSlots = (sim: Sim): void => {
    for (let i = 0; i < view.slots.length; i++) {
      const slot = view.slots[i];
      if (!slot) continue;
      // The dead and one who is out are refused nothing and do nothing: there is no reason to give.
      const done = sim.characters[player]?.dead === true || duel.ending?.escaped === true;
      const at = refusedAt.get(slot.skill);
      slot.refused = at !== undefined && sim.tick - at < FLASH_TICKS;
      if (slot.skill === TORCH_SLOT) {
        readTorch(sim, slot, done);
        continue;
      }
      slot.refusal = done ? null : refusalFor(sim, slot.skill);
      slot.unusable = done || slot.refusal !== null;
      slot.cooldown = cooldownOf(sim, player, slot.skill);
      slot.left = slot.refusal === 'cooldown' ? coolingShare(sim, i, slot.cooldown) : 0;
      // The dodge alone says what it takes, while nothing is against it.
      const costs = slot.skill === 'dodge' && !done && slot.refusal === null;
      slot.cost = costs ? (sim.characters[player]?.stats.dodge.energy ?? null) : null;
      slot.inUse = !done && inUse(sim, slot.skill);
    }
  };

  /** Room for the simulation to write into. */
  let attack: Attack | undefined;
  /** What the bar says of the work that his hand is at, where it takes a while. */
  const barOf = (sim: Sim): string | null => {
    if (busyWith(sim, 'swap')) return torchShows(sim) === 'away' ? TAKING : PUTTING_AWAY;
    if (busyWith(sim, 'flint') || busyWith(sim, 'flintTorch')) return STRIKING;
    if (busyWith(sim, 'leave')) return LEAVING;
    if (busyWith(sim, 'drink')) return DRINKING;
    return busyWith(sim, 'wield') ? CHANGING : null;
  };

  /** The bar of what takes a while: a channelled skill, or such a work of his hand. */
  const readChannel = (sim: Sim): void => {
    const { channel } = view;
    channel.name = null;
    channel.share = 0;
    const work = barOf(sim);
    if (work !== null) {
      channel.name = work;
      channel.share = vitals.elapsed / (vitals.elapsed + vitals.left);
      return;
    }
    if (action.kind !== 'channel') return;
    const running = attackOf(sim, player, attack);
    if (!running) return;
    attack = running;
    const { elapsed, ticks } = running;
    channel.name = entry(SKILLS, running.skill).name;
    channel.share = Math.min(1, Math.max(0, (elapsed - ticks.windup) / ticks.active));
  };

  /** Room for the simulation to write into. */
  const doorway: DoorState = { shut: false, since: 0, web: false, burned: false, thing: -1 };
  const burnable: BurnableState = {
    kind: '',
    flame: { x: 0, y: 0, z: 0 },
    stage: 'whole',
    since: 0,
    fuel: 0,
    burned: 0,
    light: -1,
    scattered: false,
    warmth: 0,
    from: null,
  };
  /**
   * What the words for a work of the hand are told of its thing. For an arrow, `thing` is its place
   * among the arrows, for a find among the finds and for a door among the doorways, of which the
   * words ask only whether it is a web.
   */
  const subjectOf = (sim: Sim, work: Work, thing: number): string | number | undefined => {
    if (work === 'arrow') return arrowsIn(sim)[thing]?.ammunition;
    if (work === 'treasure') return worthOf(sim, thing) ?? undefined;
    if (work === 'find') return itemOfFind(sim, thing) ?? undefined;
    if (work === 'open') return doorOf(sim, thing, doorway)?.web === true ? 'web' : undefined;
    if (work === 'ignite') return burnableOf(sim, thing, burnable)?.kind;
    return sim.lights[thing]?.source.id;
  };

  /** What the free hand would do, while he could ask it to: free, or with his guard up. */
  const readHand = (sim: Sim): void => {
    const { hand } = view;
    hand.ask = false;
    hand.text = null;
    if (!running || duel.ending || sim.characters[player]?.dead !== false) return;
    if (notice && sim.tick - notice.at < NOTICE_TICKS) {
      hand.text = notice.text;
      return;
    }
    if (action.kind !== 'free' && action.kind !== 'guard') return;
    const { work, thing } = handOf(sim, player);
    hand.text = promptFor(work, subjectOf(sim, work, thing));
    hand.ask = hand.text !== null;
  };

  const readFoes = (sim: Sim, part: number): void => {
    for (let i = 0; i < view.foes.length; i++) {
      const foe = view.foes[i];
      if (!foe) continue;
      foe.strength = limited.share(foe.id, part);
      foe.shown = sim.characters[foe.id]?.dead === false && foe.share < 1 && foe.strength > 0;
    }
  };

  return (part = 1) => {
    const { sim, ending } = duel;
    const who = sim.characters[player];
    if (!who) return view;
    vitalsOf(sim, player, vitals);
    view.health = vitals.health;
    view.healthShare = vitals.health / who.stats.health;
    view.energy = vitals.energy;
    view.energyShare = vitals.energy / who.stats.energy;
    actionOf(sim, player, action);
    readSlots(sim);
    readChannel(sim);
    readHand(sim);
    view.sneaking = who.intent.pace === 'sneak' && !who.dead && !duel.ending;
    view.torchShows = view.sneaking && holdsFlame(sim, player);
    view.effects = chips(sim);
    readFoes(sim, part);
    view.outcome = null;
    if (ending && endShows(duel)) {
      const won = ending.escaped ? 'escape' : 'victory';
      view.outcome = ending.winner === who.stats.side ? won : 'defeat';
    }
    view.treasure = view.outcome === null ? null : treasureLine(sim);
    view.seed = duel.seed;
    return view;
  };
}
