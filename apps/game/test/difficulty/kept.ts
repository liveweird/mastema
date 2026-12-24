// The fights that are kept in e2e/fights/, by which the tests notice that the rules have changed.
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { type Recording, RECORDING_FORMAT, RULES_VERSION } from '@mastema/sim';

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

/**
 * Throws when a kept fight of this very version of the rules now runs differently: then the rules have
 * changed and their version has not, and to record it again would hide that. One of another format
 * cannot be run, so never change the format and the rules at once.
 */
export async function demandNewVersion(kept: readonly Kept[]): Promise<void> {
  for (const { name, file } of kept) {
    if (file.format !== RECORDING_FORMAT || file.rulesVersion !== RULES_VERSION) continue;
    const { differsAt } = await replayFile(file);
    if (differsAt === null) continue;
    throw new Error(
      `${name} runs differently from tick ${String(differsAt)} on, so the rules have changed: ` +
        `raise RULES_VERSION in packages/sim/src/hash.ts, now ${String(RULES_VERSION)}, first.`,
    );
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
