// What `make difficulty` watches of a level that is not Normal (docs/design/levels.md).
import type { LevelName } from '../../src/level';
import { levelKinds } from './kinds';
import { measure } from './measured';
import { measureWhole } from './whole-measured';

/** Fewer than on Normal, for these lines are there to be read side by side and the night is short. */
const RUNS = 100;

export function measureLevel(level: LevelName): void {
  for (const kind of levelKinds(level)) measure(kind);
  for (const way of ['way out', 'rogue way out', 'hunter way out'] as const) {
    measureWhole(way, RUNS, level);
  }
}
