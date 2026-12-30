import { expect, type JSHandle } from '@playwright/test';

import { SHOTS } from '../apps/game/src/debug/shots';
import type { DebugHook } from '../apps/game/src/debug-hook';
import { openGame } from './game';
import { test } from './test';

// Things that burn in the picture (docs/design/look.md, "Things that burn"): `?room=fire`, in the
// shot that sets three of its barrels alight. That the light level and the picture agree is in
// light-kinds.spec.ts, and that nothing is built late in built.spec.ts.

// Without the soft shadows, which are slow on SwiftShader and say nothing of the fire.
const QUERY = 'width=640&height=360&paused=1&off=soft';

const tickOf = (name: string): number => SHOTS[name]?.tick ?? 0;

const barrels = (game: JSHandle<DebugHook>) => game.evaluate((hook) => hook.burnables() ?? []);

test('barrels stand whole, then in flames, and are left charred', async ({ page }) => {
  test.setTimeout(300_000);
  const game = await openGame(page, `shot=fire-burning&${QUERY}`);

  await game.evaluate((hook, tick) => hook.frame(tick), tickOf('fire-burning'));
  const burning = await barrels(game);

  expect(burning.map(({ stage }) => stage)).toEqual(['burning', 'burning', 'burning', 'whole']);
  for (const { flames, charred } of burning.slice(0, 3)) {
    expect(flames).toBeGreaterThan(0);
    expect(charred).toBeGreaterThan(0);
  }
  expect(burning[3]).toEqual({ stage: 'whole', charred: 0, flames: 0 });
  expect(await game.evaluate((hook) => hook.sounds())).toEqual(
    expect.arrayContaining(['catchFire', 'crackle']),
  );

  await game.evaluate((hook, tick) => hook.frame(tick), tickOf('fire-charred'));

  expect(await barrels(game)).toEqual([
    ...[0, 1, 2].map(() => ({ stage: 'burnt', charred: 1, flames: 0 })),
    { stage: 'whole', charred: 0, flames: 0 },
  ]);
});
