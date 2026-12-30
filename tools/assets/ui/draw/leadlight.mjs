// Draws the pictures of "Leadlight": node leadlight.mjs [part of a name]
import { mkdir, writeFile } from 'node:fs/promises';

import { BARS } from './bars.mjs';
import { CRACK } from './crack.mjs';
import { EFFECTS } from './effects.mjs';
import { ENDS } from './ends.mjs';
import { FRAMES } from './frames.mjs';
import { glass } from './glass.mjs';
import { AMMUNITION, ITEMS } from './items.mjs';
import { png, stretchable } from './raster.mjs';
import { SKILLS } from './skills.mjs';
import { TITLE } from './title.mjs';

const OUT = new URL('../art/', import.meta.url).pathname;

/** They are drawn at 1.5 to 2 pixels for one of a screen 1080 high: more costs more than it shows. */
const icons = (kind, size, look, list) =>
  Object.fromEntries(
    Object.entries(list).map(([id, more]) => [
      `icon/${kind}/${id}`,
      { w: size, h: size, box: '-1 -1 66 66', sun: [0.5, 0.4, 1.1], ...look, ...more },
    ]),
  );

const PICTURES = {
  ...icons('skill', 112, { lead: 2.3 }, SKILLS),
  ...icons('item', 112, { lead: 2.3 }, ITEMS),
  ...icons('ammunition', 56, { lead: 4, quality: 90 }, AMMUNITION),
  ...icons('effect', 56, { lead: 3.4, quality: 90 }, EFFECTS),
  ...BARS,
  ...FRAMES,
  ...TITLE,
  ...ENDS,
};

const wanted = process.argv[2] ?? '';
await Promise.all(
  Object.entries(PICTURES)
    .filter(([name]) => name.includes(wanted))
    .map(async ([name, { w, h, borders, quality = 100, ...more }]) => {
      const raw = await glass({ w, h, ...more });
      if (borders) stretchable(raw, w, h, borders);
      await png(raw, w, h, `${OUT}${name}.png`, quality);
    }),
);
if ('slot/crack'.includes(wanted)) {
  await mkdir(`${OUT}slot`, { recursive: true });
  await writeFile(`${OUT}slot/crack.svg`, CRACK);
}
