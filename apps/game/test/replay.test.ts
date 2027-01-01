// Fights written down and run again on Jolt, which is the world of the game.
import {
  commandsOf,
  hashSim,
  type Recording,
  RECORDING_FORMAT,
  RULES_VERSION,
  simOf,
  step,
} from '@mastema/sim';
import { describe, expect, it } from 'vitest';

import { BURNABLES, entry, PIECES, ROOMS } from '../src/content';
import { createFight, playerOf, setupOf } from '../src/duel';
import { replayFile } from '../src/replay-file';
import { worldBoxesOf } from '../src/world/pieces';
import { createWorld } from '../src/world/world';
import { TIME_OUT, withBot } from './difficulty/batch';
import { demandNewVersion, demandSameDuels, keptFights } from './difficulty/kept';
import { FOR_A_CROWD } from './difficulty/kinds';

const room = entry(ROOMS, 'duel');

it('a bot fight replays from its recorded commands', async () => {
  const player = playerOf(room) ?? NaN;
  const world = await createWorld(worldBoxesOf(room, PIECES, BURNABLES));
  const bot = createFight(withBot(room), 3, world);
  // The same fight twice, from the commands that the bot gives in the first.
  const setup = setupOf(room, 3);
  const [played, again] = [simOf(setup, world), simOf(setup, world)];
  const places = (sim: typeof bot) => sim.characters.map(({ position }) => ({ ...position }));

  let over = false;
  while (!over && bot.tick < TIME_OUT) {
    step(bot);
    const given = commandsOf(bot, player);
    step(played, given);
    step(again, JSON.parse(JSON.stringify(given)) as typeof given);

    expect(hashSim(again)).toBe(hashSim(played));
    // The hash also covers who controls whom, so against the bot's own fight the events and the
    // places have to do.
    expect(played.events).toEqual(bot.events);
    expect(places(played)).toEqual(places(bot));
    over = bot.events.some(({ kind }) => kind === 'ended');
  }
  expect(over).toBe(true);
  world.destroy();
});

const kept = keptFights();
const duels = kept.filter(({ file }) => file.room === 'duel' && file.setup.characters.length === 2);
const [first] = duels;

it('two or three duels of a player are kept', () => {
  expect(duels.length).toBeGreaterThanOrEqual(2);
  expect(duels.length).toBeLessThanOrEqual(3);
  for (const { file } of duels) {
    expect(file.setup.characters.map(({ control }) => control)).toEqual(['player', 'brain']);
  }
});

it('one fight of two brains is kept, with a torch in a hand', () => {
  const { characters = [], lights = [] } =
    kept.find(({ name }) => name === 'catacomb.json')?.file.setup ?? {};
  expect(characters.map(({ control }) => control)).toEqual(['brain', 'brain']);
  expect(lights.some(({ carriedBy }) => carriedBy === 0)).toBe(true);
});

it('one fight of a player against two is kept', () => {
  const group = kept.find(({ name }) => name === 'group.json');

  expect(group?.file.setup.characters.map(({ control }) => control)).toEqual([
    'player',
    'brain',
    'brain',
  ]);
  const used = group?.file.commands.flatMap(({ given }) =>
    given.map((one) => ('skill' in one ? one.skill : '')),
  );
  for (const skill of FOR_A_CROWD) expect(used).toContain(skill);
});

it('one fight of a player against an archer is kept, in which an arrow is picked up', async () => {
  const archer = kept.find(({ name }) => name === 'archer.json');
  if (!archer) throw new Error('There is none');
  expect(archer.file.setup.characters.map(({ character }) => character.id)).toEqual([
    'warrior',
    'goblin-skirmisher',
    'goblin-archer',
  ]);
  const world = await createWorld(archer.file.setup.boxes);
  const sim = simOf(archer.file.setup, world);
  const given = new Map(archer.file.commands.map(({ tick, given: orders }) => [tick, orders]));
  let took = 0;
  while (sim.tick < archer.file.ticks) {
    step(sim, given.get(sim.tick + 1));
    took += sim.events.filter(({ kind }) => kind === 'took').length;
  }
  world.destroy();
  expect(took).toBeGreaterThan(0);
});

// So that the browser replays falls, stairs and edges in Jolt.
it('one fight in the room of the heights is kept, in which he falls and it goes after him', async () => {
  const heights = kept.find(({ name }) => name === 'heights.json');
  if (!heights) throw new Error('There is none');
  expect(heights.file.room).toBe('heights');
  const world = await createWorld(heights.file.setup.boxes);
  const sim = simOf(heights.file.setup, world);
  const given = new Map(heights.file.commands.map(({ tick, given: orders }) => [tick, orders]));
  const landed = new Set<number>();
  let lowest = 0;
  while (sim.tick < heights.file.ticks) {
    step(sim, given.get(sim.tick + 1));
    for (const event of sim.events) if (event.kind === 'landed') landed.add(event.character);
    lowest = Math.min(lowest, sim.characters[1]?.position.y ?? 0);
  }
  world.destroy();
  // No brain goes over an edge: the goblin takes the stair down into the pit.
  expect([...landed]).toEqual([0]);
  expect(lowest).toBeLessThan(-1.5);
  expect(kept).toHaveLength(duels.length + 5);
});

// So that the browser replays a door in Jolt.
it('one fight is kept in which the goblin behind the door opens it', async () => {
  const doors = kept.find(({ name }) => name === 'doors.json');
  if (!doors) throw new Error('There is none');
  const world = await createWorld(doors.file.setup.boxes);
  const sim = simOf(doors.file.setup, world);
  const given = new Map(doors.file.commands.map(({ tick, given: orders }) => [tick, orders]));
  const opened: number[] = [];
  while (sim.tick < doors.file.ticks) {
    step(sim, given.get(sim.tick + 1));
    for (const event of sim.events) if (event.kind === 'opened') opened.push(event.character);
  }
  world.destroy();
  expect(opened).toEqual([2]);
});

describe.each(kept)('the kept fight $name', ({ file }) => {
  it('is of this format and of these rules', () => {
    expect(file.format, 'Run `make fights-update`').toBe(RECORDING_FORMAT);
    expect(file.rulesVersion, 'Run `make fights-update`').toBe(RULES_VERSION);
  });

  it('reaches each of its checkpoints', async () => {
    const { ticks, hash, differsAt } = await replayFile(file);

    expect(
      differsAt,
      'The rules have changed: raise RULES_VERSION and run `make fights-update`',
    ).toBeNull();
    expect(ticks).toBe(file.ticks);
    expect(hash).toBe(file.checkpoints.at(-1)?.hash);
    expect(file.checkpoints.length).toBeGreaterThanOrEqual(Math.floor(file.ticks / 60));
  });
});

it.each(duels)('$name names the first checkpoint after a command that is missing', async (duel) => {
  const [, ...commands] = duel.file.commands;

  const { differsAt } = await replayFile({ ...duel.file, commands });

  expect(differsAt).toBe(60);
});

it('refuses a file of another version before it builds a world from it', async () => {
  // It has no setup, so to build one would throw something else.
  const other = { format: RECORDING_FORMAT, rulesVersion: RULES_VERSION + 1 } as Recording;

  await expect(replayFile(other)).rejects.toThrow(/version 63 of the rules/);
});

describe('recording the fights again', () => {
  const file = first?.file;
  if (!file) throw new Error('There is no kept fight');
  // As if the rules had changed: the same fight no longer comes to the same.
  const [check, ...checkpoints] = file.checkpoints;
  const changed = {
    ...file,
    checkpoints: [{ tick: check?.tick ?? 0, hash: (check?.hash ?? 0) + 1 }, ...checkpoints],
  };

  it('is refused while the rules have changed and their version has not', async () => {
    await expect(demandNewVersion([{ name: 'a.json', file: changed }])).rejects.toThrow(
      /a\.json runs differently from tick 60 on.*raise RULES_VERSION/,
    );
  });

  it('a duel fight with other commands is refused', () => {
    const [name, other] = [duels[0]?.name ?? '', duels[1]];
    const [, ...commands] = file.commands;
    const written = (changed: Recording) =>
      duels.map((duel) => (duel.name === name ? { name, file: changed } : duel));
    const refused = (fresh: typeof duels) => () => {
      demandSameDuels(kept, fresh, false);
    };

    expect(refused(written({ ...file, commands }))).toThrow(
      /duel-1\.json would be written with other commands.*make fights-update DUEL=changed/,
    );
    expect(refused(written({ ...file, ticks: file.ticks + 1 }))).toThrow(
      /duel-1\.json would have another length/,
    );
    expect(refused(other ? [other] : [])).toThrow(/duel-1\.json would no longer be written/);
    // Only the duels are held, and only until it is said that they are to change.
    expect(refused(duels)).not.toThrow();
    expect(() => {
      demandSameDuels(kept, written({ ...file, commands }), true);
    }).not.toThrow();
  });

  it('goes on when nothing has changed, when the version was raised, and for the first fight', async () => {
    await expect(demandNewVersion(kept)).resolves.toBeUndefined();
    const older = { ...changed, rulesVersion: RULES_VERSION - 1 };
    await expect(demandNewVersion([{ name: 'a.json', file: older }])).resolves.toBeUndefined();
    const unreadable = { ...changed, format: RECORDING_FORMAT - 1 };
    await expect(demandNewVersion([{ name: 'a.json', file: unreadable }])).resolves.toBeUndefined();
    await expect(demandNewVersion([])).resolves.toBeUndefined();
  });
});
