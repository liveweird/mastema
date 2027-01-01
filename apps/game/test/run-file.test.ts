// A run of a dungeon as a file that names its seed (`src/save/`): written, read back and replayed,
// and refused with its reason where it cannot be.
import schema from '@mastema/contracts/schemas/save.schema.json';
import type { RunFile } from '@mastema/contracts';
import { GENERATOR_VERSION } from '@mastema/dungeon-gen';
import {
  type Command,
  commandsOf,
  hashSim,
  type Recording,
  RECORDING_FORMAT,
  RULES_VERSION,
} from '@mastema/sim';
import { Ajv } from 'ajv';
import { describe, expect, it } from 'vitest';

import { BURNABLES, PIECES } from '../src/content';
import { createDuel } from '../src/duel';
import { dungeonOf } from '../src/dungeon';
import { replayFile } from '../src/replay-file';
import { fingerprintOf } from '../src/save/fingerprint';
import { isRunFile, readRunFile } from '../src/save/read';
import { RUN_FORMAT, type RunFacts, runFileOf, startOf } from '../src/save/run-file';
import { worldBoxesOf } from '../src/world/pieces';
import { createWorld } from '../src/world/world';
import { everyRoom, playDungeon } from './whole-way';

const FACTS: RunFacts = {
  build: '0.1.0',
  dungeon: 1,
  playerClass: 'warrior',
  id: 'a1b2c3',
  began: '2026-12-28T12:00:00.000Z',
};

const throughJson = (value: unknown): unknown => JSON.parse(JSON.stringify(value)) as unknown;

/** So many places of this dungeon are more than a minute of play. */
const PLACES = 8;
const LONG = 2;

it('a run through a dungeon is written, read back and replayed to the same', async () => {
  // The way that the proof takes through a dungeon: its commands, and the brain's in a fight.
  const played: Command[][] = [];
  await playDungeon(LONG, {
    errands: (dungeon) => everyRoom(dungeon).slice(0, PLACES),
    seen: () => (sim, _hunters, brain, commands) => {
      played.push(brain ? commandsOf(sim, 0) : [...commands]);
    },
  });
  // Given to a run of the game's own, which writes them down as it does a person's.
  const { room } = dungeonOf(LONG);
  const world = await createWorld(worldBoxesOf(room, PIECES, BURNABLES));
  const duel = createDuel({ room, seed: LONG, world });
  for (const commands of played) {
    duel.play(commands);
    duel.tick();
  }
  const recording = duel.recording();
  const hash = hashSim(duel.sim);
  world.destroy();

  const file = runFileOf(recording, { ...FACTS, dungeon: LONG });
  const read = readRunFile(throughJson(file));
  if (!read.ok) throw new Error(`The run is refused: ${read.refusal.reason}`);

  expect(recording.ticks).toBeGreaterThan(60 * 60);
  expect(read.recording.commands).toStrictEqual(recording.commands);
  expect(file.checkpoints.map(({ tick }) => tick)).toEqual(
    recording.checkpoints
      .map(({ tick }) => tick)
      .filter((tick) => tick % 600 === 0 || tick === recording.ticks),
  );
  const replayed = await replayFile(read.recording);
  expect(replayed).toEqual({ ticks: recording.ticks, hash, differsAt: null });
});

/** A short run that was never played: reading it replays nothing, so its hashes are made up. */
const SHORT: Recording = {
  format: RECORDING_FORMAT,
  rulesVersion: RULES_VERSION,
  ...startOf({ dungeon: 1, seed: 7, playerClass: 'rogue' }),
  ticks: 700,
  commands: [
    { tick: 3, given: [{ kind: 'aim', character: 0, x: 1, z: 2 }] },
    { tick: 650, given: [{ kind: 'use', character: 0, skill: 'backstab' }] },
  ],
  checkpoints: [
    { tick: 60, hash: 1 },
    { tick: 600, hash: 2 },
    { tick: 660, hash: 3 },
    { tick: 700, hash: 4 },
  ],
};
const GOOD = runFileOf(SHORT, { ...FACTS, playerClass: 'rogue' });

/** The file with some of it changed, as parsed from a text. */
const changed = (with_: Readonly<Record<string, unknown>>): unknown =>
  throughJson({ ...GOOD, ...with_ });

const without = (key: keyof RunFile): unknown =>
  Object.fromEntries(Object.entries(GOOD).filter(([name]) => name !== key));

const reasonOf = (value: unknown): string => {
  const read = readRunFile(value);
  return read.ok ? 'read' : read.refusal.reason;
};

/** A chunk with one command on one tick. */
const chunkOf = (tick: number, character = 0): string =>
  runFileOf({ ...SHORT, commands: [{ tick, given: [{ kind: 'dodge', character }] }] }, FACTS)
    .commands[0] ?? '';

describe('a file of a run', () => {
  it('names what it was made from and carries no setup', () => {
    expect(GOOD).toMatchObject({
      format: RUN_FORMAT,
      build: '0.1.0',
      rulesVersion: RULES_VERSION,
      generatorVersion: GENERATOR_VERSION,
      kind: 'catacombs',
      dungeon: 1,
      seed: 7,
      playerClass: 'rogue',
      ticks: 700,
      id: 'a1b2c3',
      began: '2026-12-28T12:00:00.000Z',
    });
    expect(GOOD.checkpoints).toEqual([
      { tick: 600, hash: 2 },
      { tick: 700, hash: 4 },
    ]);
    expect(GOOD).not.toHaveProperty('setup');
  });

  it('is read back as the recording that it was made of', () => {
    const read = readRunFile(changed({}));

    expect(read).toEqual({
      ok: true,
      file: GOOD,
      recording: { ...SHORT, checkpoints: GOOD.checkpoints },
    });
  });

  it('may hold its commands in several chunks, or none', () => {
    expect(reasonOf(changed({ commands: [chunkOf(1), chunkOf(2)] }))).toBe('read');
    expect(reasonOf(changed({ commands: [] }))).toBe('read');
  });

  it('has a fingerprint that another setup does not', () => {
    const { setup } = SHORT;

    expect(fingerprintOf(structuredClone(setup))).toBe(GOOD.fingerprint);
    expect(fingerprintOf({ ...setup, seed: 8 })).not.toBe(GOOD.fingerprint);
    expect(fingerprintOf({ ...setup, boxes: setup.boxes.slice(1) })).not.toBe(GOOD.fingerprint);
  });
});

describe('a file that is refused', () => {
  it.each<[string, unknown]>([
    ['nothing', null],
    ['a text', 'run'],
    ['a list', [GOOD]],
    ['an empty object', {}],
    ['one with a key missing', without('ticks')],
    ['one with its versions missing', without('rulesVersion')],
    ['one with another key', changed({ more: 1 })],
    ['a chunk that is broken', changed({ commands: ['%%%'] })],
    ['a chunk that is cut off', changed({ commands: [GOOD.commands[0]?.slice(0, 8)] })],
    ['chunks out of their order', changed({ commands: [chunkOf(5), chunkOf(4)] })],
    ['a command after the last tick', changed({ commands: [chunkOf(701)] })],
    ['a command to nobody', changed({ commands: [chunkOf(1, 10_000)] })],
    ['no checkpoint on the last tick', changed({ ticks: 701 })],
    ['no checkpoint at all', changed({ checkpoints: [] })],
  ])('cannot be read: %s', (_what, value) => {
    expect(reasonOf(value)).toBe('unreadable');
  });

  it.each<[string, Record<string, unknown>]>([
    ['format', { format: RUN_FORMAT + 1 }],
    ['rules', { rulesVersion: RULES_VERSION - 1 }],
    ['generator', { generatorVersion: GENERATOR_VERSION + 1 }],
  ])('is of another %s, whatever shape it has', (reason, version) => {
    expect(reasonOf(changed(version))).toBe(reason);
    // The versions are read first: an old file is called old and not broken.
    expect(reasonOf(changed({ ...version, ticks: 'long', commands: 1, more: true }))).toBe(reason);
  });

  it.each<[string, Record<string, unknown>]>([
    ['another setup', { fingerprint: (GOOD.fingerprint + 1) % 0x1_0000_0000 }],
    ['another seed of the run', { seed: 8 }],
    ['another dungeon', { dungeon: 2 }],
    ['a class that there is not', { playerClass: 'bard' }],
    ['a kind of dungeon that there is not', { kind: 'sewers' }],
  ])('is of other content: %s', (_what, other) => {
    expect(reasonOf(changed(other))).toBe('content');
  });
});

describe('the guard and the schema', () => {
  const validate = new Ajv({ strict: true }).compile<RunFile>(schema);
  const [checkpoint] = GOOD.checkpoints;

  it.each<[string, unknown]>([
    ['a file', GOOD],
    ['one without commands', changed({ commands: [] })],
    // What the shape cannot say is left to `checkRecording`: such a file is refused all the same.
    ['one without checkpoints', changed({ checkpoints: [] })],
    ['a time without parts of a second', changed({ began: '2026-12-28T12:00:00Z' })],
    ['the largest seeds', changed({ seed: 0xffff_ffff, dungeon: 0 })],
    ['a level that is not Normal', changed({ level: 'hard' })],
  ])('take %s', (_what, value) => {
    expect(validate(value), JSON.stringify(validate.errors)).toBe(true);
    expect(isRunFile(value)).toBe(true);
  });

  const wrong: [string, unknown][] = [
    ['nothing', null],
    ['a list', [GOOD]],
    ['another key', changed({ more: 1 })],
    ...Object.keys(GOOD).flatMap((key): [string, unknown][] => [
      [`no ${key}`, without(key as keyof RunFile)],
      [`${key} that is null`, changed({ [key]: null })],
      [`${key} that is an object`, changed({ [key]: {} })],
    ]),
    ['half a tick', changed({ ticks: 1.5 })],
    ['no tick', changed({ ticks: 0 })],
    ['more than an hour', changed({ ticks: 216_001 })],
    ['a seed below 0', changed({ seed: -1 })],
    ['a seed above 32 bits', changed({ dungeon: 0x1_0000_0000 })],
    ['a format of 0', changed({ format: 0 })],
    ['an empty build', changed({ build: '' })],
    ['an empty id', changed({ id: '' })],
    ['a day for a time', changed({ began: '2026-12-28' })],
    ['a chunk that is a number', changed({ commands: [1] })],
    ['a checkpoint without a hash', changed({ checkpoints: [{ tick: 700 }] })],
    ['a checkpoint with more', changed({ checkpoints: [{ ...checkpoint, more: 1 }] })],
    ['a checkpoint on tick 0', changed({ checkpoints: [{ tick: 0, hash: 1 }] })],
    // Normal goes unsaid.
    ['a level of Normal', changed({ level: 'normal' })],
    ['a level that there is not', changed({ level: 'brutal' })],
    ['a level that is null', changed({ level: null })],
  ];

  it.each(wrong)('refuse %s', (_what, value) => {
    expect(validate(value)).toBe(false);
    expect(isRunFile(value)).toBe(false);
  });
});
