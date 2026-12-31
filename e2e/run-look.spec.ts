// The look of the screens of a game (docs/design/ui.md): the pause menu and what opens over it, the
// camera's help, the hint, the end, the loading, the frame-time line, the sign that the sound is off,
// the screen of a crash and the panels of the model browser. No word is cut off, every control can be reached and stands out, and the
// forced colours of the system keep a frame round everything.
import { expect, type JSHandle, type Page } from '@playwright/test';
import sharp from 'sharp';

import type { DebugHook } from '../apps/game/src/debug-hook';
import { openGame, spotsOf } from './game';
import { contrastsOf, cutOff, outOfReach, pictured } from './look';
import { test } from './test';

// Where the words are judged against what is behind them, and where besides nothing may be cut off.
const SIZES = [
  { width: 640, height: 360 },
  { width: 1280, height: 720 },
];
const WIDE = [
  { width: 1280, height: 1024 },
  { width: 1920, height: 1080 },
  { width: 2560, height: 1080 },
];
const FULL = { width: 1280, height: 720 };

/** A picture that is cheap to draw: what is judged lies over it. */
const SMALL = 'width=160&height=90';
/** The colour of the ring round what the keys are on. */
const RING = 'solid rgb(255, 243, 201)';

/** As bright as a picture can be, which what lies over it has to stand out from. */
const overWhite = (page: Page) =>
  page.addStyleTag({ content: '#view { visibility: hidden } body { background: #fff }' });

/** Two frames of the browser, for a new size to be laid out. */
const laidOut = (page: Page): Promise<void> =>
  page.evaluate(
    () =>
      new Promise<void>((done) => {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            done();
          });
        });
      }),
  );

/** Nothing of `root` is cut off or out of reach at any size, and at the two small ones all is read. */
async function judge(page: Page, root: string): Promise<void> {
  for (const size of [...SIZES, ...WIDE]) {
    await page.setViewportSize(size);
    await page.mouse.move(0, 0);
    await pictured(page);
    const at = `${root} at ${String(size.width)}x${String(size.height)}`;
    expect(await cutOff(page, root), at).toEqual([]);
    expect(await outOfReach(page, root), at).toEqual([]);
    if (!SIZES.includes(size)) continue;
    const all = await contrastsOf(page, root);
    expect(all.length, at).toBeGreaterThan(0);
    expect(
      all.filter(([, ratio]) => ratio < 4.5),
      at,
    ).toEqual([]);
  }
  await page.setViewportSize(FULL);
}

/** The outline round what has the focus, and what it is. */
const ringed = (page: Page): Promise<string> =>
  page.evaluate(() => {
    const at = document.activeElement;
    if (!at) throw new Error('Nothing has the focus');
    const { outlineStyle, outlineColor } = getComputedStyle(at);
    return `${at.textContent.trim()}: ${outlineStyle} ${outlineColor}`;
  });

/** The buttons and dialogs of `root` without a plain frame: none, under forced colours. */
const unframed = (page: Page, root: string): Promise<string[]> =>
  page.evaluate((selector) => {
    const all = document.querySelectorAll<HTMLElement>(selector);
    if (all.length === 0) throw new Error(`There is no ${selector}`);
    return [...all]
      .filter((element) => element.checkVisibility())
      .filter((element) => {
        const { borderImageSource, borderTopStyle, borderTopWidth } = getComputedStyle(element);
        return (
          borderImageSource !== 'none' || borderTopStyle !== 'solid' || borderTopWidth === '0px'
        );
      })
      .map((element) => `${element.tagName} ${element.textContent.trim().slice(0, 30)}`);
  }, root);

/** A game that runs, halted by its key: the pause menu. */
async function paused(page: Page): Promise<void> {
  await page.setViewportSize(FULL);
  await openGame(page, `dungeon=1&${SMALL}`);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Paused' })).toBeVisible();
  await overWhite(page);
}

test('the pause menu: every word and button, its ring and its frame', async ({ page }) => {
  test.slow();
  await paused(page);
  // What it says at the worst, too.
  await page.evaluate(() => {
    document.querySelector<HTMLElement>('#halt [data-not-saved]')?.removeAttribute('hidden');
  });
  await judge(page, '#halt');

  await page.getByRole('button', { name: 'Resume' }).focus();
  const stops = [
    'Resume',
    'How to play',
    'Settings',
    'Camera',
    'Full screen',
    'This dungeon again',
    'To the title',
  ];
  const rings: string[] = [];
  for (const [index] of stops.entries()) {
    if (index > 0) await page.keyboard.press('Tab');
    rings.push(await ringed(page));
  }
  expect(rings).toEqual(stops.map((name) => `${name}: ${RING}`));

  await page.emulateMedia({ forcedColors: 'active' });
  expect(await unframed(page, '#halt, #halt button')).toEqual([]);
});

test('what opens over the pause menu: settings, How to play and the camera', async ({ page }) => {
  test.slow();
  await paused(page);
  for (const [button, root] of [
    ['Settings', '#settings'],
    ['How to play', '#how'],
  ] as const) {
    await page.getByRole('button', { name: button, exact: true }).click();
    await expect(page.locator(root)).toBeVisible();
    await judge(page, root);
    await page.keyboard.press('Escape');
    await expect(page.locator(root)).toBeHidden();
  }

  await page.getByRole('button', { name: 'Camera' }).click();
  const camera = page.getByRole('dialog', { name: 'Camera' });
  await expect(camera).toBeVisible();
  await judge(page, '#camera');
  await page.getByRole('button', { name: 'Back' }).focus();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Tab');
  expect(await ringed(page)).toBe(`Back: ${RING}`);
  await page.emulateMedia({ forcedColors: 'active' });
  expect(await unframed(page, '#camera p, #camera button')).toEqual([]);
});

test('the line that brings the interface back', async ({ page }) => {
  test.slow();
  await paused(page);

  await page.keyboard.press('KeyU');

  const hint = page.locator('#hint');
  await expect(hint).toHaveText('U brings the interface back');
  // It goes by itself: held where it begins.
  await page.evaluate(() => {
    for (const fading of document.getAnimations()) {
      fading.pause();
      fading.currentTime = 0;
    }
  });
  await judge(page, '#hint');
  await page.emulateMedia({ forcedColors: 'active' });
  expect(await unframed(page, '#hint')).toEqual([]);
});

/** What the end screen says at its longest, for each way that a run ends. */
const ENDS = {
  defeat: ['You have died', 'The dark keeps what it takes.'],
  escape: ['You are out', 'The dark lets you go, this once.'],
  victory: ['Victory', 'Nothing else moves here.'],
} as const;

const shows = (page: Page, outcome: keyof typeof ENDS): Promise<void> =>
  page.evaluate(
    ({ outcome, words: [title, tale] }) => {
      const end = document.querySelector<HTMLElement>('#end');
      if (!end) throw new Error('There is no end screen');
      end.hidden = false;
      end.dataset.outcome = outcome;
      const lines = {
        h2: title,
        '[data-tale]': tale,
        '[data-treasure]': 'Treasure 3 of 3, worth 9999',
        '[data-tally]': 'Wins 999 · Deaths 999',
        '[data-seed]': 'Dungeon 4294967295 · Hard',
        '[data-refused]': 'No new fight could be built from the numbers of the panel.',
        '[data-restart="same"] span': 'This dungeon again',
        '[data-restart="new"] span': 'Another dungeon',
      };
      for (const [selector, text] of Object.entries(lines)) {
        const found = end.querySelector(selector);
        if (found) found.textContent = text;
      }
    },
    { outcome, words: ENDS[outcome] },
  );

test('the end of a run: every word and button, its ring and its frame', async ({ page }) => {
  test.slow();
  await page.setViewportSize(FULL);
  await openGame(page, `dungeon=1&paused=1&hud=1&${SMALL}`);
  await overWhite(page);
  for (const outcome of Object.keys(ENDS) as (keyof typeof ENDS)[]) {
    await shows(page, outcome);
    await expect(page.locator('#end h2')).toHaveCSS(
      'background-image',
      new RegExp(`${outcome === 'defeat' ? 'death' : outcome}[^/]*webp`),
    );
    await judge(page, '#end');
  }

  await page.locator('#end [data-restart="same"]').focus();
  await page.keyboard.press('Shift+Tab');
  const rings: string[] = [];
  for (let i = 0; i < 3; i++) {
    await page.keyboard.press('Tab');
    rings.push(await ringed(page));
  }
  expect(rings).toEqual(
    ['This dungeon againR', 'Another dungeonN', 'To the title'].map((name) => `${name}: ${RING}`),
  );

  await page.emulateMedia({ forcedColors: 'active' });
  expect(await unframed(page, '#end button')).toEqual([]);
});

test('the frame-time line, at its longest', async ({ page }) => {
  await page.setViewportSize(FULL);
  await openGame(page, `dungeon=1&paused=1&${SMALL}`);
  await overWhite(page);
  await page.evaluate(() => {
    const line = document.querySelector<HTMLElement>('#readout');
    if (!line) throw new Error('There is no readout');
    line.hidden = false;
    line.textContent =
      'tick 360000 | 100.0 ms a frame, 1000.0 the longest | 100.0 ms of work, 1000.0 the longest, 100.0 the longest tick | 1000 draws';
  });
  await judge(page, '#readout');
  // It must not jump as its figures change.
  const wide = await page.locator('#readout').evaluate((line) =>
    ['tick 111', 'tick 000'].map((text) => {
      line.textContent = text;
      return line.getBoundingClientRect().width;
    }),
  );
  expect(wide[0]).toBeCloseTo(wide[1] ?? 0, 1);
  await page.emulateMedia({ forcedColors: 'active' });
  expect(await unframed(page, '#readout')).toEqual([]);
});

test('a head says how the run ended', async ({ page }) => {
  const game: JSHandle<DebugHook> = await openGame(
    page,
    `fight=warband&seed=1&paused=1&hud=1&${SMALL}`,
  );
  // He stands still until they have killed him.
  await game.evaluate(async (hook) => {
    while (!hook.state().characters[0]?.dead) {
      if (hook.tick > 60 * 180) throw new Error('He does not die');
      await hook.run(hook.tick + 30);
    }
    await hook.frame(hook.tick + 90);
  });

  await expect(page.getByRole('dialog', { name: 'You have died' })).toBeVisible();
  await expect(page.locator('#end')).toHaveAttribute('data-outcome', 'defeat');
  // He lies in the middle of the picture, and the screen ends above him.
  const box = await page.locator('#end').boundingBox();
  const high = page.viewportSize()?.height ?? 0;
  expect((box?.y ?? 0) + (box?.height ?? high)).toBeLessThan(high * 0.45);
});

test('the loading: what it says, and a bar that lights whole panes', async ({ page }) => {
  // The figures never arrive, so the loading stays at their step.
  await page.route(
    (url) => /warrior.*\.glb$/.test(url.pathname),
    () => undefined,
  );
  await page.setViewportSize(FULL);
  await page.goto(`/?dungeon=1&${SMALL}`);
  await expect(page.getByRole('status')).toHaveText('Bringing in the figures', { timeout: 60_000 });
  await overWhite(page);
  // Not `networkidle`: the request for a figure is never answered.
  await pictured(page);

  const bar = page.getByRole('progressbar', { name: 'Loading' });
  const share = await bar.evaluate((progress: HTMLProgressElement) => progress.value);
  const lit = Math.floor(share * 30);
  expect(lit).toBeGreaterThan(0);
  const { data, info } = await sharp(await bar.screenshot())
    .greyscale()
    .raw()
    .toBuffer({ resolveWithObject: true });
  // How bright the middle of each pane is.
  const panes = Array.from({ length: 30 }, (_, pane) => {
    const x = Math.floor(((pane + 0.5) / 30) * info.width);
    let sum = 0;
    for (let y = 3; y < info.height - 3; y++)
      sum += data[(y * info.width + x) * info.channels] ?? 0;
    return sum / (info.height - 6);
  });
  expect(panes.filter((brightness) => brightness > 80)).toHaveLength(lit);
  expect(panes.slice(0, lit).every((brightness) => brightness > 80)).toBe(true);
});

/** The loading as a saved run shows it, over the title, which fetches no game. */
async function loadingOf(page: Page): Promise<void> {
  await page.setViewportSize(FULL);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Mastema' })).toBeVisible();
  await overWhite(page);
  await page.evaluate(() => {
    const title = document.querySelector<HTMLElement>('#title');
    const loading = document.querySelector<HTMLElement>('#loading');
    const line = loading?.querySelector('p');
    const bar = loading?.querySelector('progress');
    if (!title || !loading || !line || !bar) throw new Error('The page lacks its loading');
    title.hidden = true;
    loading.hidden = false;
    line.textContent = 'Starting the graphics and the physics';
    bar.hidden = false;
    bar.value = 0.5;
    bar.style.setProperty('--lit', '0.5');
  });
}

test('the loading stands out and keeps its frame', async ({ page }) => {
  await loadingOf(page);
  await judge(page, '#loading');
  await page.emulateMedia({ forcedColors: 'active' });
  expect(await unframed(page, '#loading, #loading progress')).toEqual([]);
  // Half done, it is half filled: its left and its right are not alike.
  const picture = sharp(await page.locator('#loading progress').screenshot());
  const { width, height } = await picture.metadata();
  const light = async (share: number): Promise<number> => {
    const at = { left: Math.floor(width * share), top: 4, width: 8, height: height - 8 };
    const { channels } = await sharp(await picture.clone().extract(at).toBuffer()).stats();
    return channels[0]?.mean ?? 0;
  };
  expect(Math.abs((await light(0.25)) - (await light(0.75)))).toBeGreaterThan(100);
});

test('says that the sound is off, only while the game runs by itself', async ({ page }) => {
  test.slow();
  await openGame(page, `dungeon=1&${SMALL}`);
  const sign = page.getByRole('img', { name: 'Sound is off' });
  await expect(sign).toBeHidden();

  const said = page.locator('#said');
  await expect(said).toBeEmpty();
  await page.keyboard.press('KeyM');
  await expect(sign).toBeVisible();
  await expect(said).toHaveText('Sound is off');
  // Apart from the bars, and in the picture.
  const [box, bars] = [await sign.boundingBox(), await page.locator('#vitals').boundingBox()];
  if (!box || !bars) throw new Error('The sign or the bars have no place');
  expect(box.y + box.height).toBeLessThan(bars.y / 2);
  expect(box.width).toBeGreaterThan(12);

  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Paused' })).toBeVisible();
  await expect(sign).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(sign).toBeVisible();

  await page.keyboard.press('KeyU');
  await expect(sign).toBeHidden();
  await page.keyboard.press('KeyU');
  await expect(sign).toBeVisible();

  await page.keyboard.press('KeyM');
  await expect(sign).toBeHidden();
  await expect(said).toHaveText('Sound is on');
});

test('puts no sign of the sound into the picture of a paused page', async ({ page }) => {
  await openGame(page, `dungeon=1&paused=1&hud=1&${SMALL}`);

  await page.keyboard.press('KeyM');

  await expect(page.getByRole('img', { name: 'Sound is off' })).toBeHidden();
});

/** The screen of a crash at its longest, over the title, for its words and buttons alone. */
async function crashOf(page: Page): Promise<void> {
  await page.setViewportSize(FULL);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Mastema' })).toBeVisible();
  await page.evaluate(() => {
    const crash = document.querySelector<HTMLDialogElement>('#crash');
    if (!crash) throw new Error('There is no screen of a crash');
    const write = (selector: string, text: string): void => {
      const found = crash.querySelector(selector);
      if (found) found.textContent = text;
    };
    write(
      '[data-message]',
      "TypeError: Cannot read properties of undefined (reading 'characters') while the room was built from its pieces",
    );
    write(
      '[data-where]',
      'Version v0.3.0-alpha.1 · Warrior · Dungeon 4294967295 · Hard · tick 360000',
    );
    crash.showModal();
  });
}

test('the screen of a crash: every word and button, its ring and its frame', async ({ page }) => {
  await crashOf(page);
  await judge(page, '#crash');

  await page.getByRole('button', { name: 'Reload' }).focus();
  const rings = [await ringed(page)];
  for (let i = 0; i < 2; i++) {
    await page.keyboard.press('Tab');
    rings.push(await ringed(page));
  }
  expect(rings).toEqual(
    ['Reload', 'To the title', 'Save a report'].map((name) => `${name}: ${RING}`),
  );

  await page.emulateMedia({ forcedColors: 'active' });
  expect(await unframed(page, '#crash, #crash button')).toEqual([]);
});

test('the screen of a crash reads well without its pictures and fonts', async ({ page }) => {
  await crashOf(page);
  await page.addStyleTag({
    content: `#crash, #crash *, #crash *::before { border-image: none !important;
      background-image: none !important; font-family: serif !important }`,
  });
  for (const size of SIZES) {
    await page.setViewportSize(size);
    await laidOut(page);
    const all = await contrastsOf(page, '#crash');
    expect(all.filter(([, ratio]) => ratio < 4.5)).toEqual([]);
  }
});

test('the model browser: every word and control, its rings and its frames', async ({ page }) => {
  test.slow();
  await page.setViewportSize(FULL);
  // The Warrior has the most acts, and the lamp's colour and values are to be read too.
  await openGame(page, `models=warrior&lamp=30,2,ffffff,100&paused=1&hud=1&${SMALL}`);
  const panels = page.locator('#models');
  await expect(panels).toBeVisible();
  await overWhite(page);
  await judge(page, '#models');

  await expect(page.getByRole('link', { name: 'Warrior', exact: true })).toBeFocused();
  const rings = [await ringed(page)];
  await page.keyboard.press('Tab');
  rings.push(await ringed(page));
  await page.getByRole('button', { name: 'To the title' }).focus();
  await page.keyboard.press('Tab');
  // The picture, which the walking keys turn.
  rings.push(await ringed(page));
  expect(rings).toEqual(['Warrior', 'Rogue', ''].map((name) => `${name}: ${RING}`));
  const game = await page.evaluateHandle(() => window.__mastema as DebugHook);
  const beside = () => spotsOf(game, [{ x: 1, y: 0, z: 0 }]);
  const still = await beside();
  await page.keyboard.press('KeyD');
  expect(await beside()).not.toEqual(still);

  await page.emulateMedia({ forcedColors: 'active' });
  expect(await unframed(page, '#models :is(nav, section, button, select)')).toEqual([]);
});

/** Every request from here on, each as its path or, of a data URL, not at all. */
function watched(page: Page): string[] {
  const asked: string[] = [];
  page.on('request', (request) => {
    if (!request.url().startsWith('data:')) asked.push(new URL(request.url()).pathname);
  });
  return asked;
}

/** Breaks the game, and goes over every button of the screen that follows. */
async function crashes(page: Page, game: JSHandle<DebugHook>): Promise<void> {
  await game.evaluate((hook) => hook.play([{ kind: 'drop', character: 99 }]));
  await expect(page.getByRole('dialog', { name: 'The game has failed' })).toBeVisible();
  for (const name of ['Reload', 'To the title', 'Save a report']) {
    await page.getByRole('button', { name }).hover();
    await page.getByRole('button', { name }).focus();
    await laidOut(page);
  }
}

test.describe('a crash in a run', () => {
  // A tick that throws, on purpose, and a font that does not come.
  test.use({ expectedErrors: /There is no character 99|Failed to load resource/ });

  test('fetches nothing, and writes with the font that came', async ({ page }) => {
    const game = await openGame(page, `room=torch-room&${SMALL}`);
    await page.waitForLoadState('networkidle');
    await page.evaluate(() => document.fonts.ready);
    const asked = watched(page);

    await crashes(page, game);

    expect(asked).toEqual([]);
    await expect(page.locator('#crash')).toHaveCSS('font-family', /^Texturina/);
  });

  test('fetches nothing where the font never came', async ({ page }) => {
    await page.route(
      (url) => url.pathname.endsWith('.woff2'),
      (route) => route.abort(),
    );
    const game = await openGame(page, `room=torch-room&${SMALL}`);
    await page.waitForLoadState('networkidle');
    const asked = watched(page);

    await crashes(page, game);

    expect(asked).toEqual([]);
    await expect(page.locator('#crash')).toHaveCSS('font-family', /^Georgia/);
  });
});
