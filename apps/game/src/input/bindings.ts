// The keys of a page: the table of keys.ts, with the keys that the player has chosen in the place of
// its defaults. Only what is chosen is stored, by the name of its act (`actOf`), so that new acts and
// other defaults of a later version reach whoever has chosen nothing for them. No DOM, so that tests
// run it in Node.
import type { Settings } from '@mastema/contracts';

import type { Action, Bindings } from './input';
import { KEYS } from './keys';

/** What the player has chosen: one code for an act. */
export type KeyChoices = NonNullable<Settings['keys']>;

/** The keys that no choice touches: Escape always halts, and these two open the debug panel. */
const FIXED: ReadonlySet<string> = new Set(['Escape', 'Backquote', 'IntlBackslash']);

/** The keys that may be chosen. The two Shifts are one key, which goes by the left one. */
const KEYBOARD = [
  'Key[A-Z]',
  'Digit[0-9]',
  'Numpad(?:[0-9]|Add|Subtract|Multiply|Divide|Decimal|Enter|Comma|Equal)',
  'Arrow(?:Up|Down|Left|Right)',
  'Space|Enter|Backspace|ShiftLeft',
  'Minus|Equal|BracketLeft|BracketRight|Backslash|Semicolon|Quote|Comma|Period|Slash',
  'IntlRo|IntlYen|Insert|Delete|Home|End|PageUp|PageDown',
].join('|');

/** The codes of the keys that may be chosen, and of those and the three mouse buttons. */
export const KEY_PATTERN = new RegExp(`^(?:${KEYBOARD})$`);
export const ANY_PATTERN = new RegExp(`^(?:Mouse[0-2]|${KEYBOARD})$`);

/**
 * What an act that came after keys could be chosen falls back on where an older choice has its key:
 * the player's choice is kept, and the act takes the first of these that nothing has.
 */
const SPARE: Readonly<Record<string, readonly string[]>> = {
  weapon: ['KeyZ', 'KeyV', 'KeyY'],
  interface: ['KeyI', 'KeyO', 'KeyJ', 'KeyK'],
  oil: ['Digit6', 'Digit7', 'Digit8', 'Digit9'],
  swap: ['KeyL', 'Period', 'Digit0', 'Minus'],
  // It moved from G to H as the swap took G.
  drop: ['Comma', 'Semicolon', 'Slash', 'Equal'],
};

const spareOf = (id: string, claimed: ReadonlySet<string>): string | undefined =>
  SPARE[id]?.find((code) => !claimed.has(code));

/** The one code that a key goes by. */
const sameKey = (code: string): string => (code === 'ShiftRight' ? 'ShiftLeft' : code);

/** The codes that a chosen key answers to. */
const codesOf = (code: string): readonly string[] =>
  code === 'ShiftLeft' ? ['ShiftLeft', 'ShiftRight'] : [code];

/** The name of what a binding asks for, which a choice is stored by. */
export function actOf(action: Action): string {
  switch (action.act) {
    case 'move':
      if (action.up !== 0) return action.up > 0 ? 'up' : 'down';
      return action.right > 0 ? 'right' : 'left';
    case 'use':
      return `skill-${String(action.place + 1)}`;
    case 'restart':
      return `restart-${action.seed}`;
    case 'halt':
      return 'pause';
    default:
      return action.act;
  }
}

/** An act that a key can be chosen for. */
export interface ChangeableAct {
  readonly id: string;
  /** Its codes in the table, but for the fixed ones. */
  readonly defaults: readonly string[];
  /** Whether a mouse button may take it: what is no act of the run hears the keyboard alone. */
  readonly buttons: boolean;
}

const KEYS_ONLY: ReadonlySet<Action['act']> = new Set(['halt', 'mute', 'interface']);

function changeable(): readonly ChangeableAct[] {
  const acts = new Map<string, ChangeableAct & { readonly defaults: string[] }>();
  for (const [code, action] of Object.entries(KEYS)) {
    if (FIXED.has(code)) continue;
    const id = actOf(action);
    const buttons = !KEYS_ONLY.has(action.act);
    const act = acts.get(id) ?? { id, defaults: [], buttons };
    act.defaults.push(code);
    acts.set(id, act);
  }
  return [...acts.values()];
}

/** In the order of the table. */
export const CHANGEABLE: readonly ChangeableAct[] = changeable();

const takes = (act: ChangeableAct, code: string): boolean =>
  (act.buttons ? ANY_PATTERN : KEY_PATTERN).test(code);

/**
 * What of `stored` can be a player's choice. What names no act or no key that the act takes is
 * dropped, and so is a key that an act before it has. Then whatever takes the last key of an act that
 * has no choice of its own gives way, until every act has a key.
 */
export function keyChoicesOf(stored: Readonly<Partial<Record<string, unknown>>>): KeyChoices {
  const chosen = new Map<string, string>();
  const claimed = new Set<string>();
  for (const act of CHANGEABLE) {
    const code = stored[act.id];
    if (typeof code !== 'string' || !takes(act, code) || claimed.has(code)) continue;
    chosen.set(act.id, code);
    claimed.add(code);
  }
  for (;;) {
    const bare = CHANGEABLE.find(
      ({ id, defaults }) =>
        !chosen.has(id) &&
        defaults.every((one) => claimed.has(sameKey(one))) &&
        spareOf(id, claimed) === undefined,
    );
    if (!bare) return Object.fromEntries(chosen);
    for (const [id, code] of chosen) {
      if (!bare.defaults.some((one) => sameKey(one) === code)) continue;
      chosen.delete(id);
      claimed.delete(code);
    }
  }
}

/** The bindings of the table with these choices, in its order. */
export function bindingsOf(choices: KeyChoices = {}): Bindings {
  const claimed = new Set(Object.values(choices));
  const bindings: Record<string, Action> = {};
  const given = new Set<string>();
  for (const [code, action] of Object.entries(KEYS)) {
    const id = actOf(action);
    const chosen = choices[id];
    if (FIXED.has(code)) bindings[code] = action;
    else if (chosen === undefined) {
      const free = claimed.has(sameKey(code)) ? spareOf(id, claimed) : code;
      if (free !== undefined) bindings[free] = action;
    } else if (!given.has(id)) {
      given.add(id);
      for (const one of codesOf(chosen)) bindings[one] = action;
    }
  }
  return bindings;
}

/** Why a key is not given to an act. */
export type Refused =
  | { readonly refused: 'taken'; /** The act that has it. */ readonly by: string }
  | {
      readonly refused: 'modifier' | 'function' | 'panel' | 'halt' | 'side' | 'button' | 'kept';
    };

function whyNot(code: string): Refused {
  if (/^(Control|Alt|Meta|OS)/.test(code)) return { refused: 'modifier' };
  if (/^F\d+$/.test(code)) return { refused: 'function' };
  if (code === 'Escape') return { refused: 'halt' };
  if (FIXED.has(code)) return { refused: 'panel' };
  if (ANY_PATTERN.test(code)) return { refused: 'button' };
  if (code.startsWith('Mouse')) return { refused: 'side' };
  return { refused: 'kept' };
}

/**
 * The choices with the key or button `pressed` for the act `id`, or why not. The key of another act
 * is refused, so that no choice can leave an act without one.
 */
export function withKey(
  choices: KeyChoices,
  id: string,
  pressed: string,
): { readonly keys: KeyChoices } | Refused {
  const act = CHANGEABLE.find((one) => one.id === id);
  if (!act) throw new Error(`No key can be chosen for '${id}'`);
  const code = sameKey(pressed);
  if (!takes(act, code)) return whyNot(code);
  const owner = bindingsOf(choices)[code];
  if (owner && actOf(owner) !== id) return { refused: 'taken', by: actOf(owner) };
  const isDefault = act.defaults.every((one) => sameKey(one) === code);
  const others = Object.entries(choices).filter(([other]) => other !== id);
  return { keys: Object.fromEntries(isDefault ? others : [...others, [id, code]]) };
}
