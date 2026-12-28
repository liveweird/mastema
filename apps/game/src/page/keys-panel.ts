// The keys, the dialog of index.html over the settings of the title. A row is pressed, and the next
// key or mouse button is its act's, stored at once. What it says is in keys.ts.
import { withKey } from '../input/bindings';
import type { PageSettings } from '../store/settings';
import { find } from './find';
import { keyRowsOf, refusalLine } from './keys';

export interface KeysPanel {
  /** Opens it over what is there. `opener` has the focus again once it is closed. */
  readonly open: (opener: HTMLElement) => void;
}

const HOW = 'Choose a row, then press the key or the mouse button for it.';
const LEFT = 'For the left button, click the row itself.';
const NOT_KEPT = 'This browser does not store it, so a run will not see it.';

export function attachKeys(dialog: HTMLDialogElement, settings: PageSettings): KeysPanel {
  const list = find(dialog, 'ul', HTMLUListElement);
  const said = find(dialog, '[data-said]', HTMLElement);
  let opener: HTMLElement | undefined;
  /** The act whose row waits for a key. */
  let waiting: string | null = null;
  /** The key that has been taken and is still down: its repeats and its release do nothing. */
  let held: string | null = null;
  /** The click of the button press that has been taken is to reach no button. */
  let swallow = false;

  const choices = (): Readonly<Record<string, string>> => settings.read().keys ?? {};
  const say = (text: string, refused = false): void => {
    said.textContent = text;
    said.toggleAttribute('data-refused', refused);
  };

  const buttons = new Map(
    keyRowsOf({}).map(({ id, name }) => {
      const button = document.createElement('button');
      button.type = 'button';
      const label = document.createElement('span');
      label.textContent = name;
      const key = document.createElement('kbd');
      button.append(label, ' ', key);
      const item = document.createElement('li');
      item.append(button);
      list.append(item);
      return [id, { button, key }];
    }),
  );

  const show = (): void => {
    for (const { id, keys } of keyRowsOf(choices())) {
      const row = buttons.get(id);
      if (!row) continue;
      row.key.textContent = id === waiting ? 'Press a key…' : keys;
      row.button.toggleAttribute('data-waiting', id === waiting);
    }
  };
  const rowOf = (id: string): { name: string; keys: string } =>
    keyRowsOf(choices()).find((row) => row.id === id) ?? { name: id, keys: '' };
  const stopWaiting = (): void => {
    waiting = null;
    show();
  };
  const waitFor = (id: string): void => {
    waiting = id;
    show();
    const { name, keys } = rowOf(id);
    say(`${name}: press a key or a mouse button. Esc keeps ${keys}.`);
  };
  const store = (keys: Readonly<Record<string, string>>, done: () => string): void => {
    const stored = settings.change({ keys });
    stopWaiting();
    say(stored ? done() : NOT_KEPT, !stored);
  };

  /** Gives the waiting act this key or button, or says why not and waits on. */
  const take = (id: string, code: string, modified = false): void => {
    const result = modified ? ({ refused: 'modifier' } as const) : withKey(choices(), id, code);
    if ('refused' in result) {
      const line = `${refusalLine(result, code)} Press another, or Esc to keep ${rowOf(id).keys}.`;
      say(line, true);
      return;
    }
    // A click beside the row has taken the focus from it.
    buttons.get(id)?.button.focus();
    store(result.keys, () => {
      const { name, keys } = rowOf(id);
      return `${name}: ${keys}.`;
    });
  };

  for (const [id, { button }] of buttons) {
    button.addEventListener('click', () => {
      waitFor(id);
    });
  }
  find(dialog, 'button[data-defaults]', HTMLButtonElement).addEventListener('click', () => {
    store({}, () => 'The default keys are back.');
  });
  find(dialog, 'button[data-close]', HTMLButtonElement).addEventListener('click', () => {
    dialog.close();
  });
  // A key that came up elsewhere is told to nobody.
  const letGo = (): void => {
    held = null;
  };
  window.addEventListener('blur', letGo);
  dialog.addEventListener('close', () => {
    letGo();
    stopWaiting();
    opener?.focus();
  });

  // On the window and on the way in: the key or button that is waited for reaches nothing else,
  // wherever the focus is.
  const capture = { capture: true };
  window.addEventListener(
    'keydown',
    (event) => {
      if (!dialog.open) return;
      if (event.repeat && (waiting !== null || event.code === held)) {
        event.preventDefault();
        return;
      }
      if (waiting === null) return;
      held = event.code;
      if (event.code === 'Escape') {
        event.preventDefault();
        const { name, keys } = rowOf(waiting);
        stopWaiting();
        say(`${name} keeps ${keys}.`);
        return;
      }
      const modified = event.ctrlKey || event.metaKey || event.altKey;
      // What is the browser's, it still does.
      if (!modified && !/^F\d+$/.test(event.code)) event.preventDefault();
      take(waiting, event.code, modified);
    },
    capture,
  );
  window.addEventListener(
    'keyup',
    (event) => {
      if (event.code !== held) return;
      held = null;
      // Or Space would press the row that has the focus.
      event.preventDefault();
    },
    capture,
  );
  window.addEventListener(
    'mousedown',
    (event) => {
      swallow = false;
      if (!dialog.open || waiting === null) return;
      // The left button is given on the row itself. On another button it is that button's, so that a
      // mouse can leave a row, and elsewhere it drags the bar of the list or brings the window back.
      if (event.button === 0) {
        const pressed = event.target instanceof Element ? event.target.closest('button') : null;
        if (!pressed) say(`${LEFT} Esc keeps ${rowOf(waiting).keys}.`);
        if (pressed !== buttons.get(waiting)?.button) return;
      }
      event.preventDefault();
      swallow = event.button === 0;
      take(waiting, `Mouse${String(event.button)}`);
    },
    capture,
  );
  window.addEventListener(
    'click',
    (event) => {
      // A click of the keyboard has no count, and is never one that was taken.
      if (!swallow || event.detail === 0) return;
      swallow = false;
      event.preventDefault();
      event.stopPropagation();
    },
    capture,
  );
  for (const type of ['mouseup', 'contextmenu']) {
    window.addEventListener(type, (event) => {
      // The menu of the right button, and a side button's way back.
      const side = event instanceof MouseEvent && event.button > 2;
      if (dialog.open && (type === 'contextmenu' || side)) event.preventDefault();
    });
  }

  return {
    open: (from) => {
      opener = from;
      say(HOW);
      show();
      dialog.showModal();
    },
  };
}
