// What each key and mouse button does, where the player has chosen nothing else (bindings.ts). A key
// goes by its `event.code`, which is its place on the keyboard, whatever the layout prints on it. A
// mouse button is `Mouse0`, `Mouse1` or `Mouse2`.
import type { Bindings } from './input';

/** How many places the keys of the skills ask for. */
const PLACES = 6;

/**
 * The place that the keys ask for, of the skill at `place` among `count`: the last, which is every
 * class's bandage, is on the last key, `B`, however few a class has.
 */
export const keyPlace = (place: number, count: number): number =>
  place === count - 1 ? PLACES - 1 : place;

/** A player's skills by the places that the keys ask for, with a gap where there is none. */
export function byKey(skills: readonly string[]): readonly (string | undefined)[] {
  const keyed = new Array<string | undefined>(PLACES).fill(undefined);
  for (const [place, skill] of skills.entries()) keyed[keyPlace(place, skills.length)] = skill;
  return keyed;
}

/** What a key shows that its code does not already say. */
const PRINTED: Readonly<Record<string, string>> = {
  Mouse0: 'LMB',
  Mouse1: 'MMB',
  Mouse2: 'RMB',
  ShiftLeft: 'Shift',
  ShiftRight: 'Shift',
  Escape: 'Esc',
  Backquote: '`',
  IntlBackslash: '`',
  ArrowUp: '↑',
  ArrowDown: '↓',
  ArrowLeft: '←',
  ArrowRight: '→',
  NumpadAdd: 'Num +',
  NumpadSubtract: 'Num -',
  NumpadMultiply: 'Num *',
  NumpadDivide: 'Num /',
  NumpadDecimal: 'Num .',
  NumpadComma: 'Num ,',
  NumpadEqual: 'Num =',
  NumpadEnter: 'Num Enter',
  Minus: '-',
  Equal: '=',
  BracketLeft: '[',
  BracketRight: ']',
  Backslash: '\\',
  Semicolon: ';',
  Quote: "'",
  Comma: ',',
  Period: '.',
  Slash: '/',
  IntlRo: 'Ro',
  IntlYen: '¥',
  Insert: 'Ins',
  Delete: 'Del',
  PageUp: 'PgUp',
  PageDown: 'PgDn',
};

/** What the player is told a key or a button is, by its code. */
export const labelOf = (code: string): string =>
  PRINTED[code] ?? code.replace(/^(Key|Digit)/, '').replace(/^Numpad/, 'Num ');

export const KEYS: Bindings = {
  KeyW: { act: 'move', right: 0, up: 1 },
  KeyA: { act: 'move', right: -1, up: 0 },
  KeyS: { act: 'move', right: 0, up: -1 },
  KeyD: { act: 'move', right: 1, up: 0 },
  ShiftLeft: { act: 'run' },
  ShiftRight: { act: 'run' },
  KeyC: { act: 'sneak' },
  // A key asks for a skill by its place (`byKey`), so that the keys serve every class.
  Mouse0: { act: 'use', place: 0 },
  // A tap parries, a hold blocks, and a press during an early windup feints.
  Mouse2: { act: 'guard' },
  Space: { act: 'dodge' },
  KeyQ: { act: 'use', place: 1 },
  KeyE: { act: 'use', place: 2 },
  Digit1: { act: 'use', place: 3 },
  Digit2: { act: 'use', place: 4 },
  KeyB: { act: 'use', place: 5 },
  // What is carried.
  Digit3: { act: 'potion' },
  Digit4: { act: 'elixir' },
  Digit5: { act: 'oil' },
  KeyX: { act: 'weapon' },
  // The free hand and the torch.
  KeyF: { act: 'interact' },
  KeyG: { act: 'swap' },
  KeyH: { act: 'drop' },
  KeyT: { act: 'throw' },
  // Once the fight has ended.
  KeyR: { act: 'restart', seed: 'same' },
  KeyN: { act: 'restart', seed: 'new' },
  // The halt, which the player sees as "Paused": each begins it and ends it.
  Escape: { act: 'halt' },
  KeyP: { act: 'halt' },
  // The sound, off and on. It is not stored.
  KeyM: { act: 'mute' },
  // The interface, off and on, halted too: for a picture. It is not stored either.
  KeyU: { act: 'interface' },
  // The debug panel, for tuning: it opens and closes it, in every room. The second is what a Mac
  // with an ISO keyboard sends for the key left of 1.
  Backquote: { act: 'panel' },
  IntlBackslash: { act: 'panel' },
};
