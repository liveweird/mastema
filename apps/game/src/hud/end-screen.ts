// What shows once a fight has ended: who won, the seed, the wins and deaths since the page opened,
// the two ways to fight again and, when one of them could not be taken, why.
import type { Restart } from '../restart';
import { onChange } from './bars';
import type { HudView } from './state';
import { createTallyLine } from './tally';

const WORDS = {
  victory: { title: 'Victory', tale: 'Nothing else moves here.' },
  defeat: { title: 'You have died', tale: 'The dark keeps what it takes.' },
};

function part(of: Element, selector: string): Element {
  const found = of.querySelector(selector);
  if (!found) throw new Error(`The end screen is missing ${selector}`);
  return found;
}

/**
 * `screen` is in the page, hidden. Its buttons ask for the two restarts, as R and N do, and
 * `refusal` says why the last could not be made.
 */
export function createEndScreen(
  screen: HTMLElement,
  restart: (kind: Restart) => void,
  refusal: () => string | null,
): (view: HudView) => void {
  const title = part(screen, 'h2');
  const tale = part(screen, '[data-tale]');
  const seed = part(screen, '[data-seed]');
  const tally = part(screen, '[data-tally]');
  const refused = part(screen, '[data-refused]');
  for (const button of screen.querySelectorAll<HTMLButtonElement>('button[data-restart]')) {
    button.addEventListener('click', () => {
      restart(button.dataset.restart === 'new' ? 'new' : 'same');
    });
  }
  const outcome = onChange((now: HudView['outcome']) => {
    screen.hidden = now === null;
    if (now === null) return;
    title.textContent = WORDS[now].title;
    tale.textContent = WORDS[now].tale;
  });
  const writeSeed = onChange((value: number) => {
    seed.textContent = `Seed ${String(value)}`;
  });
  const writeTally = createTallyLine((line) => {
    tally.textContent = line;
  });
  const writeRefusal = onChange((reason: string) => {
    refused.textContent = reason;
  });
  return (view) => {
    writeSeed(view.seed);
    writeTally(view.tally);
    writeRefusal(refusal() ?? '');
    outcome(view.outcome);
  };
}
