// Asked before the panel saves: would the game still start with what it is about to write? A file
// that the schema accepts can yet put two bodies into each other, and then the page would not boot
// and the panel, which could undo it, would not open. No DOM, so that tests run it in Node.
import type { CONTENT } from '../content';
import { createFight } from '../duel';
import { boxesOf } from '../world/pieces';
import { createWorld, type World } from '../world/world';
import type { Section } from './model';

/** The content as its files would hold it once saved. */
function draftOf(sections: readonly Section[]): typeof CONTENT {
  return Object.fromEntries(
    sections.map(({ kind, files }) => [
      kind,
      Object.fromEntries(files.map((file) => [file.name, JSON.parse(file.body()) as unknown])),
    ]),
  ) as typeof CONTENT;
}

/**
 * Builds a fight in every room from the drafts and runs none. Rejects, naming the room, when one
 * cannot be built.
 */
export async function tryDraft(sections: readonly Section[]): Promise<void> {
  const content = draftOf(sections);
  for (const room of Object.values(content.rooms)) {
    let world: World | undefined;
    try {
      world = await createWorld(boxesOf(room, content.pieces));
      createFight(room, 1, world, content);
    } catch (cause) {
      const why = cause instanceof Error ? cause.message : String(cause);
      throw new Error(`${room.id}: ${why}`, { cause });
    } finally {
      world?.destroy();
    }
  }
}
