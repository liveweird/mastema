// The layout of the HUD in play (docs/design/ui.md): its parts keep clear of each other and no word
// is cut off in a slot. A run cannot be brought to say all its longest words at once, so they are
// written into the paused page, whose code writes only what changes.
import { expect, type Page } from '@playwright/test';

import { SHOTS } from '../apps/game/src/debug/shots';
import { openGame } from './game';
import { test } from './test';

const QUERY = 'width=640&height=360&atlas=2048&off=soft&paused=1&seed=1&hud=1';
const SIZES = [
  { width: 640, height: 360 },
  { width: 1280, height: 720 },
];

async function open(page: Page, more = '', room = 'practice'): Promise<void> {
  const game = await openGame(page, `room=${room}&${QUERY}${more}`);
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
    const words = ['C', 'Sneaking, but your torch gives you away', 'G', 'hides it'];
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

/** How far the ink of each number reaches from the middle of the rose, as a share of its width. */
const reachOfNumbers = (page: Page): Promise<number[]> =>
  page.evaluate(() => {
    const pen = document.createElement('canvas').getContext('2d');
    if (!pen) throw new Error('There is no canvas to measure with');
    return ['.health', '.energy'].map((ring) => {
      const rose = document.querySelector(`#vitals > ${ring}`)?.getBoundingClientRect();
      const number = document.querySelector<HTMLElement>(`#vitals > ${ring} span`);
      if (!rose || !number) throw new Error(`There is no ${ring}`);
      number.textContent = '100';
      // An empty box stands on the line that the figures stand on.
      const foot = document.createElement('i');
      foot.style.cssText = 'display: inline-block; position: static; width: 0; height: 0';
      number.append(foot);
      const line = foot.getBoundingClientRect().bottom;
      foot.remove();
      const { fontWeight, fontSize, fontFamily } = getComputedStyle(number);
      pen.font = `${fontWeight} ${fontSize} ${fontFamily}`;
      const ink = pen.measureText('100');
      const middle = rose.top + rose.height / 2;
      const tall = Math.max(
        Math.abs(line - ink.actualBoundingBoxAscent - middle),
        Math.abs(line + ink.actualBoundingBoxDescent - middle),
      );
      const wide = (ink.actualBoundingBoxLeft + ink.actualBoundingBoxRight) / 2;
      return Math.hypot(wide, tall) / rose.width;
    });
  });

test('keeps the numbers of the rose off its glass', async ({ page }) => {
  await open(page);
  await page.setViewportSize({ width: 1280, height: 720 });
  // The dark in the middle of the picture is a little under 0.23 of its width from side to middle.
  for (const reach of await reachOfNumbers(page)) expect(reach).toBeLessThan(0.225);
});

/** The names that a slot can take in the place of its own, and the longest of its other words. */
const OTHER_NAMES: Readonly<Record<string, readonly string[]>> = {
  cleave: ['Chop'],
  'overhead-smash': ['Sunder'],
  whirlwind: ['Hamstring'],
  elixir: ['Elixir of stoneskin', 'Elixir of swiftness', "Elixir of owl's eyes"],
  weapon: ['Axe'],
};

/** What the slot of the torch says of it, the last one with the longest key that lights it. */
const OF_THE_TORCH = ['', 'put away', 'no torch', 'dark\nF lights it', 'dark\nNum Enter lights it'];

/** Puts each word into each slot and names those that do not fit. */
const cutOff = (page: Page): Promise<string[]> =>
  page.evaluate(
    ([others, ofTheTorch]) => {
      const common = ['', 'no energy', 'no hand free', 'nothing here', '25 energy', '15.0 s'];
      const keys = ['Q', 'Space', 'Num Enter'];
      const wrong = new Set<string>();
      for (const slot of document.querySelectorAll<HTMLElement>('#vitals .skill')) {
        const id = slot.dataset.skill ?? '';
        const [kbd, name, count, reason] = ['kbd', 'b', 'em', 'small'].map((tag) =>
          slot.querySelector<HTMLElement>(tag),
        );
        if (!kbd || !name || !count || !reason) throw new Error(`The slot of ${id} lacks a part`);
        for (const words of [name.textContent, ...(others[id] ?? [])]) {
          for (const why of id === 'torch' ? ofTheTorch : common) {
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
    },
    [OTHER_NAMES, OF_THE_TORCH] as const,
  );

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

// Only one who began with a torch has its slot, so this runs where he did.
test('keeps the slot of the torch clear of the rest, and its words whole', async ({ page }) => {
  test.setTimeout(120_000);
  await open(page, '', 'catacomb');
  await expect(page.locator('#vitals [data-skill="torch"]')).toBeVisible();
  await sayAll(page);
  for (const size of SIZES) {
    await page.setViewportSize(size);
    expect(await clashes(page), `at ${String(size.height)} lines`).toEqual([]);
    expect(await cutOff(page), `at ${String(size.height)} lines`).toEqual([]);
  }
});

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
  // `document.fonts.check` says yes to a font that the page does not know.
  expect(
    await page.evaluate(() =>
      [...document.fonts].filter(({ status }) => status === 'loaded').map(({ family }) => family),
    ),
  ).toContain('Texturina');
});

/** What lies in front in a slot at a place, in shares of its width and height, by its tag. */
const inFront = (page: Page, skill: string, x: number, y: number): Promise<string | undefined> =>
  page.evaluate(
    ([id, right, down]) => {
      const slot = document.querySelector<HTMLElement>(`#vitals [data-skill="${id}"]`);
      if (!slot) throw new Error(`There is no slot of ${id}`);
      // The mouse goes through the HUD, and so would this question.
      for (const part of [slot, ...slot.querySelectorAll<HTMLElement>('*')])
        part.style.pointerEvents = 'auto';
      const box = slot.getBoundingClientRect();
      const [left, top] = [box.left + right * box.width, box.top + down * box.height];
      return document.elementFromPoint(left, top)?.tagName;
    },
    [skill, x, y] as const,
  );

test('shows the crack and the name over the light that comes back to a slot', async ({ page }) => {
  await open(page);
  for (const size of SIZES) {
    await page.setViewportSize(size);
    await page.evaluate(() => {
      const slot = document.querySelector<HTMLElement>('#vitals [data-skill="overhead-smash"]');
      slot?.toggleAttribute('data-unusable', true);
      slot?.toggleAttribute('data-cooling', true);
      slot?.toggleAttribute('data-refused', false);
      slot?.style.setProperty('--left', '0.1');
    });
    // The light answers for its slot. It reaches a little below the upper edge of the sill.
    expect(await inFront(page, 'overhead-smash', 0.2, 0.7)).toBe('LI');
    expect(await inFront(page, 'overhead-smash', 0.5, 0.785)).toBe('B');

    await page.evaluate(() => {
      document
        .querySelector('#vitals [data-skill="overhead-smash"]')
        ?.toggleAttribute('data-refused', true);
    });
    expect(await inFront(page, 'overhead-smash', 0.2, 0.7)).toBe('I');
    expect(await inFront(page, 'overhead-smash', 0.5, 0.785)).toBe('B');
  }
});

test('frames each of its lines under the forced colours of the system', async ({ page }) => {
  await page.emulateMedia({ forcedColors: 'active' });
  await open(page);
  await sayAll(page);
  const bare = await page.evaluate(() =>
    ['.effects li', '.hand', '.channel', '.sneaking[data-torch]', '.skill b'].filter((selector) => {
      const line = document.querySelector(`#vitals ${selector}`);
      if (!line) throw new Error(`There is no ${selector}`);
      const { borderImageSource, borderTopStyle, borderTopWidth } = getComputedStyle(line);
      return borderImageSource !== 'none' || borderTopStyle !== 'solid' || borderTopWidth === '0px';
    }),
  );
  expect(bare).toEqual([]);
});

test('a lit arrow has a chip with its seconds', async ({ page }) => {
  test.setTimeout(300_000);
  const game = await openGame(page, 'shot=fire-arrow-lit&width=640&height=360&paused=1&off=soft');
  const shot = SHOTS['fire-arrow-lit'];
  if (!shot) throw new Error('There is no shot fire-arrow-lit');

  await game.evaluate((hook, tick) => hook.frame(tick), shot.tick);

  await expect(page.locator('#vitals .effects li')).toHaveText(/Lit arrow\s*9 s/);
});
