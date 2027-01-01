// What each character notices of the others: the same rules for all, the Warrior too. Only contact,
// by sight, by hearing or by a hit, puts anything about another into what an observer keeps.
import { ofCharacter, type SimCharacter } from '../characters';
import { brokenHeard, hasBroken } from '../flasks';
import type { RunningLight, RunningSim, Sim, SimRules } from '../sim';
import { moreThanStep } from '../sweep';
import { secondsToTicks } from '../time';
import type { Point } from '../world-query';
import {
  advanceStage,
  type Awareness,
  copyAwareness,
  createAwareness,
  isBlank,
  remember,
  type RunningAwareness,
  type StageTimes,
} from './awareness';
import { readSigns } from './calls';
import { noteDoors } from './doors';
import { noteFires } from './fires';
import { isBeyond } from './far';
import { hears, soundDistance } from './hearing';
import { createNoted, type NotedLight, noteLights, stirLights } from './lights';
import { farthestSight, levelOn, sees, UNASKED, writeDoing } from './sight';
import { noteDark } from './tending';

export { knowsFires, type SeenFires } from './fires';
export { seesArrow, seesPlace } from './places';
export { createStirred, flareUp, seesSnuffable, type Stirred } from './lights';
export { createTending, type DarkSeen, knowsDark, type Tending } from './tending';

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
  /** For each other, how much later still it reads him now, for the poor light on him, in ticks. */
  readonly late: number[];
  /** For each other, the tick up to which it has read him: it never goes back. */
  readonly read: number[];
  /** What it keeps of each light. */
  readonly lights: NotedLight[];
  /** Where it was put: where it goes back to when it gives up. */
  readonly post: Point;
  readonly now: Records;
  /**
   * Copies of `now` as it was at the end of each of the last ticks, as many as it ever reads back and
   * one more, each at its tick modulo the length.
   */
  readonly ring: readonly Records[];
}

/** A dummy's personality states no reaction: it gets what there is, and keeps no past. */
const reactionOf = ({ personality }: SimCharacter): number =>
  personality.brain === 'utility' ? secondsToTicks(personality.reaction) : 0;

/** How much later than that it reads one who stands in the dark, in ticks. */
const latestOf = ({ personality, stats }: SimCharacter): number =>
  personality.brain === 'utility' ? secondsToTicks(stats.sight.readsLate) : 0;

export function createSenses(
  characters: readonly SimCharacter[],
  lights: readonly RunningLight[] = [],
): Senses[] {
  return characters.map((observer) => {
    const records = (): Records =>
      characters.map((other) => (other === observer ? null : createAwareness()));
    const reaction = reactionOf(observer);
    const { x, y, z } = observer.position;
    return {
      reaction,
      late: characters.map(() => 0),
      read: characters.map(() => 0),
      lights: createNoted(lights),
      post: { x, y, z },
      now: records(),
      ring: Array.from({ length: reaction + latestOf(observer) + 1 }, records),
    };
  });
}

/** Whether the observer stands on its post: the post lies under its body, within a step of its feet. */
function atPost({ position, stats }: SimCharacter, post: Point): boolean {
  const x = position.x - post.x;
  const z = position.z - post.z;
  const level = !moreThanStep(position.y, post.y) && !moreThanStep(post.y, position.y);
  return level && Math.sqrt(x * x + z * z) <= stats.radius;
}

function tell(sim: RunningSim, observer: number, other: number, known: Awareness): void {
  sim.events.push({ kind: 'noticed', character: observer, other, stage: known.stage });
}

/**
 * Where what one other threw comes down on this tick, a torch or a flask, if the observer hears it
 * there, or `null`.
 */
function thudOf(sim: RunningSim, { position, stats }: SimCharacter, other: number): Point | null {
  const { lights, rules, tick, world } = sim;
  const reach = (rules?.combat.torch.throw.noise ?? 0) * stats.hearing;
  for (const light of lights) {
    if (light.landedAt !== tick || light.lastCarrier !== other) continue;
    if (soundDistance(world, light.position, position) <= reach) return light.position;
  }
  return brokenHeard(sim, other, position, stats.hearing);
}

/** Whether a character has landed on this tick. */
function cameDown(sim: RunningSim, id: number): boolean {
  for (const event of sim.events)
    if (event.kind === 'landed' && event.character === id) return true;
  return false;
}

/**
 * What the observer sees and hears of one other on this tick, and where that leaves its stage.
 * `landed` says whether a torch or a flask came down on this tick.
 */
function look(
  sim: RunningSim,
  observer: SimCharacter,
  other: SimCharacter,
  known: RunningAwareness,
  landed: boolean,
): void {
  // The dead notice nothing, and nobody notices them. But one that a fall kills is heard as it lands.
  const living = !observer.dead && !other.dead;
  const thumps = other.dead && !observer.dead && cameDown(sim, other.id);
  known.seen = living && sees(sim, observer, other);
  known.heard = (living || thumps) && hears(sim.world, observer, other);
  // A body that lies is found by the sight rule, now or later.
  if (other.dead && !observer.dead && known.fell === 0 && sees(sim, observer, other)) {
    known.fell = sim.tick;
  }
  if (known.seen || known.heard) {
    // A hit of this tick stays known as one, also where he who landed it is seen or heard as well.
    const hit = known.sense === 'hit' && known.tick === sim.tick;
    remember(known, other.position, sim.tick, hit ? 'hit' : known.seen ? 'sight' : 'hearing');
  }
  // What a torch that he threw makes heard is heard where it fell. That is how one is led astray.
  const silent = landed && living && !known.seen && !known.heard;
  const thud = silent ? thudOf(sim, observer, other.id) : null;
  if (thud) {
    known.heard = true;
    remember(known, thud, sim.tick, 'hearing');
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

/** How much later than its reaction one is read who is seen at this light level, in ticks. */
const lateBy = (latest: number, level: number, fullFrom: number): number =>
  level >= fullFrom ? 0 : Math.round(latest * (1 - level / fullFrom));

/** The tick as of which a brain knows of one other, when it asks on the tick `tick`. */
const readable = ({ reaction, late, read }: Senses, other: number, tick: number): number =>
  Math.max(read[other] ?? 0, tick - reaction - (late[other] ?? 0));

/** The senses, after the hits of the tick. */
export function stepSenses(sim: RunningSim): void {
  const { rules, characters } = sim;
  // Only a simulation with characters needs rules.
  if (!rules) return;
  const stageTimes = writeTimes(rules);
  sim.levels.fill(UNASKED);
  // The lights are stirred first, whatever a flask does.
  const torchLanded = stirLights(sim);
  const landed = hasBroken(sim) || torchLanded;
  let id = 0;
  for (const senses of sim.senses) {
    const { post, now, ring, lights, late, read } = senses;
    const observer = ofCharacter(characters, id);
    const slot = ring[sim.tick % ring.length];
    const latest = latestOf(observer);
    if (!observer.dead) {
      noteLights(sim, observer, lights);
      // After the lights, for a fire that it has seen on this tick is noted there.
      noteFires(sim, observer, lights);
      noteDoors(sim, observer);
      noteDark(sim, observer, post);
    }
    const sightFar = farthestSight(observer.stats.sight);
    for (const other of characters) {
      const known = now[other.id];
      if (!known) continue;
      // What its brain has read on this tick, it does not read again as it was before.
      read[other.id] = readable(senses, other.id, sim.tick);
      // Of one far off of whom it holds nothing, a look would write what is there already. A torch
      // that lands may be heard wherever its thrower is.
      if (!landed && isBlank(known) && isBeyond(observer, other, sightFar)) {
        late[other.id] = 0;
        continue;
      }
      look(sim, observer, other, known, landed);
      const poor = known.seen && latest > 0;
      late[other.id] = poor ? lateBy(latest, levelOn(sim, other), rules.senses.readsFullFrom) : 0;
    }
    if (!observer.dead) readSigns(sim, observer, now, lights, rules, tell);
    const home = atPost(observer, post);
    for (const other of characters) {
      const known = now[other.id];
      const kept = slot?.[other.id];
      if (!known || !kept) continue;
      // A blank record has no stage to move on, and once all that the ring holds of it is blank,
      // there is nothing to copy either.
      const pair = id * characters.length + other.id;
      const blanks = isBlank(known) ? (sim.blanks[pair] ?? 0) : -1;
      if (blanks >= ring.length) continue;
      sim.blanks[pair] = blanks + 1;
      if (!observer.dead && advanceStage(known, sim.tick, home, stageTimes)) {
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
  known.heeds = 0;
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
 * What `observer` knows of `other` now, for the picture and the hits. It is the record itself and not
 * a copy: the next tick writes over it. A brain may not ask this, but only `recall`.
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
 * What `observer` knew of `other` its reaction ago, and in poor light a little longer ago: all that a
 * brain may read. It is a copy, written
 * into `out`. The ring writes over its own record on the next tick, so a brain that kept that would
 * see the present.
 */
export function recall(
  sim: Sim,
  observer: number,
  other: number,
  out: RunningAwareness = createAwareness(),
): Awareness {
  const { ring } = ofCharacter((sim as RunningSim).senses, observer);
  // Before there is that much past, slot 0 still holds what it started with.
  const tick = recalledAt(sim, observer, other);
  copyAwareness(kept(ring[tick % ring.length], observer, other), out);
  return out;
}

/**
 * The tick as of which `recall` tells `observer` of `other`. What was written at the end of a tick can
 * be read on the next at the soonest.
 */
export function recalledAt(sim: Sim, observer: number, other: number): number {
  const senses = ofCharacter((sim as RunningSim).senses, observer);
  return Math.max(0, Math.min(sim.tick - 1, readable(senses, other, sim.tick)));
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
  /** By the place of the light. */
  lights: Readonly<NotedLight>[];
} {
  const { reaction, post, now, lights } = ofCharacter((sim as RunningSim).senses, character);
  return {
    noticed: [...now.keys()].filter((other) => hasNoticed(sim, character, other)),
    reaction,
    post: { ...post },
    others: now.map(
      (known) => known && { ...known, place: { ...known.place }, facing: { ...known.facing } },
    ),
    lights: lights.map((light) => ({ ...light })),
  };
}
