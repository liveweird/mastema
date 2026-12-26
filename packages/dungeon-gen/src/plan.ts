/** What `generate` says of the dungeon that it made, beside its room. */
import type { Room, TemplateMark } from '@mastema/contracts';

/**
 * What a template is in a dungeon: on the main path the entrance, a main room, the exit, and the
 * passages and stairs between them; off it a side room, or a passage of a loop.
 */
export type Part = 'entrance' | 'main' | 'side' | 'exit' | 'passage' | 'stair' | 'loop';

export interface Position {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** One template where it stands on the lattice. */
export interface PlacedTemplate {
  readonly template: string;
  readonly part: Part;
  /** The cell of the corner of its footprint where x and z are least. The dungeon's begin at 0. */
  readonly cell: { readonly x: number; readonly z: number };
  /** The storey of its lowest floor. 0 is the lowest of the dungeon, and its floor lies at y = 0. */
  readonly storey: number;
}

/** A socket of a placed template. */
export interface JoinEnd {
  /** The template, as its place in `templates` of the plan. */
  readonly placed: number;
  /** The socket, as its place in the `sockets` of that template. */
  readonly socket: number;
}

/** A doorway between two templates. Whether a door fills it, the room says. */
export interface Join {
  readonly ends: readonly [JoinEnd, JoinEnd];
  /** The middle of the doorway, at its floor, in the room's coordinates. */
  readonly at: Position;
}

/** A mark of a placed template. */
export interface PlanMark {
  readonly mark: TemplateMark['mark'];
  /** The template, as its place in `templates` of the plan. */
  readonly placed: number;
  /** Where feet stand there, in the room's coordinates. */
  readonly position: Position;
}

/** Those who begin in one room together. */
export interface PlanFight {
  /** The room, as its place in `templates` of the plan. */
  readonly placed: number;
  /**
   * Who begins there, as places in the `spawns` of the room that was made with this plan. Whoever
   * puts more into that list, as the game puts the player before them, moves these places.
   */
  readonly spawns: readonly number[];
}

export interface DungeonPlan {
  /** `GENERATOR_VERSION` of the code that made it. */
  readonly version: number;
  readonly seed: number;
  /** Which attempt held, from 0. For the fallback, the count of attempts that did not. */
  readonly attempt: number;
  /** Whether no attempt held, and this is the plain row of rooms. */
  readonly fallback: boolean;
  /** The main path from the entrance to the exit, then the side rooms, then the loops. */
  readonly templates: readonly PlacedTemplate[];
  /**
   * The last main room before the exit, as its place in `templates`. No way leads from the entrance
   * to the exit without passing it.
   */
  readonly beforeExit: number;
  readonly joins: readonly Join[];
  readonly marks: readonly PlanMark[];
  /** The rooms that begin with someone, in the order of `templates`. */
  readonly fights: readonly PlanFight[];
}

export interface Dungeon {
  /** With those in it whom its kind puts there. The player is not: the game puts him at `start`. */
  readonly room: Room;
  readonly plan: DungeonPlan;
}
