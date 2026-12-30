import { test as base, expect, type Page } from '@playwright/test';

import { brightness, openGame } from './game';
import { test } from './test';

const PRACTICE = 'room=practice&width=640&height=360&paused=1&seed=1';

/** Everything that the page asks for from now on. */
function requestsOf(page: Page): string[] {
  const urls: string[] = [];
  page.on('request', (request) => urls.push(request.url()));
  return urls;
}

const modelsIn = (urls: readonly string[]): string[] =>
  urls.flatMap((url) => /([a-z-]+)[^/]*\.glb$/.exec(new URL(url).pathname)?.[1] ?? []).sort();

/** Those but the flasks, the phials and the axe that lie in the practice room. */
const charactersIn = (urls: readonly string[]): string[] =>
  modelsIn(urls).filter((name) => !/^(flask|phial|axe)/.test(name));

/** The picture of the Warrior in the middle of a Cleave. */
async function cleave(page: Page, query: string): Promise<Buffer> {
  const game = await openGame(page, query);
  await game.evaluate(async (hook) => {
    await hook.play([{ kind: 'use', character: 0, skill: 'cleave' }]);
    await hook.frame(28);
  });
  return page.locator('canvas').screenshot();
}

test('draws the characters with models of its own, the same way from run to run', async ({
  page,
}) => {
  const urls = requestsOf(page);
  const first = await cleave(page, PRACTICE);

  expect(charactersIn(urls)).toEqual([
    expect.stringMatching(/^goblin-skirmisher/),
    expect.stringMatching(/^warrior/),
  ]);
  // What the test of the empty room looks for is really there in this one.
  expect(urls.filter((url) => url.includes('meshopt'))).toHaveLength(1);
  const own = new URL(page.url()).origin;
  const others = urls.filter((url) => /^https?:/.test(url) && new URL(url).origin !== own);
  expect(others).toEqual([]);

  expect((await cleave(page, PRACTICE)).equals(first)).toBe(true);
});

// The five side by side: told apart by their outlines first, then by their colours.
test('draws a figure of its own for each kind of character', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const urls = requestsOf(page);
  // `off=noticed`: the skirmisher has seen him, and the picture is of the figures alone.
  const query = 'fight=line-up&width=1280&height=720&paused=1&seed=1&off=noticed';
  const game = await openGame(page, query);
  // By now the view shows all whom he sees, and no brain has yet recalled anything to act on.
  await game.evaluate((hook) => hook.frame(12));

  expect(modelsIn(urls)).toHaveLength(5);
  const clip = { x: 500, y: 210, width: 780, height: 320 };
  await expect(page).toHaveScreenshot('models.png', { clip });
});

// He starts in the dark, where the floor beside him is black.
test('shows the Warrior by his own faint glow in the dark', async ({ page }) => {
  const game = await openGame(page, 'room=duel&width=640&height=360&paused=1&seed=1');
  await game.evaluate((hook) => hook.frame(1));

  const picture = await page.locator('canvas').screenshot();
  const [helmet = 0, mantle = 0, floor = 255] = await brightness(page, picture, [
    { x: 0.5, y: 0.4 },
    { x: 0.494, y: 0.461 },
    { x: 0.56, y: 0.475 },
  ]);
  expect(floor).toBeLessThan(5);
  expect(helmet).toBeGreaterThan(floor + 12);
  expect(mantle).toBeGreaterThan(floor + 3);
});

test('draws shapes when the URL asks for them, and loads no model of theirs', async ({ page }) => {
  const urls = requestsOf(page);
  const shapes = await cleave(page, `${PRACTICE}&figures=shapes`);

  expect(charactersIn(urls)).toEqual([]);
  expect((await cleave(page, PRACTICE)).equals(shapes)).toBe(false);
});

test('asks for no model and no decoder in a room without characters', async ({ page }) => {
  const urls = requestsOf(page);
  await openGame(page, 'room=torch-room&width=320&height=180&paused=1&seed=1');

  expect(modelsIn(urls)).toEqual([]);
  expect(urls.filter((url) => url.includes('meshopt'))).toEqual([]);
});

// Without the fixture: these expect the page to report an error. The room has no other model, whose
// own error could come first.
for (const [what, answer] of [
  ['is missing', { status: 404, body: '' }],
  ['is no model', { status: 200, body: 'not a model' }],
  ['is broken off', { status: 200, body: `glTF${'x'.repeat(40)}` }],
] as const) {
  base(`tells the player when a model ${what}`, async ({ page }) => {
    await page.route('**/*.glb', (route) => route.fulfill(answer));
    await page.goto('/?room=duel&width=320&height=180');
    await expect(page.getByRole('alert')).toHaveText('Mastema could not load its characters');
  });
}

base('tells the player when the decoder of the models is missing', async ({ page }) => {
  await page.route('**/*meshopt*', (route) => route.fulfill({ status: 404, body: '' }));
  await page.goto('/?room=duel&width=320&height=180');
  await expect(page.getByRole('alert')).toHaveText('Mastema could not load its characters');
});
