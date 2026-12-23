import { test as base, expect, type Page } from '@playwright/test';

/** Where to look on the canvas, as fractions of its width and height. */
interface Spot {
  readonly x: number;
  readonly y: number;
}

// The floor next to the flame reads about 140, the floor where the two far walls meet about 2.
const BESIDE_THE_FLAME: Spot = { x: 0.56, y: 0.64 };
const FAR_CORNER: Spot = { x: 0.445, y: 0.24 };

/** Every test fails on a console error or an uncaught error in the page. */
const test = base.extend<{ noPageErrors: undefined }>({
  noPageErrors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on('console', (message) => {
        if (message.type() === 'error') errors.push(message.text());
      });
      page.on('pageerror', (error) => errors.push(error.message));
      await use(undefined);
      expect(errors).toEqual([]);
    },
    { auto: true },
  ],
});

/** Mean brightness, from 0 to 255, of a small square of the canvas at each spot. */
async function brightness(page: Page, spots: readonly Spot[]): Promise<number[]> {
  const png = (await page.locator('canvas').screenshot()).toString('base64');
  return page.evaluate(
    async ({ png, spots }) => {
      const image = new Image();
      image.src = `data:image/png;base64,${png}`;
      await image.decode();
      const copy = document.createElement('canvas');
      copy.width = image.width;
      copy.height = image.height;
      const context = copy.getContext('2d');
      if (!context) throw new Error('2D canvas is not available');
      context.drawImage(image, 0, 0);
      const side = 8;
      return spots.map((spot) => {
        const { data } = context.getImageData(
          Math.round(spot.x * image.width - side / 2),
          Math.round(spot.y * image.height - side / 2),
          side,
          side,
        );
        let sum = 0;
        for (let i = 0; i < data.length; i += 4) {
          sum +=
            0.2126 * (data[i] ?? 0) + 0.7152 * (data[i + 1] ?? 0) + 0.0722 * (data[i + 2] ?? 0);
        }
        return sum / (side * side);
      });
    },
    { png, spots },
  );
}

test('boots a room lit by one flame on WebGPU', async ({ page }) => {
  await page.goto('/?width=640&height=360&paused=1');
  await page.waitForFunction(() => window.__mastema !== undefined);

  const run = await page.evaluate(async () => {
    const hook = window.__mastema;
    if (!hook) throw new Error('The debug hook is missing');
    const firstFrameMs = await hook.ready;
    const frames = 10;
    const start = performance.now();
    for (let tick = 1; tick <= frames; tick++) await hook.frame(tick);
    const msPerFrame = (performance.now() - start) / frames;
    const adapter = await navigator.gpu.requestAdapter();
    return {
      backend: hook.backend,
      adapter: adapter
        ? `${adapter.info.vendor} ${adapter.info.architecture} (${adapter.info.description})`
        : 'none',
      firstFrameMs,
      msPerFrame,
    };
  });
  // Recorded in docs/adr/0003, from this line in the logs of each machine.
  console.log(
    `adapter: ${run.adapter}; first frame: ${run.firstFrameMs.toFixed(0)} ms; ` +
      `per frame: ${run.msPerFrame.toFixed(0)} ms`,
  );
  expect(run.backend).toBe('webgpu');

  const [besideTheFlame, farCorner] = await brightness(page, [BESIDE_THE_FLAME, FAR_CORNER]);
  expect(besideTheFlame).toBeGreaterThan(60);
  expect(farCorner).toBeLessThan(8);
});

test('draws only the frames it is asked for while paused', async ({ page }) => {
  await page.goto('/?width=320&height=180&paused=1');
  await page.waitForFunction(() => window.__mastema !== undefined);

  const drawn = await page.evaluate(async () => {
    const hook = window.__mastema;
    if (!hook) throw new Error('The debug hook is missing');
    await hook.ready;
    const first = hook.framesDrawn();
    for (let i = 0; i < 5; i++) await new Promise(requestAnimationFrame);
    const idle = hook.framesDrawn();
    await hook.frame(1);
    return { first, idle, asked: hook.framesDrawn() };
  });

  expect(drawn).toEqual({ first: 1, idle: 1, asked: 2 });
});

test('keeps drawing when it is not paused', async ({ page }) => {
  await page.goto('/?width=320&height=180');
  await page.waitForFunction(() => (window.__mastema?.framesDrawn() ?? 0) >= 3);
});

// Without the fixture above: this one expects the page to report an error.
base('tells the player when the browser has no WebGPU', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'gpu', { value: undefined });
  });
  await page.goto('/?width=320&height=180');
  await expect(page.getByRole('alert')).toHaveText('Mastema needs WebGPU: use a current Chrome');
});
