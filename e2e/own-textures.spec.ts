// A character whose file brings textures of its own (docs/design/asset-brief.md). There is none yet,
// so the knight stands in: his file with three plain textures in place of the palette, as somebody
// would hand it in, and then built by `tools/assets/delivered.mjs`.
import { expect, type Page } from '@playwright/test';

import { deliveredCharacter } from '../tools/assets/delivered.mjs';
import { standIn } from '../tests/stand-in';
import { createIO } from '../tools/assets/gltf.mjs';
import { countBuilds } from './builds';
import { openGame } from './game';
import { test } from './test';

const QUERY = 'room=practice&width=640&height=360&paused=1&seed=1&off=soft';
/** How many pixels of the picture are plainly violet, which nothing in the game is. */
const violet = (page: Page, picture: Buffer): Promise<number> =>
  page.evaluate(async (png) => {
    const image = new Image();
    image.src = `data:image/png;base64,${png}`;
    await image.decode();
    const context = new OffscreenCanvas(image.width, image.height).getContext('2d');
    if (!context) throw new Error('2D canvas is not available');
    context.drawImage(image, 0, 0);
    const { data } = context.getImageData(0, 0, image.width, image.height);
    let count = 0;
    for (let i = 0; i < data.length; i += 4) {
      const [r = 0, g = 0, b = 0] = data.subarray(i, i + 3);
      if (Math.min(r, b) > 30 && Math.min(r, b) > 2 * g) count += 1;
    }
    return count;
  }, picture.toString('base64'));

test('draws a character in the textures that its file brings, all built before the run', async ({
  page,
}, info) => {
  await countBuilds(page);
  const swing = async (): Promise<{ picture: Buffer; late: number }> => {
    const game = await openGame(page, QUERY);
    const late = await game.evaluate(async (hook) => {
      const readyAt = await hook.ready;
      await hook.play([{ kind: 'use', character: 0, skill: 'cleave' }]);
      await hook.frame(28);
      return window.__builds?.filter(({ at }) => at > readyAt).length ?? -1;
    });
    return { picture: await page.locator('canvas').screenshot(), late };
  };

  const painted = await swing();
  expect(await violet(page, painted.picture)).toBe(0);

  const io = await createIO();
  const file = await standIn({ colour: [200, 40, 220] });
  const clips = (await io.readBinary(file)).getRoot().listAnimations();
  const named = new Set(clips.map((clip) => clip.getName()));
  const body = await deliveredCharacter(io, file, named);
  await page.route(/knight[^/]*\.glb/, (route) =>
    route.fulfill({ body, contentType: 'model/gltf-binary' }),
  );
  const brought = await swing();
  await info.attach('own-textures', { body: brought.picture, contentType: 'image/png' });

  expect(await violet(page, brought.picture)).toBeGreaterThan(300);
  expect(brought.late).toBe(0);
});
