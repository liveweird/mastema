// The saved run on the title: what it is, the buttons that go on with it, and the question that is
// asked before a new run takes its place. The elements are those of index.html. What is offered for
// which save is in offer.ts.
import { findSavedRun } from '../save/saved';
import { giveUpSavedRun, removeSavedRun } from '../save/stored';
import type { Store } from '../store/store';
import { find } from './find';
import { type Offer, offerOf } from './offer';

export interface SavedRunPanel {
  /** Looks again at what is saved, and shows it. */
  readonly show: () => void;
  /** Goes, or asks first where a run is saved: a new one gives it up. */
  readonly beforeStart: (go: () => void) => void;
  /** Puts the focus on the button that goes on with the run, if there is one. */
  readonly focus: () => void;
}

/**
 * Asks, in `question`, whether the saved run that `line` names is to be given up. It is kept however
 * else the question is closed, as by Escape.
 */
export function askGiveUp(question: HTMLDialogElement, line: string): Promise<boolean> {
  find(question, '[data-line]', HTMLElement).textContent = line;
  const asked = new AbortController();
  const answers = (selector: string, answer: string): void => {
    find(question, selector, HTMLButtonElement).addEventListener(
      'click',
      () => {
        question.close(answer);
      },
      { signal: asked.signal },
    );
  };
  answers('button[data-keep]', '');
  answers('button[data-give-up]', 'give-up');
  question.returnValue = '';
  return new Promise((resolve) => {
    question.addEventListener(
      'close',
      () => {
        asked.abort();
        resolve(question.returnValue === 'give-up');
      },
      { once: true },
    );
    question.showModal();
  });
}

/**
 * Shows the saved run in `root`, the title, above its other choices, and hides that part where there
 * is none. `question` is the dialog that asks before it is given up. A run that cannot be taken up can
 * be forgotten, and with `forgettable` any can: after a crash, for one that fails each time.
 */
export function attachSavedRun(
  root: HTMLElement,
  question: HTMLDialogElement,
  store: Store,
  forgettable = false,
): SavedRunPanel {
  const panel = find(root, '[data-saved]', HTMLElement);
  const line = find(panel, '[data-line]', HTMLElement);
  const reason = find(panel, '[data-reason]', HTMLElement);
  const resume = find(panel, 'button[data-continue]', HTMLButtonElement);
  const again = find(panel, 'button[data-again]', HTMLButtonElement);
  const forget = find(panel, 'button[data-forget]', HTMLButtonElement);
  const enter = find(root, 'button[type="submit"]', HTMLButtonElement);
  let offer: Offer | null = null;

  const show = (): void => {
    offer = offerOf(findSavedRun(store));
    panel.hidden = offer === null;
    // The one button that stands out.
    enter.classList.toggle('main', offer === null);
    if (!offer) return;
    line.textContent = offer.line;
    reason.textContent = offer.reason === null ? '' : `It cannot be taken up. ${offer.reason}`;
    resume.hidden = offer.resume === null;
    again.hidden = offer.again === null;
    forget.hidden = offer.reason === null && !forgettable;
  };

  resume.addEventListener('click', () => {
    if (offer?.resume) location.assign(offer.resume);
  });
  again.addEventListener('click', () => {
    if (!offer?.again) return;
    giveUpSavedRun(store);
    location.assign(offer.again);
  });
  forget.addEventListener('click', () => {
    removeSavedRun(store);
    show();
    enter.focus();
  });
  show();

  return {
    show,
    beforeStart: (go) => {
      // Asked anew: another tab may have saved or ended a run since.
      show();
      if (!offer) {
        go();
        return;
      }
      void askGiveUp(question, offer.line).then((givesUp) => {
        if (!givesUp) return;
        giveUpSavedRun(store);
        go();
      });
    },
    focus: () => {
      if (offer?.resume) resume.focus();
    },
  };
}
