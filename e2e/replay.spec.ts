import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { expect } from '@playwright/test';

import type { Recording } from '../packages/sim/src/index';
import { openGame } from './game';
import { test } from './test';

const folder = resolve(import.meta.dirname, 'fights');

// apps/game/test/replay.test.ts holds Node to the same file, so the two agree with each other.
for (const name of readdirSync(folder)) {
  test(`the kept fight ${name} reaches each of its checkpoints in the browser`, async ({
    page,
  }) => {
    const file = JSON.parse(readFileSync(resolve(folder, name), 'utf8')) as Recording;
    const game = await openGame(page, 'width=160&height=90&paused=1&seed=1');

    const result = await game.evaluate((hook, fight) => hook.replay(fight), file);

    expect(result).toEqual({
      ticks: file.ticks,
      hash: file.checkpoints.at(-1)?.hash,
      differsAt: null,
    });
    // The fight on screen has not moved.
    expect(await game.evaluate((hook) => hook.tick)).toBe(0);
  });
}
