// The title: what an address that names no option shows, in the elements of index.html. A run and
// practice each start on a page of their own, so that Back leads here again. What it decides is in
// start.ts, gpu.ts and, for a saved run, saved-run.ts. "Your runs" is in runs.ts.
import { levelNamed } from '../level';
import { drawSeed } from '../restart';
import { find } from './find';
import { gpuComplaint } from './gpu';
import type { RunsOptions, RunsPanel } from './runs';
import type { SettingsPanel } from './settings';
import { practiceAddress, runAddress, startAddress } from './start';
import type { Asking } from './title-saved';
import { version } from './version';

const NO_DUNGEON = 'A dungeon is a whole number from 0 to 4294967295.';

/** What the title opens, and asks before it gives a run up. */
export interface TitleParts {
  readonly settings: SettingsPanel;
  /** The saved run on the title: it asks before a new run takes its place. */
  readonly saved: Asking;
  /** Makes "Your runs", which is fetched only once it is asked for. */
  readonly runs: (from: Omit<RunsOptions, 'store'>) => Promise<RunsPanel>;
}

/** Shows the title, which `root` holds, hidden. */
export function showTitle(root: HTMLElement, { settings, saved, runs }: TitleParts): void {
  const form = find(root, 'form', HTMLFormElement);
  const dungeon = find(root, 'input[name="dungeon"]', HTMLInputElement);
  const complaint = find(root, '[data-no-dungeon]', HTMLElement);
  const practice = find(root, 'button[data-practice]', HTMLButtonElement);
  const chosen = (name: 'class' | 'level'): string =>
    find(root, `input[name="${name}"]:checked`, HTMLInputElement).value;
  const complain = (text: string): void => {
    complaint.textContent = text;
    dungeon.setAttribute('aria-invalid', String(text !== ''));
  };
  const needs = gpuComplaint(navigator.gpu);
  /** Goes to a run, and asks first where one is saved. */
  const start = (address: string): void => {
    saved.beforeStart(() => {
      location.assign(address);
    });
  };

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const level = levelNamed(chosen('level'));
    const address = startAddress(dungeon.value, chosen('class'), drawSeed, level);
    if (address === null) {
      complain(NO_DUNGEON);
      dungeon.focus();
      return;
    }
    start(address);
  });
  dungeon.addEventListener('input', () => {
    complain('');
  });
  practice.addEventListener('click', () => {
    location.assign(practiceAddress(chosen('class')));
  });
  let panel: Promise<RunsPanel> | undefined;
  const lists = find(root, 'button[data-runs]', HTMLButtonElement);
  lists.addEventListener('click', () => {
    panel ??= runs({
      again: (run) => {
        start(runAddress(run));
      },
      imported: saved.show,
      needs,
    });
    void panel.then(({ open }) => {
      open(lists);
    });
  });
  const chooses = find(root, 'button[data-settings]', HTMLButtonElement);
  chooses.addEventListener('click', () => {
    settings.open(chooses);
  });
  find(root, '[data-version]', HTMLElement).textContent = version();
  root.hidden = false;
  saved.focus();

  void needs.then((lacks) => {
    if (lacks === null) return;
    find(root, '[data-no-gpu]', HTMLElement).textContent = lacks;
    for (const button of root.querySelectorAll<HTMLButtonElement>('button[data-draws]')) {
      button.disabled = true;
    }
  });
}
