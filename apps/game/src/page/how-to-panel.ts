// "How to play", the dialog of index.html over the title or over the halt's menu. What it says is in
// how-to.ts.
import type { Bindings } from '../input/input';
import { find } from './find';
import { howToOf, type KeyRow, type SkillRow } from './how-to';

export interface HowToPanel {
  /** Opens it for a class. `opener` has the focus again once it is closed. */
  readonly open: (opener: HTMLElement, playerClass: string) => void;
  readonly close: () => void;
  /** Whether it is open, and so Escape is its own. */
  readonly shown: () => boolean;
}

/** A key beside what it does, a skill's with its name. */
function entriesOf(row: KeyRow | SkillRow): HTMLElement[] {
  const keys = document.createElement('dt');
  const printed = document.createElement('kbd');
  printed.textContent = row.keys;
  keys.append(printed);
  const does = document.createElement('dd');
  if ('name' in row) {
    const name = document.createElement('b');
    name.textContent = `${row.name}:`;
    does.append(name, ' ');
  }
  does.append(row.does);
  return [keys, does];
}

/** `bindings` is asked at each opening, for on the title the keys can have been changed. */
export function attachHowTo(dialog: HTMLDialogElement, bindings: () => Bindings): HowToPanel {
  const scrolls = find(dialog, '[data-scroll]', HTMLElement);
  const heading = find(dialog, '[data-class]', HTMLElement);
  const keys = find(dialog, 'dl[data-keys]', HTMLDListElement);
  const skills = find(dialog, 'dl[data-skills]', HTMLDListElement);
  const rules = find(dialog, 'ul[data-rules]', HTMLUListElement);
  let opener: HTMLElement | undefined;
  find(dialog, 'button[data-close]', HTMLButtonElement).addEventListener('click', () => {
    dialog.close();
  });
  dialog.addEventListener('close', () => {
    opener?.focus();
  });

  return {
    open: (from, playerClass) => {
      const howTo = howToOf(bindings(), playerClass);
      heading.textContent = `The ${howTo.playerClass}’s skills`;
      keys.replaceChildren(...howTo.keys.flatMap(entriesOf));
      skills.replaceChildren(...[...howTo.skills, ...howTo.wielded].flatMap(entriesOf));
      rules.replaceChildren(
        ...howTo.rules.map((rule) => {
          const item = document.createElement('li');
          item.textContent = rule;
          return item;
        }),
      );
      opener = from;
      dialog.showModal();
      // So that the arrows scroll it at once.
      scrolls.focus();
      scrolls.scrollTop = 0;
    },
    close: () => {
      dialog.close();
    },
    shown: () => dialog.open,
  };
}
