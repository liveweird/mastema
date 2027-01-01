// Asked before the panel saves: would the game still start with what it is about to write? A file
// that the schema accepts can yet put two bodies into each other, and then the page would not boot
// and the panel, which could undo it, would not open. No DOM, so that tests run it in Node.
import type { CONTENT } from '../content';
import { createFight, roomOf } from '../duel';
import { LEVEL_NAMES } from '../level';
import { worldBoxesOf } from '../world/pieces';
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
 * Builds a fight in every room, and every fight of content, on each level from the drafts and runs
 * none. Rejects, naming the room or the fight, when one cannot be built.
 */
export async function tryDraft(sections: readonly Section[]): Promise<void> {
  const content = draftOf(sections);
  const all = [
    ...Object.values(content.rooms).map((room) => ({ id: room.id, room })),
    ...Object.values(content.fights).map((fight) => ({
      id: fight.id,
      room: roomOf(fight, content.rooms),
    })),
  ];
  for (const { id, room } of all) {
    let world: World | undefined;
    try {
      world = await createWorld(worldBoxesOf(room, content.pieces, content.burnables));
      for (const level of LEVEL_NAMES) createFight(room, 1, world, content, level);
    } catch (cause) {
      const why = cause instanceof Error ? cause.message : String(cause);
      throw new Error(`${id}: ${why}`, { cause });
    } finally {
      world?.destroy();
    }
  }
}
