// "Your runs", the dialog of index.html over the title: the runs that have ended, each to begin
// again, the export and the import, and the question that an import asks where a run is saved. What
// it says is in run-lines.ts.
import type { ExportFile } from '@mastema/contracts';

import { exportOf, readExport } from '../save/export-file';
import { type Answer, importInto } from '../save/import';
import { readRecord } from '../save/record';
import { findSavedRun } from '../save/saved';
import type { Store } from '../store/store';
import { find } from './find';
import { offerOf } from './offer';
import {
  CANCELLED,
  exportedLine,
  exportName,
  importedLine,
  linesOf,
  type RunLine,
  savedLineOf,
  summaryOf,
  WHY_NOT,
} from './run-lines';

export interface RunsOptions {
  readonly store: Store;
  /** Begins a dungeon of the list, as a start from the title does. */
  readonly again: (run: NonNullable<RunLine['again']>) => void;
  /** Told after an import, which may have changed what is saved. */
  readonly imported: () => void;
  /** Resolves to what the browser lacks to draw a run, or `null`. */
  readonly needs: Promise<string | null>;
}

export interface RunsPanel {
  /** Opens it. `opener` has the focus again once it is closed. */
  readonly open: (opener: HTMLElement) => void;
}

/** `root` holds the two dialogs. */
export function attachRuns(
  root: HTMLElement,
  { store, again, imported, needs }: RunsOptions,
): RunsPanel {
  const dialog = find(root, '#runs', HTMLDialogElement);
  const question = find(root, '#which-run', HTMLDialogElement);
  const summary = find(dialog, '[data-summary]', HTMLElement);
  const list = find(dialog, 'ol', HTMLOListElement);
  const said = find(dialog, '[data-said]', HTMLElement);
  const chooser = find(dialog, 'input[type="file"]', HTMLInputElement);
  const close = find(dialog, 'button[data-close]', HTMLButtonElement);
  let opener: HTMLElement | undefined;
  let draws = true;
  /** The file that waits for the answer to the question. */
  let waiting: { readonly file: ExportFile; readonly asked: string } | undefined;

  const say = (text: string): void => {
    said.textContent = text;
  };

  const itemOf = (run: RunLine, index: number): HTMLLIElement => {
    const item = document.createElement('li');
    const text = document.createElement('p');
    text.id = `run-${String(index)}`;
    const name = document.createElement('b');
    name.textContent = run.name;
    const rest = document.createElement('span');
    rest.textContent = run.rest;
    text.append(name, rest);
    item.append(text);
    const { again: begins } = run;
    if (begins) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = 'Again';
      button.disabled = !draws;
      // So that each of them says which run it begins again.
      button.setAttribute('aria-describedby', text.id);
      button.addEventListener('click', () => {
        again(begins);
      });
      item.append(button);
    }
    return item;
  };

  const show = (): void => {
    const record = readRecord(store);
    summary.textContent = summaryOf(record);
    list.replaceChildren(...linesOf(record).map(itemOf));
    list.hidden = record.length === 0;
  };

  const ask = (file: ExportFile, asked: string): void => {
    waiting = { file, asked };
    const here = findSavedRun(store);
    find(question, '[data-here]', HTMLElement).textContent =
      here?.kind === 'run' ? savedLineOf(here.file) : (offerOf(here)?.line ?? '');
    find(question, '[data-there]', HTMLElement).textContent = file.run
      ? savedLineOf(file.run.file)
      : '';
    question.showModal();
  };

  const take = (file: ExportFile, answer?: Answer): void => {
    const result = importInto(store, file, answer);
    if (result.kind === 'full') {
      say(WHY_NOT.full);
    } else if (result.kind === 'ask') {
      ask(file, result.asked);
    } else {
      say(importedLine(result, findSavedRun(store)?.kind === 'refused'));
      show();
      imported();
    }
  };

  const answer = (keep: Answer['keep']): void => {
    question.close();
    if (waiting) take(waiting.file, { keep, asked: waiting.asked });
  };
  find(question, 'button[data-keep-here]', HTMLButtonElement).addEventListener('click', () => {
    answer('here');
  });
  find(question, 'button[data-take-file]', HTMLButtonElement).addEventListener('click', () => {
    answer('file');
  });
  find(question, 'button[data-cancel]', HTMLButtonElement).addEventListener('click', () => {
    question.close();
    say(CANCELLED);
  });
  // Escape.
  question.addEventListener('cancel', () => {
    say(CANCELLED);
  });

  find(dialog, 'button[data-export]', HTMLButtonElement).addEventListener('click', () => {
    const { file, leftOut } = exportOf(store);
    const url = URL.createObjectURL(new Blob([JSON.stringify(file)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = exportName(new Date());
    link.click();
    // Not before the click has taken it.
    setTimeout(() => {
      URL.revokeObjectURL(url);
    });
    say(exportedLine(link.download, leftOut));
  });
  find(dialog, 'button[data-import]', HTMLButtonElement).addEventListener('click', () => {
    chooser.click();
  });
  chooser.addEventListener('change', () => {
    const chosen = chooser.files?.[0];
    // So that the same file can be chosen again.
    chooser.value = '';
    if (!chosen) return;
    say('');
    void readExport(chosen).then((read) => {
      if (read.ok) take(read.file);
      else say(WHY_NOT[read.reason]);
    });
  });

  close.addEventListener('click', () => {
    dialog.close();
  });
  dialog.addEventListener('close', () => {
    opener?.focus();
  });
  void needs.then((lacks) => {
    draws = lacks === null;
    if (draws) return;
    for (const button of list.querySelectorAll('button')) button.disabled = true;
  });

  return {
    open: (from) => {
      opener = from;
      say('');
      show();
      dialog.showModal();
      // The list scrolls by the arrows, and Tab goes on from it to its buttons.
      (list.hidden ? close : list).focus();
      list.scrollTop = 0;
    },
  };
}
