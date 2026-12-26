/**
 * The templates by what a layout takes them for. Each list is in the order of the ids, so that the
 * order in which the caller has them decides nothing.
 */
import type { Template } from '@mastema/contracts';

export interface Library {
  readonly entrances: readonly Template[];
  readonly halls: readonly Template[];
  /** Rooms off the main path, each with a treasure mark. */
  readonly sides: readonly Template[];
  readonly exits: readonly Template[];
  readonly passages: readonly Template[];
  readonly stairs: readonly Template[];
  /** The passages of one cell, which alone make a loop. */
  readonly loopPassages: readonly Template[];
}

export function libraryOf(templates: readonly Template[]): Library {
  const all = [...templates].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const rooms = (role: Template['roles'][number]): Template[] =>
    all.filter(({ kind, roles }) => kind === 'room' && roles.includes(role));
  const passages = all.filter(({ kind }) => kind === 'passage');
  return {
    entrances: rooms('entrance'),
    halls: rooms('hall'),
    sides: rooms('side').filter(({ marks }) => marks.some(({ mark }) => mark === 'treasure')),
    exits: rooms('exit'),
    passages,
    stairs: all.filter(({ kind }) => kind === 'stair'),
    loopPassages: passages.filter(({ cells }) => cells.x === 1 && cells.z === 1),
  };
}
