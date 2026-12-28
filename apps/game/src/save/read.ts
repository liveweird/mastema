// A value from storage or from a file read as a run: the run, or why it is refused. Nothing here
// throws. No validator goes into the bundle, so the shape of contracts/schemas/save.schema.json is
// checked by hand: a test holds the two to the same files.
import type { RunFile } from '@mastema/contracts';
import { GENERATOR_VERSION } from '@mastema/dungeon-gen';
import { checkRecording, type Recording, RULES_VERSION, TICKS_PER_SECOND } from '@mastema/sim';

import { KIND } from '../dungeon';
import { fingerprintOf } from './fingerprint';
import { recordingOf, RUN_FORMAT, type Start, startOf } from './run-file';

/** Why a run cannot be taken up again. */
export type RunRefusal =
  /** It is no file of a run, or a broken one. */
  | { readonly reason: 'unreadable' }
  /** It is of another format, other rules or another generator, or the content has changed. */
  | { readonly reason: 'format' | 'rules' | 'generator' | 'content' }
  /** It came out otherwise on this tick. Only a replay tells that, so reading never gives it. */
  | { readonly reason: 'checkpoint'; readonly differsAt: number };

export type RunRead =
  | { readonly ok: true; readonly file: RunFile; readonly recording: Recording }
  | { readonly ok: false; readonly refusal: RunRefusal };

type Check = (value: unknown) => boolean;

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const whole =
  (least: number, most: number): Check =>
  (value) =>
    typeof value === 'number' && Number.isInteger(value) && value >= least && value <= most;

const text: Check = (value) => typeof value === 'string' && value !== '';

const listOf =
  (item: Check): Check =>
  (value) =>
    Array.isArray(value) && value.every(item);

/** An object with these keys and no other, each as its check wants it. */
const shaped =
  (checks: Readonly<Record<string, Check>>): Check =>
  (value) =>
    isRecord(value) &&
    Object.keys(value).length === Object.keys(checks).length &&
    Object.entries(checks).every(([key, check]) => Object.hasOwn(value, key) && check(value[key]));

const BEGAN = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$/;
const VERSION = whole(1, 1_000_000);
const UINT32 = whole(0, 0xffff_ffff);
/** A tick of a run of an hour at most, which is the longest that is replayed. */
const TICK = whole(1, 3600 * TICKS_PER_SECOND);

const CHECKPOINT = shaped({ tick: TICK, hash: UINT32 });

const FILE: Readonly<Record<keyof RunFile, Check>> = {
  format: whole(1, 1000),
  build: text,
  rulesVersion: VERSION,
  generatorVersion: VERSION,
  kind: text,
  dungeon: UINT32,
  seed: UINT32,
  playerClass: text,
  fingerprint: UINT32,
  ticks: TICK,
  commands: listOf((chunk) => typeof chunk === 'string'),
  checkpoints: listOf(CHECKPOINT),
  id: text,
  began: (value) => typeof value === 'string' && BEGAN.test(value),
};

/** Whether a value has the shape that the schema states. */
export function isRunFile(value: unknown): value is RunFile {
  return shaped(FILE)(value);
}

const VERSIONS = [
  ['format', RUN_FORMAT, 'format'],
  ['rulesVersion', RULES_VERSION, 'rules'],
  ['generatorVersion', GENERATOR_VERSION, 'generator'],
] as const;

const refused = (reason: Exclude<RunRefusal['reason'], 'checkpoint'>): RunRead => ({
  ok: false,
  refusal: { reason },
});

/** Reads a parsed value. It does not replay the run: the checkpoints of the recording are for that. */
export function readRunFile(value: unknown): RunRead {
  if (!isRecord(value)) return refused('unreadable');
  // The versions before the rest: a file of another version may well be of another shape.
  for (const [key, ours, reason] of VERSIONS) {
    const theirs = value[key];
    if (typeof theirs !== 'number') return refused('unreadable');
    if (theirs !== ours) return refused(reason);
  }
  if (!isRunFile(value)) return refused('unreadable');
  if (value.kind !== KIND) return refused('content');
  let start: Start;
  try {
    start = startOf(value);
  } catch {
    return refused('content');
  }
  if (fingerprintOf(start.setup) !== value.fingerprint) return refused('content');
  try {
    const recording = recordingOf(value, start);
    checkRecording(recording);
    // The simulation throws for a command to nobody, in the middle of a replay.
    const { length } = start.setup.characters;
    const toNobody = recording.commands.some(({ given }) =>
      given.some(({ character }) => character >= length),
    );
    return toNobody ? refused('unreadable') : { ok: true, file: value, recording };
  } catch {
    return refused('unreadable');
  }
}
