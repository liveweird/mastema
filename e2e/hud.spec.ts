// The layout of the HUD in play (docs/design/ui.md): its parts keep clear of each other and no word
// is cut off in a slot. A run cannot be brought to say all its longest words at once, so they are
// written into the paused page, whose code writes only what changes.
import { expect, type Page } from '@playwright/test';

import { openGame } from './game';
import { test } from './test';

const QUERY = 'room=practice&width=640&height=360&atlas=2048&off=soft&paused=1&seed=1&hud=1';
const SIZES = [
  { width: 640, height: 360 },
  { width: 1280, height: 720 },
];

async function open(page: Page, more = ''): Promise<void> {
  const game = await openGame(page, `${QUERY}${more}`);
  await game.evaluate((hook) => hook.frame(1));
  await page.evaluate(() => document.fonts.ready);
}

/** Four chips, the bar of a channel, the line of the hand and the warning of the torch. */
const sayAll = (page: Page): Promise<void> =>
  page.evaluate(() => {
    const part = (selector: string): HTMLElement => {
      const found = document.querySelector<HTMLElement>(selector);
      if (!found) throw new Error(`There is no ${selector}`);
      found.hidden = false;
      return found;
    };
    const chips = [
      ['Head wound', 'until treated'],
      ['Leg wound', 'until treated'],
      ['Arm wound', 'until treated'],
      ['Hold ground', '4 s'],
    ].map(([name = '', time = '']) => {
      const chip = document.createElement('li');
      chip.append(document.createElement('b'), document.createElement('small'));
      chip.firstElementChild?.append(name);
      chip.lastElementChild?.append(time);
      return chip;
    });
    part('#vitals .effects').replaceChildren(...chips);
    part('#vitals').style.setProperty('--chip-rows', '2');
    part('#vitals .channel span').textContent = 'Changing weapon';
    part('#vitals .channel');
    part('#vitals .hand span').textContent = 'Pick up the elixir of stoneskin';
    part('#vitals .hand');
    const sign = part('#vitals .sneaking');
    sign.toggleAttribute('data-torch', true);
    const words = ['C', 'Sneaking, but your torch gives you away', 'G', 'drops it'];
    [...sign.children].forEach((child, i) => {
      if (!(child instanceof HTMLElement)) return;
      child.hidden = false;
      if (i === 1 || i === 3) child.textContent = words[i] ?? '';
    });
  });

/** Which of the parts lie over one another, or out of the picture. */
const clashes = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    const parts = [
      ...['.effects li', ':scope > .channel', ':scope > .hand', ':scope > .sneaking'],
      // The rose and the slots last: their boxes touch each other by design, their glass does not.
      ...[':scope > .health', '.skill'],
    ].flatMap((selector) =>
      [...document.querySelectorAll(`#vitals ${selector.replace(':scope', '')}`)].map(
        (element, i) => ({ selector, name: `${selector} ${String(i)}`, element }),
      ),
    );
    const frame = document.querySelector('#hud')?.getBoundingClientRect();
    if (!frame) throw new Error('There is no HUD');
    const still = (selector: string): boolean =>
      selector === ':scope > .health' || selector === '.skill';
    return parts.flatMap(({ selector, name, element }, at) => {
      const box = element.getBoundingClientRect();
      if (box.width === 0) return [`${name} does not show`];
      const out =
        box.left < frame.left ||
        box.right > frame.right ||
        box.top < frame.top ||
        box.bottom > frame.bottom;
      const over = parts.slice(at + 1).flatMap((other) => {
        if (still(selector) && still(other.selector)) return [];
        const there = other.element.getBoundingClientRect();
        const apart =
          box.right <= there.left ||
          box.left >= there.right ||
          box.bottom <= there.top ||
          box.top >= there.bottom;
        return apart ? [] : [`${name} over ${other.name}`];
      });
      return out ? [`${name} is out of the picture`, ...over] : over;
    });
  });

test('keeps the parts of the HUD clear of each other with the longest words', async ({ page }) => {
  test.setTimeout(120_000);
  await open(page);
  await sayAll(page);
  for (const size of SIZES) {
    await page.setViewportSize(size);
    expect(await clashes(page), `at ${String(size.height)} lines`).toEqual([]);
  }
});

/** The names that a slot can take in the place of its own, and the longest of its other words. */
const OTHER_NAMES: Readonly<Record<string, readonly string[]>> = {
  cleave: ['Chop'],
  'overhead-smash': ['Sunder'],
  whirlwind: ['Hamstring'],
  elixir: ['Elixir of stoneskin', 'Elixir of swiftness', "Elixir of owl's eyes"],
  weapon: ['Axe'],
};

/** Puts each word into each slot and names those that do not fit. */
const cutOff = (page: Page): Promise<string[]> =>
  page.evaluate((others) => {
    const reasons = ['', 'no energy', 'no hand free', 'nothing here', '25 energy', '15.0 s'];
    const keys = ['Q', 'Space', 'Num Enter'];
    const wrong = new Set<string>();
    for (const slot of document.querySelectorAll<HTMLElement>('#vitals .skill')) {
      const id = slot.dataset.skill ?? '';
      const [kbd, name, count, reason] = ['kbd', 'b', 'em', 'small'].map((tag) =>
        slot.querySelector<HTMLElement>(tag),
      );
      if (!kbd || !name || !count || !reason) throw new Error(`The slot of ${id} lacks a part`);
      for (const words of [name.textContent, ...(others[id] ?? [])]) {
        for (const why of reasons) {
          for (const key of keys) {
            name.textContent = words;
            reason.textContent = why;
            slot.toggleAttribute('data-cooling', why.endsWith(' s'));
            kbd.removeAttribute('data-sign');
            kbd.toggleAttribute('data-long', key.length > 3);
            kbd.textContent = key;
            count.hidden = false;
            count.textContent = '20';
            const box = slot.getBoundingClientRect();
            for (const part of [kbd, name, count, reason]) {
              if (part.textContent === '') continue;
              const at = part.getBoundingClientRect();
              const cut =
                part.scrollWidth > part.clientWidth ||
                part.scrollHeight > part.clientHeight ||
                at.left < box.left - 0.5 ||
                at.right > box.right + 0.5;
              const sizes = [
                part.scrollWidth,
                part.scrollHeight,
                part.clientWidth,
                part.clientHeight,
              ];
              if (cut) {
                const what = `${part.tagName.toLowerCase()} '${part.textContent}'`;
                wrong.add(`${id}: ${what}, ${sizes.join(' ')}`);
              }
            }
          }
        }
      }
    }
    return [...wrong];
  }, OTHER_NAMES);

for (const playerClass of ['warrior', 'rogue', 'hunter']) {
  test(`cuts off no word in a slot of the ${playerClass}`, async ({ page }) => {
    test.setTimeout(120_000);
    await open(page, `&class=${playerClass}`);
    for (const size of SIZES) {
      await page.setViewportSize(size);
      expect(await cutOff(page), `at ${String(size.height)} lines`).toEqual([]);
    }
  });
}

test('puts on the slots their pictures, the signs of the mouse and its own font', async ({
  page,
}) => {
  await open(page);
  const cleave = page.locator('#vitals [data-skill="cleave"]');
  await expect(cleave).toHaveAttribute('data-icon');
  // The word stays, though a sign is shown.
  await expect(cleave.locator('kbd')).toHaveText('LMB');
  await expect(cleave.locator('kbd')).toHaveAttribute('data-sign');
  expect(
    await cleave.evaluate((slot) => getComputedStyle(slot, '::before').backgroundImage),
  ).toContain('url(');
  expect(await page.evaluate(() => document.fonts.check('600 16px Texturina'))).toBe(true);
});
