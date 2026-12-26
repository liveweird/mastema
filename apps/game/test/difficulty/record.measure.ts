// `make fights-update`: writes down the fights that the tests replay, in e2e/fights/, and the hashes
// of the measuring dungeon, in ../kept/. A refusal writes nothing at all.
import type { Recording } from '@mastema/sim';
import { expect, it } from 'vitest';

import { entry, PIECES, ROOMS } from '../../src/content';
import { boxesOf } from '../../src/world/pieces';
import { createWorld } from '../../src/world/world';
import { type FightRecord, fightOut, recordFight, runBatch, TIME_OUT, withBot } from './batch';
import { chosenOf } from './chosen';
import { createFugitive } from './fugitive';
import { FOR_A_CROWD, FOR_ALLIES, type Part, TWO_GOBLINS } from './kinds';
import { runDungeon } from '../tiles';
import {
  demandNewRun,
  demandNewVersion,
  demandSameDuels,
  forgetFights,
  keep,
  type Kept,
  keepRun,
  keptFights,
  keptRun,
} from './kept';

/** How many fights of the bot, and of the player who shows what the bot does not, it chooses from. */
const SEEDS = 1000;
const SCRIPTED = 50;
/** How many fights in the room of the heights it looks through for one with falls. */
const HEIGHTS = 200;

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

/** The shortest of the bot's fights in one half of a kind that shows what it is kept for. */
async function recordHalf(
  part: Part | undefined,
  shows: (record: FightRecord) => boolean,
): Promise<Recording> {
  if (!part) throw new Error('The kind has no such half');
  const { room, seeds, timeOut } = part;
  const [shortest] = (await runBatch(withBot(room), seeds, { timeOut }))
    .filter((record) => record.winner !== null && shows(record))
    .sort((a, b) => a.ticks - b.ticks);
  if (!shortest) throw new Error(`No fight in '${room.id}' shows what it is kept for`);
  const world = await createWorld(boxesOf(room, PIECES));
  try {
    return recordFight(room, shortest.seed, world);
  } finally {
    world.destroy();
  }
}

/** Whether both sides use what a duel gives them no cause for. */
const showsCrowd = ({ deeds }: FightRecord): boolean =>
  [...FOR_A_CROWD, ...FOR_ALLIES].every((skill) =>
    deeds.some(({ skills }) => (skills[skill]?.uses ?? 0) > 0),
  );

/** Whether each of the two falls and lands. */
const showsFalls = ({ deeds }: FightRecord): boolean => deeds.every(({ landed }) => landed > 0);

/** Whether an arrow hits and one is picked up again. */
const showsArrows = ({ deeds }: FightRecord): boolean =>
  deeds.some(({ took }) => took > 0) &&
  deeds.some(({ skills }) => (skills['goblin-shot']?.hits ?? 0) > 0);

it('records the shortest few fights that together show everything', async () => {
  const before = keptFights();
  await demandNewVersion(before);
  const dungeon = await runDungeon();
  demandNewRun(keptRun(), dungeon);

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
    const chosen = chosenOf([...bots, ...fugitives], { without: [...FOR_A_CROWD, ...FOR_ALLIES] });
    const both = await recordBrains();
    const [skirmishers, withArcher] = TWO_GOBLINS.parts;
    const group = await recordHalf(skirmishers, showsCrowd);
    const archer = await recordHalf(withArcher, showsArrows);
    const heights = await recordHalf(
      { room: entry(ROOMS, 'heights'), timeOut: TIME_OUT, seeds: { from: 1, to: HEIGHTS } },
      showsFalls,
    );
    const duels = chosen.map(({ seed, ticks, by }, index) => {
      const file = recordFight(room, seed, world, by === 'the bot' ? undefined : createFugitive());
      expect(file.ticks).toBe(ticks);
      return { name: `duel-${String(index + 1)}.json`, file, by };
    });
    demandSameDuels(before, duels, process.env['DUEL'] === 'changed');
    forgetFights();
    tell({ name: 'catacomb.json', file: both }, 'both brains');
    tell({ name: 'group.json', file: group }, 'the bot against two');
    tell({ name: 'archer.json', file: archer }, 'the bot against an archer and another');
    tell({ name: 'heights.json', file: heights }, 'the bot and a goblin, who both fall');
    for (const { by, ...duel } of duels) tell(duel, by);
    keepRun(dungeon);
  } finally {
    world.destroy();
  }
});
