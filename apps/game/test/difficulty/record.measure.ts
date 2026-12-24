// `make fights-update`: writes down the fights that the tests replay, in e2e/fights/.
import type { Recording } from '@mastema/sim';
import { expect, it } from 'vitest';

import { entry, PIECES, ROOMS } from '../../src/content';
import { boxesOf } from '../../src/world/pieces';
import { createWorld } from '../../src/world/world';
import { fightOut, recordFight, withBot } from './batch';
import { chosenOf } from './chosen';
import { createFugitive } from './fugitive';
import { demandNewVersion, forgetFights, keep, type Kept, keptFights } from './kept';

/** How many fights of the bot, and of the player who shows what the bot does not, it chooses from. */
const SEEDS = 1000;
const SCRIPTED = 50;

/** Keeps a fight and says so. */
function tell({ name, file }: Kept, by: string): void {
  const size = Math.round(keep({ name, file }) / 1024);
  process.stdout.write(
    `\n${name}: ${by}, seed ${String(file.setup.seed)}, ${String(file.ticks)} ticks, ` +
      `${String(size)} KB\n`,
  );
}

/**
 * The shortest fight in the catacomb with a brain on each side. It holds what the duels do not: a
 * light that is carried, and the brain of the Warrior.
 */
async function recordBrains(): Promise<Recording> {
  const room = withBot(entry(ROOMS, 'catacomb'));
  const world = await createWorld(boxesOf(room, PIECES));
  try {
    const [shortest] = Array.from({ length: SCRIPTED }, (_, index) =>
      fightOut(room, index + 1, world),
    )
      .filter(({ winner }) => winner !== null)
      .sort((a, b) => a.ticks - b.ticks);
    if (!shortest) throw new Error('No fight in the catacomb ends');
    return recordFight(room, shortest.seed, world, () => []);
  } finally {
    world.destroy();
  }
}

it('records the shortest few fights that together show everything', async () => {
  await demandNewVersion(keptFights());

  const room = entry(ROOMS, 'duel');
  const world = await createWorld(boxesOf(room, PIECES));
  try {
    const bots = Array.from({ length: SEEDS }, (_, index) => ({
      ...fightOut(withBot(room), index + 1, world),
      by: 'the bot',
    }));
    const fugitives = Array.from({ length: SCRIPTED }, (_, index) => ({
      ...fightOut(room, index + 1, world, createFugitive()),
      by: 'the fugitive',
    }));
    const chosen = chosenOf([...bots, ...fugitives]);
    const both = await recordBrains();
    forgetFights();
    tell({ name: 'catacomb.json', file: both }, 'both brains');
    for (const [index, { seed, ticks, by }] of chosen.entries()) {
      const name = `duel-${String(index + 1)}.json`;
      const file = recordFight(room, seed, world, by === 'the bot' ? undefined : createFugitive());
      expect(file.ticks).toBe(ticks);
      tell({ name, file }, by);
    }
  } finally {
    world.destroy();
  }
});
