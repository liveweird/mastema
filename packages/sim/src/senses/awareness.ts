// What one character knows of another, and the arrows between the stages of awareness (decision 17
// of docs/milestones/m1.md). docs/design/senses.md says the same in words.
import type { Point } from '../world-query';

/** How aware an observer is of another. */
export type Stage = 'unaware' | 'suspicious' | 'alerted' | 'searching' | 'gaveUp';

/** How the other was last noticed. By a sign it was not: something else said that it must be there. */
export type Sense = 'none' | 'sight' | 'hearing' | 'hit' | 'sign';

/** Which part of an attack or of a dodge, whose movement is its active part. */
export type Phase = 'none' | 'windup' | 'active' | 'recovery';

/** What a seen character is doing. `writeDoing` in sight.ts fills it in. */
export interface Doing {
  /** The id of the skill it uses, or what else it does; 'none' when it does nothing to be seen. */
  action: string;
  phase: Phase;
}

/** What one observer knows of one other. A heard one gives its place only. */
export interface Awareness extends Readonly<Doing> {
  readonly stage: Stage;
  /** Whether it is seen on this tick. */
  readonly seen: boolean;
  /** Whether it is heard on this tick. */
  readonly heard: boolean;
  /** How the last contact was made: 'none' when there has been none to remember. */
  readonly sense: Sense;
  /** The tick of the last contact. */
  readonly tick: number;
  /** Where its feet were at the last contact. */
  readonly place: Point;
  /** The way it faces, while it is seen; 0, 0 otherwise. */
  readonly facing: { readonly x: number; readonly z: number };
  /** On how many ticks it has been seen since the observer turned suspicious. */
  readonly seenFor: number;
  /** The tick until which the observer goes by a call for help; 0 while there is none. */
  readonly heeds: number;
  /** The tick on which the observer first saw it lie dead; 0 for not yet. */
  readonly fell: number;
}

/** A record as the senses write it. */
export interface RunningAwareness extends Awareness {
  action: string;
  phase: Phase;
  stage: Stage;
  seen: boolean;
  heard: boolean;
  sense: Sense;
  tick: number;
  readonly place: { x: number; y: number; z: number };
  readonly facing: { x: number; z: number };
  seenFor: number;
  heeds: number;
  fell: number;
}

/** The stage times of content/senses, in ticks. */
export interface StageTimes {
  alertAfter: number;
  searchAfter: number;
  searchFor: number;
}

/** The place of one that nothing is remembered about. */
const NOWHERE: Point = { x: 0, y: 0, z: 0 };

export function createAwareness(): RunningAwareness {
  return {
    stage: 'unaware',
    seen: false,
    heard: false,
    sense: 'none',
    tick: 0,
    place: { x: 0, y: 0, z: 0 },
    facing: { x: 0, z: 0 },
    action: 'none',
    phase: 'none',
    seenFor: 0,
    heeds: 0,
    fell: 0,
  };
}

/**
 * Whether a record is as `createAwareness` made it: nothing was ever noticed, or all of it is
 * forgotten, and no body was seen. Such a record has no stage to move on.
 */
export const isBlank = ({ stage, sense, fell }: Awareness): boolean =>
  sense === 'none' && stage === 'unaware' && fell === 0;

/** Writes all of `from` into `into`, which stays its own object. */
export function copyAwareness(from: Awareness, into: RunningAwareness): void {
  into.stage = from.stage;
  into.seen = from.seen;
  into.heard = from.heard;
  into.sense = from.sense;
  into.tick = from.tick;
  into.place.x = from.place.x;
  into.place.y = from.place.y;
  into.place.z = from.place.z;
  into.facing.x = from.facing.x;
  into.facing.z = from.facing.z;
  into.action = from.action;
  into.phase = from.phase;
  into.seenFor = from.seenFor;
  into.heeds = from.heeds;
  into.fell = from.fell;
}

/** Keeps the place, the tick and the sense of a contact. */
export function remember(
  known: RunningAwareness,
  { x, y, z }: Point,
  tick: number,
  sense: Sense,
): void {
  known.place.x = x;
  known.place.y = y;
  known.place.z = z;
  known.tick = tick;
  known.sense = sense;
}

/** The stage that follows from what is now seen and heard, and from how long ago the last was. */
function stageAfter(
  { stage, seen, heard, seenFor, tick: last, heeds }: Awareness,
  tick: number,
  atPost: boolean,
  { alertAfter, searchAfter, searchFor }: StageTimes,
): Stage {
  const contact = seen || heard;
  // Who goes by a call goes there first, and searches after that.
  const quiet = tick - Math.max(last, heeds);
  switch (stage) {
    case 'unaware':
      return contact ? 'suspicious' : 'unaware';
    case 'suspicious':
      if (seen && seenFor >= alertAfter) return 'alerted';
      return !contact && quiet >= searchAfter ? 'searching' : 'suspicious';
    case 'alerted':
      return !contact && quiet >= searchAfter ? 'searching' : 'alerted';
    case 'searching':
      if (contact) return 'suspicious';
      // It searches from the tick that the quiet reached `searchAfter`.
      return quiet >= searchAfter + searchFor ? 'gaveUp' : 'searching';
    case 'gaveUp':
      if (contact) return 'suspicious';
      return atPost ? 'unaware' : 'gaveUp';
  }
}

/** Moves the stage on by one tick, after the contact of the tick is written. Returns whether it changed. */
export function advanceStage(
  known: RunningAwareness,
  tick: number,
  atPost: boolean,
  times: StageTimes,
): boolean {
  if (known.stage === 'suspicious' && known.seen) known.seenFor += 1;
  const next = stageAfter(known, tick, atPost, times);
  if (next === known.stage) return false;
  known.stage = next;
  known.seenFor = next === 'suspicious' && known.seen ? 1 : 0;
  // A call is answered once it has found the foe.
  if (next !== 'suspicious' && next !== 'searching') known.heeds = 0;
  // Unaware again, it remembers nothing.
  if (next === 'unaware') remember(known, NOWHERE, 0, 'none');
  return true;
}
