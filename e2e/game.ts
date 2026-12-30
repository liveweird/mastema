import type { JSHandle, Page } from '@playwright/test';

import type { DebugHook } from '../apps/game/src/debug-hook';
import type { Point } from '../packages/sim/src/index';

/** Where to look on the canvas, as fractions of its width and height. */
export interface Spot {
  readonly x: number;
  readonly y: number;
}

/** Opens the game and waits for its first frame, or, not paused, for the fight to begin. */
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

/** Where points of the world lie on the canvas, by the game's own reckoning. */
export function spotsOf(game: JSHandle<DebugHook>, points: readonly Point[]): Promise<Spot[]> {
  return game.evaluate(
    (hook, all) =>
      all.map(({ x, y, z }) => {
        const spot = hook.screenOf(x, y, z);
        if (!spot) throw new Error('It is behind the camera');
        return spot;
      }),
    points,
  );
}

/** How to read a picture. */
export interface Reading {
  /** The side of the square looked at, in pixels. */
  readonly side: number;
  /** In proportion to the light, from 0 to 1, and not to the numbers in the picture. */
  readonly linear: boolean;
}

const PLAIN: Reading = { side: 8, linear: false };

/** Mean brightness, from 0 to 255 unless `linear`, of a small square of a picture at each spot. */
export async function brightness(
  page: Page,
  picture: Buffer,
  spots: readonly Spot[],
  reading = PLAIN,
): Promise<number[]> {
  const colours = await coloursOf(page, picture, spots, reading);
  return colours.map(([red, green, blue]) => 0.2126 * red + 0.7152 * green + 0.0722 * blue);
}

/** Its mean colour, red, green and blue, by the same reading. */
export async function coloursOf(
  page: Page,
  picture: Buffer,
  spots: readonly Spot[],
  { side, linear }: Reading = PLAIN,
): Promise<[number, number, number][]> {
  const png = picture.toString('base64');
  return page.evaluate(
    async ({ png, spots, side, linear }) => {
      const image = new Image();
      image.src = `data:image/png;base64,${png}`;
      await image.decode();
      const copy = document.createElement('canvas');
      copy.width = image.width;
      copy.height = image.height;
      const context = copy.getContext('2d');
      if (!context) throw new Error('2D canvas is not available');
      context.drawImage(image, 0, 0);
      // The curve of an sRGB screen.
      const light = (value: number): number => {
        const share = value / 255;
        return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
      };
      const read = (value = 0): number => (linear ? light(value) : value);
      return spots.map((spot) => {
        const { data } = context.getImageData(
          Math.round(spot.x * image.width - side / 2),
          Math.round(spot.y * image.height - side / 2),
          side,
          side,
        );
        const mean = (channel: number): number => {
          let sum = 0;
          for (let i = channel; i < data.length; i += 4) sum += read(data[i]);
          return sum / (side * side);
        };
        return [mean(0), mean(1), mean(2)];
      });
    },
    { png, spots, side, linear },
  );
}
