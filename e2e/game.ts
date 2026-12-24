import type { JSHandle, Page } from '@playwright/test';

import type { DebugHook } from '../apps/game/src/debug-hook';
import { spotOf } from '../apps/game/src/input/aim';
import { CAMERA_FOV, type CameraView } from '../apps/game/src/render/camera';
import type { Point } from '../packages/sim/src/index';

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

/** Where a point of the world lies on the canvas, by the game's own reckoning. */
export function spotAt(view: CameraView, point: Point, aspect: number): Spot {
  const spot = { u: 0, v: 0 };
  if (!spotOf(view, CAMERA_FOV, aspect, point, spot)) throw new Error('It is behind the camera');
  return { x: spot.u, y: spot.v };
}

/** How to read a picture. */
export interface Reading {
  /** The side of the square looked at, in pixels. */
  readonly side: number;
  /** In proportion to the light, from 0 to 1, and not to the numbers in the picture. */
  readonly linear: boolean;
}

/** Mean brightness, from 0 to 255 unless `linear`, of a small square of a picture at each spot. */
export async function brightness(
  page: Page,
  picture: Buffer,
  spots: readonly Spot[],
  { side, linear }: Reading = { side: 8, linear: false },
): Promise<number[]> {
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
        let sum = 0;
        for (let i = 0; i < data.length; i += 4) {
          sum += 0.2126 * read(data[i]) + 0.7152 * read(data[i + 1]) + 0.0722 * read(data[i + 2]);
        }
        return sum / (side * side);
      });
    },
    { png, spots, side, linear },
  );
}
