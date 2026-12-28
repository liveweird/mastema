// Which address shows the title, and the addresses that lead from it and back to it. No DOM, so that
// tests run it in Node.
import { OPTION_KEYS, readOptions } from '../options';

export function showsTitle(query: string): boolean {
  const params = new URLSearchParams(query);
  return !OPTION_KEYS.some((key) => params.has(key));
}

/**
 * The address of a run: of the dungeon that is typed, or of a drawn one where nothing is. It is
 * `null` where the game would not read what is typed as a number of a dungeon.
 */
export function startAddress(
  typed: string,
  playerClass: string,
  draw: () => number,
): string | null {
  const text = typed.trim();
  const dungeon =
    text === '' ? draw() : readOptions(`?dungeon=${encodeURIComponent(text)}`).dungeon;
  if (dungeon === null) return null;
  return runAddress({ dungeon, playerClass });
}

/** The address of a run of this dungeon, as this class. */
export function runAddress({
  dungeon,
  playerClass,
}: {
  readonly dungeon: number;
  readonly playerClass: string;
}): string {
  return `?${new URLSearchParams({ dungeon: String(dungeon), class: playerClass }).toString()}`;
}

export function practiceAddress(playerClass: string): string {
  return `?${new URLSearchParams({ room: 'practice', class: playerClass }).toString()}`;
}

/** The bare address of the page: it names no option. */
export function titleAddress({
  origin,
  pathname,
}: {
  readonly origin: string;
  readonly pathname: string;
}): string {
  return origin + pathname;
}
