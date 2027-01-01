// `make gallery`: every named shot drawn at 1280x720 into reports/gallery/, with one page that shows
// them all and their numbers in stats.json (docs/milestones/m2.md, decision 29). It judges nothing,
// and it is no part of `make check`.
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import sharp from 'sharp';

import { SHOTS } from '../../apps/game/src/debug/shots';
import { openGame } from '../game';
import { test } from '../test';
import { type GalleryShot, pageOf, statsOf } from './stats';

const WIDTH = 1280;
const HEIGHT = 720;
const INTO = resolve(import.meta.dirname, '../../reports/gallery');

test('draws every shot into reports/gallery', async ({ page }) => {
  await rm(INTO, { recursive: true, force: true });
  await mkdir(INTO, { recursive: true });
  const shots: GalleryShot[] = [];
  for (const [name, shot] of Object.entries(SHOTS)) {
    await test.step(name, async () => {
      const game = await openGame(
        page,
        `shot=${name}&width=${String(WIDTH)}&height=${String(HEIGHT)}`,
      );
      // The same tick once more: the first frame may have been drawn before everything was ready.
      await game.evaluate((hook, tick) => hook.frame(tick), shot.tick);
      const spots = await game.evaluate(
        (hook, places) =>
          places.map(({ name, x, y, z }) => {
            const spot = hook.screenOf(x, y, z);
            return { name, x: spot?.x ?? -1, y: spot?.y ?? -1 };
          }),
        shot.places,
      );
      const picture = await page
        .locator('#view')
        .screenshot({ path: resolve(INTO, `${name}.png`) });
      const { data, info } = await sharp(picture)
        .removeAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });
      shots.push({
        name,
        room: shot.room ?? shot.fight ?? `of dungeon ${String(shot.dungeon)}`,
        seed: shot.seed,
        tick: shot.tick,
        off: shot.off ?? [],
        ...statsOf({ data, width: info.width, height: info.height }, spots),
      });
    });
  }
  await writeFile(resolve(INTO, 'stats.json'), `${JSON.stringify({ shots }, null, 2)}\n`);
  await writeFile(resolve(INTO, 'index.html'), pageOf(shots));
});
