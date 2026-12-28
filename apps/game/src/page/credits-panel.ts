// "Credits", the dialog of index.html over the title: who made the assets and which libraries the game
// ships, both read as the game is built. Its links to the licences are in index.html.
import licences from '../../../../assets/LICENSES.md?raw';
import { dependencies } from '../../package.json';
import { authorsOf } from './authors';
import { find } from './find';

export interface CreditsPanel {
  /** Opens it. `opener` has the focus again once it is closed. */
  readonly open: (opener: HTMLElement) => void;
}

/** As the licences of the build name them (tools/release/licences.mjs): all but our own packages. */
const LIBRARIES = Object.keys(dependencies)
  .filter((name) => !name.startsWith('@mastema/'))
  .sort();

export function attachCredits(dialog: HTMLDialogElement): CreditsPanel {
  const scrolls = find(dialog, '[data-scroll]', HTMLElement);
  find(dialog, '[data-libraries]', HTMLElement).textContent = LIBRARIES.join(', ');
  find(dialog, 'ul[data-authors]', HTMLUListElement).replaceChildren(
    ...authorsOf(licences).map(({ name, made, licences: under }) => {
      const item = document.createElement('li');
      const who = document.createElement('b');
      who.textContent = name;
      item.append(who, `: ${made.join(', ')} (${under.join(', ')})`);
      return item;
    }),
  );
  let opener: HTMLElement | undefined;
  find(dialog, 'button[data-close]', HTMLButtonElement).addEventListener('click', () => {
    dialog.close();
  });
  dialog.addEventListener('close', () => {
    opener?.focus();
  });

  return {
    open: (from) => {
      opener = from;
      dialog.showModal();
      scrolls.focus();
      scrolls.scrollTop = 0;
    },
  };
}
