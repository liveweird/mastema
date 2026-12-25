// What each character notices of the others: the same rules for all, the Warrior too. Only contact,
// by sight, by hearing or by a hit, puts anything about another into what an observer keeps.
import { ofCharacter, type SimCharacter } from '../characters';
import type { RunningSim, Sim, SimRules } from '../sim';
import { secondsToTicks } from '../time';
import type { Point } from '../world-query';
import {
  advanceStage,
  type Awareness,
  copyAwareness,
  createAwareness,
  remember,
  type RunningAwareness,
  type StageTimes,
} from './awareness';
import { hears } from './hearing';
import { sees, writeDoing } from './sight';

export { seesArrow, seesPlace } from './places';

export {
  type Awareness,
  copyAwareness,
  createAwareness,
  type Doing,
  type Phase,
  type RunningAwareness,
  type Sense,
  type Stage,
} from './awareness';
export { soundDistance } from './hearing';
export { sightRange } from './sight';

/** A record for each character, by id, and `null` for the observer itself. */
type Records = readonly (RunningAwareness | null)[];

/** What one observer keeps. Plain data, all of it made at the start. */
export interface Senses {
  /** How late its brain learns of things, in ticks. */
  readonly reaction: number;
  /** Where it was put: where it goes back to when it gives up. */
  readonly post: Point;
  readonly now: Records;
  /**
   * Copies of `now` as it was at the end of each of the last `reaction + 1` ticks, each at its tick
   * modulo the length.
   */
  readonly ring: readonly Records[];
}

/** A dummy's personality states no reaction: it gets what there is, and keeps no past. */
const reactionOf = ({ personality }: SimCharacter): number =>
  personality.brain === 'utility' ? secondsToTicks(personality.reaction) : 0;

export function createSenses(characters: readonly SimCharacter[]): Senses[] {
  return characters.map((observer) => {
    const records = (): Records =>
      characters.map((other) => (other === observer ? null : createAwareness()));
    const reaction = reactionOf(observer);
    const { x, y, z } = observer.position;
    return {
      reaction,
      post: { x, y, z },
      now: records(),
      ring: Array.from({ length: reaction + 1 }, records),
    };
  });
}

/** Whether the observer stands on its post: the post lies under its body. */
function atPost({ position, stats }: SimCharacter, post: Point): boolean {
  const x = position.x - post.x;
  const z = position.z - post.z;
  return Math.sqrt(x * x + z * z) <= stats.radius;
}

function tell(sim: RunningSim, observer: number, other: number, known: Awareness): void {
  sim.events.push({ kind: 'noticed', character: observer, other, stage: known.stage });
}

/** What the observer sees and hears of one other on this tick, and where that leaves its stage. */
function look(
  sim: RunningSim,
  observer: SimCharacter,
  other: SimCharacter,
  known: RunningAwareness,
): void {
  // The dead notice nothing, and nobody notices them.
  const living = !observer.dead && !other.dead;
  known.seen = living && sees(sim, observer, other);
  known.heard = living && hears(sim.world, observer, other);
  if (known.seen || known.heard) {
    // A hit of this tick stays known as one: whoever lands it is nearly always heard as well.
    const hit = known.sense === 'hit' && known.tick === sim.tick;
    remember(known, other.position, sim.tick, hit ? 'hit' : known.seen ? 'sight' : 'hearing');
  }
  if (known.seen) {
    known.facing.x = other.facing.x;
    known.facing.z = other.facing.z;
    writeDoing(sim, other.id, known);
  } else {
    known.facing.x = 0;
    known.facing.z = 0;
    known.action = 'none';
    known.phase = 'none';
  }
}

// Scratch, made once so that a tick allocates nothing.
const times: StageTimes = { alertAfter: 0, searchAfter: 0, searchFor: 0 };

function writeTimes({ senses }: SimRules): StageTimes {
  times.alertAfter = secondsToTicks(senses.alertAfter);
  times.searchAfter = secondsToTicks(senses.searchAfter);
  times.searchFor = secondsToTicks(senses.searchFor);
  return times;
}

/** The senses, after the hits of the tick. */
export function stepSenses(sim: RunningSim): void {
  const { rules, characters } = sim;
  // Only a simulation with characters needs rules.
  if (!rules) return;
  const stageTimes = writeTimes(rules);
  let id = 0;
  for (const { post, now, ring } of sim.senses) {
    const observer = ofCharacter(characters, id);
    const slot = ring[sim.tick % ring.length];
    for (const other of characters) {
      const known = now[other.id];
      const kept = slot?.[other.id];
      if (!known || !kept) continue;
      look(sim, observer, other, known);
      if (!observer.dead && advanceStage(known, sim.tick, atPost(observer, post), stageTimes)) {
        tell(sim, id, other.id, known);
      }
      copyAwareness(known, kept);
    }
    id += 1;
  }
}

/**
 * A hit landed on `observer`, from `by`: it is alerted at once and knows where that came from. Combat
 * calls this when it resolves the hits, before the senses of the tick.
 */
export function senseHit(sim: RunningSim, observer: number, by: number): void {
  const known = ofCharacter(sim.senses, observer).now[by];
  if (!known || ofCharacter(sim.characters, observer).dead) return;
  remember(known, ofCharacter(sim.characters, by).position, sim.tick, 'hit');
  if (known.stage === 'alerted') return;
  known.stage = 'alerted';
  known.seenFor = 0;
  tell(sim, observer, by, known);
}

/** Whether `observer` sees or hears `other` now. Both are ids. */
export function hasNoticed(sim: Sim, observer: number, other: number): boolean {
  const known = ofCharacter((sim as RunningSim).senses, observer).now[other];
  return known ? known.seen || known.heard : false;
}

/**
 * What `observer` knows of `other` now, for the picture. It is the record itself and not a copy: the
 * next tick writes over it. A brain may not ask this, but only `recall`.
 */
export function awareness(sim: Sim, observer: number, other: number): Awareness {
  return kept(ofCharacter((sim as RunningSim).senses, observer).now, observer, other);
}

/** The record of one other in a list of them. */
function kept(records: Records | undefined, observer: number, other: number): RunningAwareness {
  const known = records?.[other];
  if (!known) throw new Error(`Character ${String(observer)} keeps nothing of ${String(other)}`);
  return known;
}

/**
 * What `observer` knew of `other` its reaction ago: all that a brain may read. It is a copy, written
 * into `out`. The ring writes over its own record on the next tick, so a brain that kept that would
 * see the present.
 */
export function recall(
  sim: Sim,
  observer: number,
  other: number,
  out: RunningAwareness = createAwareness(),
): Awareness {
  const { reaction, ring } = ofCharacter((sim as RunningSim).senses, observer);
  // Before there is that much past, slot 0 still holds what it started with.
  const tick = Math.max(0, sim.tick - reaction);
  copyAwareness(kept(ring[tick % ring.length], observer, other), out);
  return out;
}

/** What the senses keep about a character now, as a copy, for the debug hook. */
export function describeSenses(
  sim: Sim,
  character: number,
): {
  noticed: number[];
  reaction: number;
  post: Point;
  /** By the id of the other; `null` for the character itself. */
  others: (Awareness | null)[];
} {
  const { reaction, post, now } = ofCharacter((sim as RunningSim).senses, character);
  return {
    noticed: [...now.keys()].filter((other) => hasNoticed(sim, character, other)),
    reaction,
    post: { ...post },
    others: now.map(
      (known) => known && { ...known, place: { ...known.place }, facing: { ...known.facing } },
    ),
  };
}
