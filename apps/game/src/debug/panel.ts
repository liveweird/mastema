// The debug panel as it is seen: lil-gui over the model of `model.ts`, which holds the numbers and
// decides what a change does.
import type { Recording } from '@mastema/sim';
import GUI from 'lil-gui';

import type { Restart } from '../restart';
import type { ContentKind, Field, Section, When } from './model';
import { type Switches, SWITCHES } from './picture';
import type { TrialFires } from './trial-fires';

const WHEN: Readonly<Record<When, string>> = {
  now: 'at once',
  restart: 'next restart',
  reload: 'Save, then reload',
};

/** What a folder has to add to when its numbers apply. */
const NOTES: Partial<Record<ContentKind, string>> = {
  characters: 'The figures keep their drawn size until a reload.',
  'light-sources': 'Flames keep their colour until a reload.',
};

export interface PanelOptions {
  readonly sections: readonly Section[];
  /** The effects of the picture, on or off. */
  readonly switches: Switches;
  /** Returns why no fight could be built, or `null`. */
  readonly restart: (kind: Restart) => string | null;
  /** Left out, there is no server to save to. */
  readonly save?: (() => Promise<readonly string[]>) | undefined;
  /** The fight that runs now, as a file. */
  readonly recording: () => Recording;
  /** Whether a key closes the panel again. */
  readonly closes: (code: string) => boolean;
  readonly close: () => void;
  /** Told when the panel takes the focus: a key held in the game would never be seen to come up. */
  readonly releaseKeys: () => void;
  /** The spare fires, in a game that has them (`fires=`). */
  readonly fires?: TrialFires;
}

export interface Panel {
  show(shown: boolean): void;
}

/** Gives the focus back to the game, or Space and Enter would still work the panel. */
function leave(): void {
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
}

/** How long a file stays there for the browser to read, in milliseconds. */
const KEPT_FOR = 60_000;

/** Hands a fight to the browser as a file to keep. `__mastema.replay` runs it again. */
function keep(recording: Recording): void {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(recording)], { type: 'application/json' }),
  );
  const link = document.createElement('a');
  link.href = url;
  link.download = `mastema-fight-seed-${String(recording.setup.seed)}.json`;
  link.click();
  // The browser reads it after this task, and when it first asks where to save it, much later.
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, KEPT_FOR);
}

function addFields(folder: GUI, fields: readonly Field[]): void {
  for (const field of fields) {
    if (field.kind === 'group') {
      addFields(folder.addFolder(field.label).close(), field.fields);
      continue;
    }
    const bound = {
      get value() {
        return field.read();
      },
      set value(next: number) {
        field.write(next);
      },
    };
    const controller = folder.add(bound, 'value', field.min, field.max, field.step);
    controller.name(field.label);
    controller.domElement.title = field.help;
  }
}

function addSection(gui: GUI, { kind, when, files }: Section): void {
  const folder = gui.addFolder(`${kind} (${WHEN[when]})`).close();
  const note = NOTES[kind];
  if (note !== undefined) {
    const text = document.createElement('p');
    text.textContent = note;
    Object.assign(text.style, { margin: '4px 6px', opacity: '0.7' });
    folder.$children.append(text);
  }
  for (const file of files) addFields(folder.addFolder(file.name).close(), file.fields);
}

/** The buttons for the spare fires, each of which says what it did. */
function addFires(gui: GUI, fires: TrialFires, say: (text: string) => void): void {
  const folder = gui.addFolder('Trial fires').close();
  const buttons = {
    light: () => {
      say(fires.light());
    },
    putOut: () => {
      say(fires.putOut());
    },
  };
  folder.add(buttons, 'light').name('Light a fire');
  folder.add(buttons, 'putOut').name('Put a fire out');
}

/** What is not content and so is never saved: which effects of the picture are drawn. */
function addPicture(gui: GUI, switches: Switches): void {
  const folder = gui.addFolder('Picture').close();
  for (const name of SWITCHES) {
    const bound = {
      get value() {
        return switches.isOn(name);
      },
      set value(next: boolean) {
        switches.set(name, next);
      },
    };
    folder.add(bound, 'value').name(name);
  }
}

export function createPanel(options: PanelOptions): Panel {
  const { sections, switches, restart, save, recording, closes, close, releaseKeys } = options;
  const { fires } = options;
  const gui = new GUI({ title: 'Mastema tuning', width: 340 });
  const status = document.createElement('p');
  status.setAttribute('role', 'status');
  Object.assign(status.style, { margin: '4px 6px', overflowWrap: 'anywhere' });
  const say = (text: string): void => {
    status.textContent = text;
  };
  /** A new fight can be refused: two bodies that overlap, or a cone turned inside out. */
  const again = (kind: Restart): void => {
    say(restart(kind) ?? '');
  };
  const saveChanges = (): void => {
    say('Saving');
    save?.()
      .then((saved) => {
        say(saved.length > 0 ? `Saved ${saved.join(', ')}` : 'Nothing has changed');
      })
      .catch((error: unknown) => {
        say(error instanceof Error ? error.message : String(error));
      });
  };
  const buttons = {
    same: () => {
      again('same');
    },
    new: () => {
      again('new');
    },
    save: saveChanges,
    fight: () => {
      keep(recording());
    },
  };
  gui.add(buttons, 'same').name('Restart, same seed');
  gui.add(buttons, 'new').name('Restart, new seed');
  gui.add(buttons, 'fight').name('Save this fight');
  const saving = gui.add(buttons, 'save').name('Save to content/');
  if (!save) saving.disable().name('Save (needs make dev)');
  gui.$children.append(status);
  addPicture(gui, switches);
  if (fires) addFires(gui, fires, say);
  for (const section of sections) addSection(gui, section);
  // lil-gui opens a folder over two frames and 300 ms. Where a frame takes longer than that, or the
  // panel is hidden meanwhile, the folder keeps the height that it had on the way.
  for (const folder of [gui, ...gui.foldersRecursive()]) {
    folder.openAnimated = (open) => folder.open(open);
  }

  // Before the fields, which keep their keys to themselves.
  gui.domElement.addEventListener(
    'keydown',
    (event) => {
      if (!closes(event.code) || event.ctrlKey || event.metaKey || event.altKey) return;
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat) close();
    },
    { capture: true },
  );
  gui.domElement.addEventListener('focusin', releaseKeys);
  // A clicked button or checkbox keeps the focus, the title of a folder too.
  gui.domElement.addEventListener('click', ({ target }) => {
    if (target instanceof Element && target.closest('button, input[type="checkbox"]')) leave();
  });
  // lil-gui lets a wheel over a number change it, unnoticed by one who only scrolls. Stopped on its
  // way in, the wheel still scrolls.
  gui.domElement.addEventListener(
    'wheel',
    (event) => {
      event.stopPropagation();
    },
    { capture: true, passive: true },
  );

  return {
    show: (shown) => {
      if (!shown) leave();
      gui.show(shown);
    },
  };
}
