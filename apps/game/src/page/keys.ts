// What the panel of the keys says (keys-panel.ts shows it): a row for each act that a key can be
// chosen for, and why a key is refused. No DOM, so that tests run it in Node.
import { CLASSES } from '../classes';
import { CHARACTERS, entry, SKILLS } from '../content';
import { actOf, bindingsOf, CHANGEABLE, type KeyChoices, type Refused } from '../input/bindings';
import { byKey, labelOf } from '../input/keys';

const NAMES: Readonly<Record<string, string>> = {
  up: 'Walk up',
  left: 'Walk left',
  down: 'Walk down',
  right: 'Walk right',
  run: 'Run',
  sneak: 'Sneak',
  guard: 'Guard',
  dodge: 'Dodge',
  potion: 'Healing potion',
  elixir: 'Elixir',
  oil: 'Flask of oil',
  weapon: 'Change weapon',
  interact: 'Free hand',
  swap: 'Torch in hand, or away',
  drop: 'Drop the torch',
  throw: 'Throw the torch',
  'restart-same': 'Begin again',
  'restart-new': 'New dungeon or fight',
  pause: 'Pause, beside Esc',
  mute: 'Sound off and on',
  interface: 'Hide the interface',
};

/** A place among the skills, with what each class has there, for it serves them all. */
function skillName(id: string): string | undefined {
  const found = /^skill-(\d+)$/.exec(id);
  if (!found) return undefined;
  const place = Number(found[1]) - 1;
  const skills = Object.values(CLASSES).flatMap(({ character }) => {
    const skill = byKey(entry(CHARACTERS, character).skills)[place];
    return skill === undefined ? [] : [entry(SKILLS, skill).name];
  });
  return `Skill ${String(place + 1)} (${[...new Set(skills)].join(', ')})`;
}

const nameOf = (id: string): string => skillName(id) ?? NAMES[id] ?? id;

export interface ActRow {
  /** The name of the act, as `actOf` gives it. */
  readonly id: string;
  readonly name: string;
  /** What is printed on its key. */
  readonly keys: string;
}

/** The acts in the order of the table, but with the skills together where the first one is. */
function inOrder(): readonly string[] {
  const ids = CHANGEABLE.map(({ id }) => id);
  const first = ids.indexOf('skill-1');
  const skills = ids.filter((id) => id.startsWith('skill-'));
  const rest = ids.filter((id) => !id.startsWith('skill-'));
  return [...rest.slice(0, first), ...skills, ...rest.slice(first)];
}

export function keyRowsOf(choices: KeyChoices): readonly ActRow[] {
  const bindings = Object.entries(bindingsOf(choices));
  return inOrder().map((id) => {
    // Escape is no key of the player's to change, so it shows on no row.
    const codes = bindings.flatMap(([code, action]) =>
      actOf(action) === id && code !== 'Escape' ? [code] : [],
    );
    return { id, name: nameOf(id), keys: [...new Set(codes.map(labelOf))].join(' ') };
  });
}

const WHY: Readonly<Record<Exclude<Refused['refused'], 'taken'>, string>> = {
  modifier: 'Ctrl, Alt and Cmd belong to the browser.',
  function: 'The function keys belong to the browser.',
  panel: 'That key opens the panel for tuning.',
  halt: 'Esc always pauses the game.',
  side: 'Of a mouse, only the left, middle and right buttons can be given.',
  button: 'Pause, sound and hiding the interface take a key, not a mouse button.',
  kept: 'The browser keeps that key for itself.',
};

/** Why the key or button `code` was not taken. */
export function refusalLine(refused: Refused, code: string): string {
  if (refused.refused !== 'taken') return WHY[refused.refused];
  return `${labelOf(code)} is taken by ${nameOf(refused.by)}.`;
}
