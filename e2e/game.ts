import type { JSHandle, Page } from '@playwright/test';

import type { DebugHook } from '../apps/game/src/debug-hook';

/** Where to look on the canvas, as fractions of its width and height. */
export interface Spot {
  readonly x: number;
  readonly y: number;
}

/** Opens the game and waits for its first frame. */
export async function openGame(page: Page, query: string): Promise<JSHandle<DebugHook>> {
  await page.goto(`/?${query}`);
  await page.waitForFunction(() => window.__mastema !== undefined);
  const hook = await page.evaluateHandle(() => {
    if (!window.__mastema) throw new Error('The debug hook is missing');
    return window.__mastema;
  });
  await hook.evaluate((game) => game.ready);
  return hook;
}

/** Mean brightness, from 0 to 255, of a small square of a picture at each spot. */
export async function brightness(
  page: Page,
  picture: Buffer,
  spots: readonly Spot[],
): Promise<number[]> {
  const png = picture.toString('base64');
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
