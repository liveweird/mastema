// What shows once a fight has ended: who won, the seed, and the two ways to fight again.
import type { Restart } from '../restart';
import { onChange } from './bars';
import type { HudView } from './state';

const WORDS = {
  victory: { title: 'Victory', tale: 'Your foe lies still.' },
  defeat: { title: 'You have died', tale: 'The dark keeps what it takes.' },
};

function part(of: Element, selector: string): Element {
  const found = of.querySelector(selector);
  if (!found) throw new Error(`The end screen is missing ${selector}`);
  return found;
}

/** `screen` is in the page, hidden. Its buttons ask for the two restarts, as R and N do. */
export function createEndScreen(
  screen: HTMLElement,
  restart: (kind: Restart) => void,
): (view: HudView) => void {
  const title = part(screen, 'h2');
  const tale = part(screen, '[data-tale]');
  const seed = part(screen, '[data-seed]');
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
  return (view) => {
    writeSeed(view.seed);
    outcome(view.outcome);
  };
}
