// What shows once a fight has ended: who won, the treasure that was taken, the seed, the wins and
// deaths since the page opened, the two ways to fight again and, when one of them could not be taken,
// why, and the way to the title.
import { DEFAULT_LEVEL, type LevelName, titled } from '../level';
import { titleAddress } from '../page/start';
import type { Restart } from '../restart';
import { onChange } from './bars';
import type { HudView } from './state';
import { createTallyLine } from './tally';

const WORDS = {
  victory: { title: 'Victory', tale: 'Nothing else moves here.' },
  escape: { title: 'You are out', tale: 'The dark lets you go, this once.' },
  defeat: { title: 'You have died', tale: 'The dark keeps what it takes.' },
};

/** What the two buttons of a restart say in a dungeon; the page says what they say of a fight. */
const IN_A_DUNGEON: Readonly<Record<Restart, string>> = {
  same: 'This dungeon again',
  new: 'Another dungeon',
};

function part(of: Element, selector: string): Element {
  const found = of.querySelector(selector);
  if (!found) throw new Error(`The end screen is missing ${selector}`);
  return found;
}

export interface EndScreenOptions {
  readonly restart: (kind: Restart) => void;
  /** Why the last restart could not be made, or `null`. */
  readonly refusal: () => string | null;
  /** The number of the dungeon, or `null`. */
  readonly dungeon: number | null;
  readonly level: LevelName;
  /** What is printed on the keys of the two restarts. */
  readonly keys: Readonly<Record<Restart, string>>;
}

/**
 * `screen` is in the page, hidden. Two buttons ask for the two restarts, as their keys do, the third
 * leaves for the title, and `refusal` says why the last restart could not be made. The level is said
 * where it is not Normal.
 */
export function createEndScreen(
  screen: HTMLElement,
  { restart, refusal, dungeon, level, keys }: EndScreenOptions,
): (view: HudView) => void {
  const title = part(screen, 'h2');
  const tale = part(screen, '[data-tale]');
  const treasure = part(screen, '[data-treasure]');
  const seed = part(screen, '[data-seed]');
  const tally = part(screen, '[data-tally]');
  const refused = part(screen, '[data-refused]');
  for (const button of screen.querySelectorAll<HTMLButtonElement>('button[data-restart]')) {
    const kind = button.dataset.restart === 'new' ? 'new' : 'same';
    if (dungeon !== null) part(button, 'span').textContent = IN_A_DUNGEON[kind];
    part(button, 'kbd').textContent = keys[kind];
    button.addEventListener('click', () => {
      restart(kind);
    });
  }
  part(screen, 'button[data-title]').addEventListener('click', () => {
    location.assign(titleAddress(location));
  });
  const outcome = onChange((now: HudView['outcome']) => {
    screen.hidden = now === null;
    if (now === null) return;
    // Each way has its head (end-screen.css).
    screen.dataset.outcome = now;
    title.textContent = WORDS[now].title;
    tale.textContent = WORDS[now].tale;
  });
  const other = level === DEFAULT_LEVEL ? '' : ` · ${titled(level)}`;
  const writeSeed = onChange((value: number) => {
    const which = dungeon === null ? `Seed ${String(value)}` : `Dungeon ${String(dungeon)}`;
    seed.textContent = `${which}${other}`;
  });
  const writeTally = createTallyLine((line) => {
    tally.textContent = line;
  });
  const writeTreasure = onChange((line: string) => {
    treasure.textContent = line;
  });
  const writeRefusal = onChange((reason: string) => {
    refused.textContent = reason;
  });
  return (view) => {
    writeSeed(view.seed);
    writeTally(view.tally);
    writeTreasure(view.treasure ?? '');
    writeRefusal(refusal() ?? '');
    outcome(view.outcome);
  };
}
