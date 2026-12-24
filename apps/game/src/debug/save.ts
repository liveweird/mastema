// Sends the changed content files to the dev server, and says how it is asked. No DOM here, so that
// tests run it in Node, and the server's part reads the names from here.
import type { Section } from './model';

/** Under it, a content file by its path from content/. */
export const SAVE_PATH = '/__mastema/content/';
/** Only the game's own page can set it: a browser asks before it lets another site send it. */
export const SAVE_HEADER = 'x-mastema-save';

export type Send = (url: string, init: RequestInit) => Promise<Response>;

/**
 * Saves each changed file, all at once: the first one written reloads the page, and then the others
 * must be on their way. Before anything is sent, `check` tries the drafts and may reject. Gives the
 * paths saved. Rejects when any was refused, with the reasons.
 */
export async function saveChanged(
  sections: readonly Section[],
  check: (sections: readonly Section[]) => Promise<void>,
  send: Send = (url, init) => fetch(url, init),
): Promise<string[]> {
  const changed = sections.flatMap(({ files }) => files).filter((file) => file.changed());
  if (changed.length > 0) await check(sections);
  const results = await Promise.all(
    changed.map(async (file) => {
      const body = file.body();
      const response = await send(`${SAVE_PATH}${file.path}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', [SAVE_HEADER]: '1' },
        body,
        // It goes on even if the page reloads.
        keepalive: true,
      });
      if (!response.ok) return { path: file.path, problem: await response.text() };
      file.saved(body);
      return { path: file.path, problem: null };
    }),
  );
  const refused = results.filter(({ problem }) => problem !== null);
  if (refused.length > 0) {
    throw new Error(refused.map(({ path, problem }) => `${path}: ${String(problem)}`).join('; '));
  }
  return results.map(({ path }) => path);
}
