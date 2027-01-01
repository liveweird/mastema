// `make fights-update`: writes down the fights that the tests replay, in e2e/fights/, and the hashes
// of the measuring dungeon, in ../kept/. A refusal writes nothing at all.
import { type Recording, secondsToTicks } from '@mastema/sim';
import { expect, it } from 'vitest';

import { BURNABLES, entry, FIGHTS, PIECES, ROOMS } from '../../src/content';
import { roomOf } from '../../src/duel';
import { worldBoxesOf } from '../../src/world/pieces';
import { createWorld } from '../../src/world/world';
import { type FightRecord, fightOut, recordFight, runBatch, withBot } from './batch';
import { chosenOf } from './chosen';
import { createFaller } from './faller';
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
  const world = await createWorld(worldBoxesOf(room, PIECES, BURNABLES));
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
  const world = await createWorld(worldBoxesOf(room, PIECES, BURNABLES));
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

/** Whether the player falls and lands, and the goblin, which goes after him, does not. */
const showsFalls = ({ deeds }: FightRecord): boolean =>
  deeds.every(({ landed }, id) => (id === 0 ? landed > 0 : landed === 0));

/** The shortest of the fights of the one who dodges into the pit of the room of the heights. */
async function recordFalls(): Promise<Recording> {
  const room = entry(ROOMS, 'heights');
  const world = await createWorld(worldBoxesOf(room, PIECES, BURNABLES));
  try {
    const [shortest] = Array.from({ length: SCRIPTED }, (_, index) =>
      fightOut(room, index + 1, world, createFaller()),
    )
      .filter((record) => record.winner !== null && showsFalls(record))
      .sort((a, b) => a.ticks - b.ticks);
    if (!shortest) throw new Error('No fight in the room of the heights shows a fall');
    return recordFight(room, shortest.seed, world, createFaller());
  } finally {
    world.destroy();
  }
}

/** Whether an arrow hits and one is picked up again. */
const showsArrows = ({ deeds }: FightRecord): boolean =>
  deeds.some(({ took }) => took > 0) &&
  deeds.some(({ skills }) => (skills['goblin-shot']?.hits ?? 0) > 0);

/** The goblin that starts behind the shut door of the fight `doors` opens it. */
const showsDoors = ({ deeds }: FightRecord): boolean => (deeds[2]?.opened ?? 0) > 0;

/** The fight `doors`, as content has it. */
function doorsPart(): Part {
  const fight = entry(FIGHTS, 'doors');
  const timeOut = secondsToTicks(fight.timeOut);
  return { room: roomOf(fight), timeOut, seeds: { from: 1, to: SCRIPTED } };
}

it('records the shortest few fights that together show everything', async () => {
  const before = keptFights();
  await demandNewVersion(before);
  const dungeon = await runDungeon();
  demandNewRun(keptRun(), dungeon);

  const room = entry(ROOMS, 'duel');
  const world = await createWorld(worldBoxesOf(room, PIECES, BURNABLES));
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
    const heights = await recordFalls();
    const doors = await recordHalf(doorsPart(), showsDoors);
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
    tell({ name: 'heights.json', file: heights }, 'one who dodges into the pit');
    tell({ name: 'doors.json', file: doors }, 'the bot against two, one behind a door');
    for (const { by, ...duel } of duels) tell(duel, by);
    keepRun(dungeon);
  } finally {
    world.destroy();
  }
});
