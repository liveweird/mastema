// How a screen of the interface is judged by its look: no word is cut off, every control can be
// reached, and every text stands out from what lies behind it (e2e/*-look.spec.ts).
import type { Page } from '@playwright/test';
import sharp from 'sharp';

/** Waits for the fonts and pictures of what is on screen: they come only as they are first shown. */
export const pictured = (page: Page): Promise<void> =>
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
export const cutOff = (page: Page, root: string): Promise<string[]> =>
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
      const frame =
        tight ??
        holder.closest(
          '[data-scroll], ol, [data-saved], dialog, [role="dialog"], main, #loading, #hint, #readout',
        );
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
    // The title scrolls; all else lies over the window and has to be inside it.
    if (screen.tagName !== 'MAIN') {
      const box = screen.getBoundingClientRect();
      if (box.left < 0 || box.top < 0 || box.right > innerWidth || box.bottom > innerHeight)
        say(screen, 'out of the window');
    }
    if (screen.scrollWidth > screen.clientWidth + 1) say(screen, 'scrolls sideways');
    return [...wrong];
  }, root);

/** The controls that cannot be brought into the window, or that something else covers. */
export const outOfReach = (page: Page, root: string): Promise<string[]> =>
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
export async function contrastsOf(page: Page, root: string): Promise<[string, number][]> {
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
