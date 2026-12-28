// The names of the levels of difficulty, and what is kept of one. What a level does is in
// level-factors.ts. The title loads this file at once, so it brings nothing of the simulation along.
import type { Level } from '@mastema/contracts';

export type LevelName = Level['id'];

/** What a run is where nothing says otherwise. What is kept of such a run says nothing of it. */
export const DEFAULT_LEVEL = 'normal' satisfies LevelName;

/** As the title offers them. */
export const LEVEL_NAMES = ['easy', DEFAULT_LEVEL, 'hard'] as const satisfies readonly LevelName[];

/** The level of this name, and Normal for any other, as for every option that is not known. */
export function levelNamed(name: string | null): LevelName {
  return LEVEL_NAMES.find((level) => level === name) ?? DEFAULT_LEVEL;
}

/** A class or a level by its name, as the page writes it. */
export function titled(name: string): string {
  return `${name.charAt(0).toUpperCase()}${name.slice(1)}`;
}

/** Whether what a file says of a level is one that a file says: Normal goes unsaid. */
export function isKeptLevel(value: unknown): value is Exclude<LevelName, typeof DEFAULT_LEVEL> {
  return value === 'easy' || value === 'hard';
}

/** What is kept of a level: nothing of Normal, so that a run reads as one from before the levels. */
export function keptLevel(level: LevelName | undefined): {
  readonly level?: Exclude<LevelName, typeof DEFAULT_LEVEL>;
} {
  return isKeptLevel(level) ? { level } : {};
}
