// What is kept of earlier runs, by which the tests notice that the rules have changed: the fights in
// e2e/fights/, and the hashes of the measuring dungeon in ../kept/.
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

import { type Checkpoint, type Recording, RECORDING_FORMAT, RULES_VERSION } from '@mastema/sim';

import { replayFile } from '../../src/replay-file';

const folder = resolve(import.meta.dirname, '../../../../e2e/fights');

export interface Kept {
  readonly name: string;
  readonly file: Recording;
}

/** Every kept fight, by name. */
export function keptFights(): Kept[] {
  if (!existsSync(folder)) return [];
  return readdirSync(folder)
    .filter((name) => name.endsWith('.json'))
    .sort()
    .map((name) => ({
      name,
      file: JSON.parse(readFileSync(resolve(folder, name), 'utf8')) as Recording,
    }));
}

/** That something kept runs otherwise while its version of the rules is still this one. */
const unversioned = (name: string, tick: number): string =>
  `${name} runs differently from tick ${String(tick)} on, so the rules have changed: ` +
  `raise RULES_VERSION in packages/sim/src/hash.ts, now ${String(RULES_VERSION)}, first.`;

/**
 * Throws when a kept fight of this very version of the rules now runs differently: then the rules have
 * changed and their version has not, and to record it again would hide that. One of another format
 * cannot be run, so never change the format and the rules at once.
 */
export async function demandNewVersion(kept: readonly Kept[]): Promise<void> {
  for (const { name, file } of kept) {
    if (file.format !== RECORDING_FORMAT || file.rulesVersion !== RULES_VERSION) continue;
    const { differsAt } = await replayFile(file);
    if (differsAt !== null) throw new Error(unversioned(name, differsAt));
  }
}

/** The duels that a slice may not move without saying so (docs/milestones/m4.md, decision 44). */
const HELD_DUELS = ['duel-1.json', 'duel-2.json'];

/**
 * Throws when a held duel would be written with other commands or another length than it has, or not
 * at all. `changed` says that this is meant.
 */
export function demandSameDuels(
  kept: readonly Kept[],
  fresh: readonly Kept[],
  changed: boolean,
): void {
  if (changed) return;
  for (const name of HELD_DUELS) {
    const before = kept.find((one) => one.name === name)?.file;
    if (!before) continue;
    const after = fresh.find((one) => one.name === name)?.file;
    const refuse = (what: string): never => {
      throw new Error(
        `${name} ${what}, so the duel has moved. If that is meant, run ` +
          '`make fights-update DUEL=changed`.',
      );
    };
    if (!after) refuse('would no longer be written');
    else if (after.ticks !== before.ticks) {
      refuse(
        `would have another length: ${String(after.ticks)} ticks, not ${String(before.ticks)}`,
      );
    } else if (JSON.stringify(after.commands) !== JSON.stringify(before.commands)) {
      refuse('would be written with other commands than it has');
    }
  }
}

/** Removes every kept fight, for the new ones may be fewer. */
export function forgetFights(): void {
  for (const { name } of keptFights()) rmSync(resolve(folder, name));
}

/** As JSON with a line for each tick that has commands, so that a change shows line by line. */
function textOf({ commands, checkpoints, ...rest }: Recording): string {
  const lines = (items: readonly unknown[]): string =>
    `[\n${items.map((item) => `  ${JSON.stringify(item)}`).join(',\n')}\n]`;
  const head = JSON.stringify(rest).slice(0, -1);
  return `${head},\n"commands":${lines(commands)},\n"checkpoints":${lines(checkpoints)}}\n`;
}

/** Writes a fight, and returns how many bytes it takes. */
export function keep({ name, file }: Kept): number {
  const text = textOf(file);
  if (JSON.stringify(JSON.parse(text)) !== JSON.stringify(file)) {
    throw new Error(`${name} would not be read as it was written`);
  }
  mkdirSync(folder, { recursive: true });
  writeFileSync(resolve(folder, name), text);
  return text.length;
}

const RUN = 'twelve-catacombs.json';
const runFile = resolve(import.meta.dirname, '../kept', RUN);

/** The hashes of a run that is built from content/, so it keeps no setup of its own. */
export interface KeptRun {
  /** `RULES_VERSION` when it was written. */
  readonly rulesVersion: number;
  /** A fingerprint of what it was made from. content/ and the harness change that, and no rule. */
  readonly setup: string;
  readonly checkpoints: readonly Checkpoint[];
}

/** The kept run of the measuring dungeon, or `null`. */
export function keptRun(): KeptRun | null {
  return existsSync(runFile) ? (JSON.parse(readFileSync(runFile, 'utf8')) as KeptRun) : null;
}

/** The tick of the first checkpoint that the two do not share, or `null`. */
function partsAt(kept: readonly Checkpoint[], run: readonly Checkpoint[]): number | null {
  for (let index = 0; index < Math.max(kept.length, run.length); index += 1) {
    const [was, is] = [kept[index], run[index]];
    if (was?.tick !== is?.tick || was?.hash !== is?.hash) return (is ?? was)?.tick ?? null;
  }
  return null;
}

/** Why what is kept does not hold this run, or `null` when it does. */
export function faultOf(kept: KeptRun | null, run: KeptRun): string | null {
  const again = 'run `make fights-update`';
  if (!kept) return `${RUN} is not there: ${again}`;
  if (kept.rulesVersion !== run.rulesVersion) {
    return (
      `${RUN} is of version ${String(kept.rulesVersion)} of the rules, and these are version ` +
      `${String(run.rulesVersion)}: ${again}`
    );
  }
  if (kept.setup !== run.setup) {
    return `${RUN} is of another setup: content/ or the harness has changed, so ${again}`;
  }
  const tick = partsAt(kept.checkpoints, run.checkpoints);
  return tick === null ? null : unversioned(RUN, tick);
}

/** As `demandNewVersion`, for the measuring dungeon: throws only when nothing but a rule can differ. */
export function demandNewRun(kept: KeptRun | null, run: KeptRun): void {
  if (kept?.rulesVersion !== run.rulesVersion || kept.setup !== run.setup) return;
  const tick = partsAt(kept.checkpoints, run.checkpoints);
  if (tick !== null) throw new Error(unversioned(RUN, tick));
}

export function keepRun(run: KeptRun): void {
  mkdirSync(dirname(runFile), { recursive: true });
  writeFileSync(runFile, `${JSON.stringify(run, null, 2)}\n`);
}
