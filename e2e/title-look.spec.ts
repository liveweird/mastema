// The look of the title and of its dialogs (docs/design/ui.md): no word is cut off, every control can
// be reached, every text stands out from what lies behind it, and the forced colours of the system
// keep a frame round everything. What needs a run to show, such as a saved one, is written into the
// page with the longest words that it can say.
import { expect, type Page } from '@playwright/test';
import sharp from 'sharp';

import { test } from './test';

const SIZES = [
  { width: 640, height: 360 },
  { width: 1280, height: 720 },
];
const FULL = { width: 1280, height: 720 };
// Where nothing may be cut off either; the colours behind the words are those of the others.
const WIDE = [
  { width: 1280, height: 1024 },
  { width: 1920, height: 1080 },
  { width: 2560, height: 1080 },
];

/** A run of the record with the longest of its words, as "Your runs" lists it. */
const run = (id: number) => ({
  id: `look-${String(id)}`,
  playerClass: 'hunter',
  dungeon: 4_294_967_295,
  level: 'hard',
  outcome: 'givenUp',
  taken: 3,
  treasures: 3,
  worth: 9999,
  ticks: 60 * 60 * 59,
  began: '2026-12-28T12:00:00.000Z',
});

/** What a screen is, how it is brought about from the title, and the element that is it. */
interface Screen {
  readonly name: string;
  readonly root: string;
  readonly show: (page: Page) => Promise<void>;
}

/** Writes words into the page, and shows what holds them: the longest that each can say. */
const write = (page: Page, words: Readonly<Record<string, string>>): Promise<void> =>
  page.evaluate((given) => {
    for (const [selector, text] of Object.entries(given)) {
      const found = document.querySelector<HTMLElement>(selector);
      if (!found) throw new Error(`There is no ${selector}`);
      for (let up: HTMLElement | null = found; up; up = up.parentElement) up.hidden = false;
      if (text !== '') found.textContent = text;
    }
  }, words);

const press = (page: Page, name: string): Promise<void> =>
  page.getByRole('button', { name, exact: true }).click();

const modal = (page: Page, selector: string): Promise<void> =>
  page.evaluate((id) => {
    document.querySelector<HTMLDialogElement>(id)?.showModal();
  }, selector);

const LINE = 'Warrior · Dungeon 4294967295 · Hard · 59 min 59 s played';

const TITLE: Screen = { name: 'the title', root: '#title', show: () => Promise.resolve() };

const SCREENS: readonly Screen[] = [
  TITLE,
  {
    name: 'the title with a run to go on with',
    root: '#title',
    show: async (page) => {
      await write(page, { '[data-saved] [data-line]': LINE, '[data-saved] [data-continue]': '' });
      await page.evaluate(() => {
        for (const other of ['[data-again]', '[data-forget]']) {
          const button = document.querySelector<HTMLElement>(`[data-saved] ${other}`);
          if (button) button.hidden = true;
        }
        document.querySelector('#title button[type="submit"]')?.classList.remove('main');
      });
    },
  },
  {
    name: 'the title with a run that cannot be taken up, and no WebGPU',
    root: '#title',
    show: async (page) => {
      await write(page, {
        '[data-saved] [data-line]': LINE,
        '[data-saved] [data-reason]':
          'It cannot be taken up. Run again, it came out otherwise than you played it, at 4 min 12 s.',
        '[data-saved] [data-again]': '',
        '[data-saved] [data-forget]': '',
        '[data-no-gpu]':
          'Mastema needs WebGPU and a mouse: use a current Chrome or Edge on macOS or Windows.',
        '[data-no-dungeon]': 'A dungeon is a whole number from 0 to 4294967295.',
      });
      await page.evaluate(() => {
        const resume = document.querySelector<HTMLElement>('[data-saved] [data-continue]');
        if (resume) resume.hidden = true;
        document.querySelector('#title button[type="submit"]')?.classList.remove('main');
        for (const draws of document.querySelectorAll<HTMLButtonElement>('button[data-draws]'))
          draws.disabled = true;
        document.querySelector('#dungeon')?.setAttribute('aria-invalid', 'true');
      });
      await page.getByText('Easy', { exact: true }).click();
    },
  },
  {
    name: 'Your runs',
    root: '#runs',
    show: async (page) => {
      await press(page, 'Your runs');
      await expect(page.locator('#runs li')).toHaveCount(8);
      await write(page, {
        '#runs [data-said]':
          'That is not a file that this game exported, or it is broken. Nothing was changed.',
      });
    },
  },
  {
    name: 'Which run do you keep?',
    root: '#which-run',
    show: async (page) => {
      await modal(page, '#which-run');
      const line = 'Warrior · Dungeon 4294967295 · 59 min 59 s played · begun 30 Dec 2026';
      await write(page, { '#which-run [data-here]': line, '#which-run [data-there]': line });
    },
  },
  {
    name: 'Give up your run?',
    root: '#give-up',
    show: async (page) => {
      await modal(page, '#give-up');
      await write(page, { '#give-up [data-line]': LINE });
    },
  },
  {
    name: 'Settings',
    root: '#settings',
    show: async (page) => {
      await press(page, 'Settings');
      await write(page, { '#settings [data-next-page]': '' });
    },
  },
  {
    name: 'Settings that are not kept',
    root: '#settings',
    show: async (page) => {
      await press(page, 'Settings');
      await write(page, { '#settings [data-not-kept]': '' });
    },
  },
  {
    name: 'Keys',
    root: '#keys',
    show: async (page) => {
      await press(page, 'Settings');
      await press(page, 'Keys');
      await page
        .locator('#keys')
        .getByRole('button', { name: /^Dodge/ })
        .click();
      await write(page, {
        '#keys [data-said]':
          'Of a mouse, only the left, middle and right buttons can be given. Press another, or Esc to keep Space.',
      });
      await page.evaluate(() => {
        document.querySelector('#keys [data-said]')?.toggleAttribute('data-refused', true);
      });
    },
  },
  {
    name: 'How to play',
    root: '#how',
    show: (page) => press(page, 'How to play'),
  },
  { name: 'Credits', root: '#credits', show: (page) => press(page, 'Credits') },
];

async function open(page: Page, screen: Screen, size: typeof FULL): Promise<void> {
  await page.setViewportSize(size);
  await page.addInitScript(
    (record) => {
      localStorage.setItem('mastema.record', record);
    },
    JSON.stringify([1, 2, 3, 4, 5, 6, 7, 8].map(run)),
  );
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Mastema' })).toBeVisible();
  await screen.show(page);
  await expect(page.locator(screen.root)).toBeVisible();
  await page.mouse.move(0, 0);
  await pictured(page);
}

/** Waits for the fonts and pictures of what is on screen: they come only as they are first shown. */
const pictured = (page: Page): Promise<void> =>
  page.evaluate(async () => {
    const urls = new Set<string>();
    for (const element of document.querySelectorAll('.leadlight, .leadlight *')) {
      if (!element.checkVisibility()) continue;
      for (const part of [undefined, '::before', '::after', '::-webkit-slider-thumb']) {
        const { backgroundImage, borderImageSource } = getComputedStyle(element, part);
        for (const [, url] of `${backgroundImage} ${borderImageSource}`.matchAll(/url\("(.+?)"\)/g))
          if (url) urls.add(url);
      }
    }
    const decoded = [...urls].map((url) => {
      const image = new Image();
      image.src = url;
      return image.decode();
    });
    await Promise.all([document.fonts.ready, ...decoded]);
    // Two frames: the first may have been begun without them.
    for (let i = 0; i < 2; i++) await new Promise((done) => requestAnimationFrame(done));
  });

/** The words that do not lie inside what frames them, and the boxes that hold more than they show. */
const cutOff = (page: Page, root: string): Promise<string[]> =>
  page.evaluate((selector) => {
    const screen = document.querySelector<HTMLElement>(selector);
    if (!screen) throw new Error(`There is no ${selector}`);
    const wrong = new Set<string>();
    const say = (element: Element, why: string): void => {
      const of = `${element.tagName.toLowerCase()} '${element.textContent.trim()}'`;
      wrong.add(`${of.slice(0, 60)}: ${why}`);
    };
    const texts = document.createTreeWalker(screen, NodeFilter.SHOW_TEXT);
    for (let text = texts.nextNode(); text; text = texts.nextNode()) {
      const holder = text.parentElement;
      if (!holder || !text.textContent?.trim()) continue;
      if (!holder.checkVisibility() || holder.closest('option')) continue;
      const range = document.createRange();
      range.selectNodeContents(text);
      // A button and a panel hold their words whole; the rest may be scrolled, but not sideways.
      const tight = holder.closest('button, label');
      const frame = tight ?? holder.closest('[data-scroll], ol, [data-saved], dialog, main');
      if (!frame) continue;
      const box = frame.getBoundingClientRect();
      for (const line of range.getClientRects()) {
        if (line.left < box.left - 1 || line.right > box.right + 1) say(holder, 'out of its side');
        // The letters of the fraktur may reach over their line.
        if (tight && (line.top < box.top - 3 || line.bottom > box.bottom + 3))
          say(holder, 'out above or below');
      }
    }
    for (const element of [screen, ...screen.querySelectorAll<HTMLElement>('*')]) {
      if (!element.checkVisibility() || element.clientWidth === 0) continue;
      const { overflowX, overflowY } = getComputedStyle(element);
      if (element.matches('button, p, li, span, b, h2, h3, dt, dd')) {
        if (element.scrollWidth > element.clientWidth + 1 && overflowX === 'visible')
          say(element, 'wider than its box');
      }
      // A dialog that does not fit has its own scroll bar, which no dialog here should need.
      const dialog = element.matches('dialog') && overflowY !== 'visible';
      if (dialog && element.scrollHeight > element.clientHeight + 1) say(element, 'does not fit');
    }
    if (screen.matches('dialog')) {
      const box = screen.getBoundingClientRect();
      if (box.left < 0 || box.top < 0 || box.right > innerWidth || box.bottom > innerHeight)
        say(screen, 'out of the window');
    }
    if (screen.scrollWidth > screen.clientWidth + 1) say(screen, 'scrolls sideways');
    return [...wrong];
  }, root);

/** The controls that cannot be brought into the window, or that something else covers. */
const outOfReach = (page: Page, root: string): Promise<string[]> =>
  page.evaluate((selector) => {
    const controls = document.querySelectorAll<HTMLElement>(
      `${selector} :is(button, select, input, a, ol, [data-scroll][tabindex])`,
    );
    return [...controls].flatMap((control) => {
      // A radio button is its label to the eye.
      const seen = control.matches('[type="radio"]') ? control.parentElement : control;
      if (!seen?.checkVisibility()) return [];
      seen.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      const box = seen.getBoundingClientRect();
      const x = Math.min(innerWidth - 1, box.left + box.width / 2);
      const y = Math.min(innerHeight - 1, box.top + Math.min(box.height / 2, innerHeight / 2));
      const front = document.elementFromPoint(x, y);
      if (seen === front || seen.contains(front)) return [];
      return [`${control.tagName.toLowerCase()} '${seen.textContent.trim().slice(0, 30)}'`];
    });
  }, root);

/** A line of text on the screen, in its colour. */
interface Line {
  readonly words: string;
  readonly colour: string;
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

/** The lines of text of a screen that show, cut to what of them shows. */
const linesOf = (page: Page, root: string): Promise<Line[]> =>
  page.evaluate((selector) => {
    const screen = document.querySelector<HTMLElement>(selector);
    if (!screen) throw new Error(`There is no ${selector}`);
    const lines: Line[] = [];
    const add = (holder: Element, words: string, box: DOMRect, colour: string): void => {
      let [left, top, right, bottom] = [box.left, box.top, box.right, box.bottom];
      for (let up = holder.parentElement; up; up = up.parentElement) {
        if (getComputedStyle(up).overflowY === 'visible') continue;
        const clip = up.getBoundingClientRect();
        [left, top] = [Math.max(left, clip.left), Math.max(top, clip.top)];
        [right, bottom] = [Math.min(right, clip.right), Math.min(bottom, clip.bottom)];
      }
      [right, bottom] = [Math.min(right, innerWidth), Math.min(bottom, innerHeight)];
      // A line that the edge of the window or of a list cuts through is not read yet.
      // Nor is a line of a colon alone, at the end of which a name wrapped.
      if (right - left < 12 || bottom - top < box.height * 0.8) return;
      lines.push({ words, colour, left, top, width: right - left, height: bottom - top });
    };
    const texts = document.createTreeWalker(screen, NodeFilter.SHOW_TEXT);
    for (let text = texts.nextNode(); text; text = texts.nextNode()) {
      const holder = text.parentElement;
      if (!holder || !text.textContent?.trim()) continue;
      if (!holder.checkVisibility() || holder.closest('option, select')) continue;
      const range = document.createRange();
      range.selectNodeContents(text);
      const { color } = getComputedStyle(holder);
      for (const box of range.getClientRects()) add(holder, text.textContent.trim(), box, color);
    }
    const field = screen.querySelector<HTMLInputElement>('input[type="text"]');
    if (field?.checkVisibility()) {
      const box = field.getBoundingClientRect();
      const inner = new DOMRect(box.x + 8, box.y + 8, box.width - 16, box.height - 16);
      add(field, field.placeholder, inner, getComputedStyle(field, '::placeholder').color);
    }
    return lines;
  }, root);

function luminance(r: number, g: number, b: number): number {
  const linear = (value: number): number => {
    const share = value / 255;
    return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}

const contrast = (one: number, other: number): number =>
  (Math.max(one, other) + 0.05) / (Math.min(one, other) + 0.05);

/** The window as it is, its words in this colour. */
async function takenIn(
  page: Page,
  colour: string,
): Promise<{ data: Buffer; width: number; channels: number }> {
  const style = await page.addStyleTag({
    content: `*, ::placeholder { color: ${colour} !important;
      text-decoration-color: transparent !important }`,
  });
  const picture = await page.screenshot({ caret: 'hide' });
  await style.evaluate((element: Element) => {
    element.remove();
  });
  const { data, info } = await sharp(picture).raw().toBuffer({ resolveWithObject: true });
  return { data, width: info.width, channels: info.channels };
}

/**
 * The contrast of each line against what lies behind its letters: the picture without words, where
 * two pictures with words in loud colours differ. Taken at the 2nd percentile of those pixels, for
 * the specks of the glass are smaller than a letter's stroke. A shadow of the text is behind it.
 */
async function contrastsOf(page: Page, root: string): Promise<[string, number][]> {
  const lines = await linesOf(page, root);
  const bare = await takenIn(page, 'transparent');
  const [pink, green] = [await takenIn(page, '#ff00ff'), await takenIn(page, '#00ff00')];
  return lines.map(({ words, colour, left, top, width, height }) => {
    const [r = 0, g = 0, b = 0] = (colour.match(/[\d.]+/g) ?? []).map(Number);
    const ink = luminance(r, g, b);
    const found: number[] = [];
    for (let y = Math.ceil(top); y < Math.floor(top + height); y++) {
      for (let x = Math.ceil(left); x < Math.floor(left + width); x++) {
        const at = (y * bare.width + x) * bare.channels;
        // A pixel well inside a letter follows the colour of the words.
        if (Math.abs((pink.data[at + 1] ?? 0) - (green.data[at + 1] ?? 0)) < 128) continue;
        const [red = 0, mid = 0, blue = 0] = bare.data.subarray(at, at + 3);
        found.push(contrast(ink, luminance(red, mid, blue)));
      }
    }
    found.sort((one, two) => one - two);
    // Words of which next to nothing shows cannot be read at all.
    return [words, found.length < 12 ? 1 : (found[Math.floor(found.length / 50)] ?? 1)];
  });
}

for (const screen of SCREENS) {
  test(`cuts off no word and hides no control of ${screen.name}`, async ({ page }) => {
    for (const size of [...SIZES, ...WIDE]) {
      await open(page, screen, size);
      const at = `at ${String(size.width)}x${String(size.height)}`;
      expect(await cutOff(page, screen.root), at).toEqual([]);
      expect(await outOfReach(page, screen.root), at).toEqual([]);
    }
  });

  test(`sets every text of ${screen.name} off from what is behind it`, async ({ page }) => {
    for (const size of SIZES) {
      await open(page, screen, size);
      const all = await contrastsOf(page, screen.root);
      expect(all.length).toBeGreaterThan(2);
      const faint = all.filter(([, ratio]) => ratio < 4.5);
      expect(faint, `at ${String(size.height)} lines`).toEqual([]);
    }
  });
}

test('shows the whole title at 1280x720, with a saved run too', async ({ page }) => {
  for (const screen of SCREENS.filter(({ root }) => root === '#title')) {
    await open(page, screen, FULL);
    const over = await page
      .locator('#title')
      .evaluate((title) => title.scrollHeight - title.clientHeight);
    expect(over, screen.name).toBe(0);
  }
});

test('lights the window of the chosen class, and no other', async ({ page }) => {
  await open(page, TITLE, FULL);
  const light = async (name: string): Promise<number> => {
    const box = await page.locator(`#title label:has([value="${name}"])`).boundingBox();
    if (!box) throw new Error(`There is no window of the ${name}`);
    const clip = { x: box.x + 10, y: box.y + 40, width: box.width - 20, height: 200 };
    const { channels } = await sharp(await page.screenshot({ clip })).stats();
    return channels.slice(0, 3).reduce((sum, { mean }) => sum + mean, 0) / 3;
  };
  expect(await light('warrior')).toBeGreaterThan(2 * (await light('rogue')));

  await page.getByText('Hunter', { exact: true }).click();
  await page.mouse.move(0, 0);

  expect(await light('hunter')).toBeGreaterThan(2 * (await light('warrior')));
});

test('fetches no picture of the bars', async ({ page }) => {
  const fetched: string[] = [];
  page.on('request', (request) => fetched.push(new URL(request.url()).pathname));
  await open(page, TITLE, FULL);
  await page.waitForLoadState('networkidle');
  // Vite names a file by its source and a hash. What the title shows is all that may come.
  const shown = /\/(warrior|rogue|hunter|rest|main|chosen|dialog)-[\w-]{8}\.webp$/;
  expect(fetched.filter((path) => path.endsWith('.webp') && !shown.test(path))).toEqual([]);
  // Nor inside the stylesheets, where a small picture would hide.
  const sheets = fetched.filter((path) => path.endsWith('.css'));
  expect(sheets.length).toBeGreaterThan(0);
  for (const sheet of sheets) {
    expect(await (await page.request.get(sheet)).text(), sheet).not.toContain('#vitals');
  }
});

test('frames each control under the forced colours of the system', async ({ page }) => {
  await page.emulateMedia({ forcedColors: 'active' });
  for (const screen of SCREENS) {
    await open(page, screen, FULL);
    const bare = await page.evaluate((root) => {
      const all = document.querySelectorAll<HTMLElement>(
        `${root}:is(dialog), ${root} :is(button:not(footer button), select, input[type="text"])`,
      );
      return [...all]
        .filter((element) => element.checkVisibility())
        .filter((element) => {
          const { borderImageSource, borderTopStyle, borderTopWidth, appearance } =
            getComputedStyle(element);
          if (appearance === 'auto') return false;
          return (
            borderImageSource !== 'none' || borderTopStyle !== 'solid' || borderTopWidth === '0px'
          );
        })
        .map((element) => `${element.tagName} ${element.textContent.trim().slice(0, 30)}`);
    }, screen.root);
    expect(bare, screen.name).toEqual([]);
    // The radio buttons and the checkbox show, for a lit window or a roundel may not.
    for (const control of await page
      .locator(`${screen.root} :is([type=radio], [type=checkbox])`)
      .all()) {
      await expect(control).toHaveCSS('opacity', '1');
      await expect(control).not.toHaveCSS('appearance', 'none');
    }
  }
  // A blurred window under the words is no help to who asked for plain colours.
  await open(page, TITLE, FULL);
  const floor = page.locator('#title .classes label:has(:checked)');
  expect(await floor.evaluate((label) => getComputedStyle(label, '::after').content)).toBe('none');
});

test('keeps both halves of the title in a window that is taller than wide', async ({ page }) => {
  // The narrowest that shows both.
  await open(page, TITLE, { width: 1101, height: 1400 });

  expect(await cutOff(page, '#title')).toEqual([]);
  expect(await outOfReach(page, '#title')).toEqual([]);
  const [left, right] = await Promise.all(
    ['.classes', 'h1'].map((part) => page.locator(`#title ${part}`).boundingBox()),
  );
  expect(right?.x).toBeGreaterThan((left?.x ?? 0) + (left?.width ?? 0));
});

test('leaves a button dim under the cursor that cannot be pressed', async ({ page }) => {
  await open(page, TITLE, FULL);
  const enter = page.getByRole('button', { name: 'Enter the dungeon' });
  const light = () => enter.evaluate((button) => getComputedStyle(button, '::before').filter);
  const pressable = await light();
  await enter.evaluate((button: HTMLButtonElement) => {
    button.disabled = true;
  });
  const dim = await light();
  expect(dim).not.toBe(pressable);

  await enter.hover({ force: true });

  expect(await light()).toBe(dim);
});

test('marks a list as one that opens', async ({ page }) => {
  await open(page, TITLE, FULL);
  await press(page, 'Settings');

  for (const list of await page.locator('#settings select').all())
    await expect(list).toHaveCSS('background-image', /^url\(/);
});

test('keeps the words apart from the glass under the cursor too', async ({ page }) => {
  await open(page, TITLE, FULL);
  for (const words of ['Enter the dungeon', 'How to play', 'Credits', 'Rogue']) {
    await page.locator('#title').getByText(words, { exact: true }).hover();
    await pictured(page);
    const [, ratio = 0] =
      (await contrastsOf(page, '#title')).find(([found]) => found === words) ?? [];
    expect(ratio, words).toBeGreaterThanOrEqual(4.5);
  }
});

test('rings the control that the keys are on', async ({ page }) => {
  await open(page, TITLE, FULL);
  const ringed: string[] = [];
  // Every stop of the title, in the order of the page.
  for (let i = 0; i < 9; i++) {
    await page.keyboard.press('Tab');
    ringed.push(
      await page.evaluate(() => {
        const at = document.activeElement;
        // A radio button is its label to the eye.
        const seen = at?.matches('[type="radio"]') ? at.parentElement : at;
        if (!seen) throw new Error('Nothing has the focus');
        const { outlineStyle, outlineColor } = getComputedStyle(seen);
        const name = at?.matches('input') ? at.getAttribute('name') : at?.textContent;
        return `${name?.trim() ?? ''}: ${outlineStyle} ${outlineColor}`;
      }),
    );
  }
  const ring = 'solid rgb(255, 243, 201)';
  expect(ringed).toEqual(
    [
      'class',
      'dungeon',
      'level',
      'Enter the dungeon',
      'Practice',
      'How to play',
      'Your runs',
      'Settings',
      'Credits',
    ].map((name) => `${name}: ${ring}`),
  );
});
