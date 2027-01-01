// The flasks of oil of a run (docs/design/combat.md#oil): one is thrown as a torch is, breaks where
// it comes down and leaves a pool, which is a thing that burns (`burnables.ts`). What has been thrown
// is kept here; whether and how a pool burns is kept with the things.
import type { Item, RoomFind } from '@mastema/contracts';

import type { Kindling } from './brain/view';
import { type Burnables, ignite, layPool, spill } from './burnables';
import { endOfWay, hold, placeOnWay, type Throw, type ThrowAim, wayOf } from './carried';
import { type CharacterSpawn, ofCharacter, placeOf, type RunningCharacter } from './characters';
import { holdsFlame } from './fires';
import { byPlace } from './flames';
import { kindleAsItLies } from './heat';
import { restOf } from './rest';
import { entersAt } from './ray';
import { soundDistance } from './senses/hearing';
import type { RunningSim, Sim, SimRules } from './sim';
import { TOUCH } from './sweep';
import { secondsToTicks } from './time';
import type { Box, Point } from './world-query';

/** A flask that has left a hand. Plain data, for the hash. */
export interface Flask {
  /** The id of its item. */
  readonly item: string;
  readonly way: Throw;
  /** The id of the one who threw it. */
  readonly by: number;
  /** Whether he held a lit torch as he did: its oil then burns as it lands. */
  readonly lit: boolean;
  /** The tick on which it broke, or -1 while it flies. */
  landedAt: number;
  /** The place of its pool among the things that burn, or -1 while it flies. */
  thing: number;
}

export interface Flasks {
  /** In the order in which they were thrown, those of one tick by where they were thrown to. */
  readonly thrown: Flask[];
}

/** How the item of this id is thrown. It throws for one that is not. */
function thrownAs(rules: SimRules | undefined, id: string): NonNullable<Item['throw']> {
  const thrown = rules?.items?.[id]?.throw;
  if (!thrown) throw new Error(`There is no flask ${id}`);
  return thrown;
}

/**
 * The flasks of a new run, or `null` for one without any, which hashes nothing of them. It throws
 * where there are more flasks, on its floors and carried, than pools of the kind that they spill:
 * nothing is made in a run.
 */
export function createFlasks(
  characters: readonly CharacterSpawn[],
  finds: readonly RoomFind[] = [],
  rules: SimRules | undefined,
  burnables: Burnables | null,
): Flasks | null {
  const all = [...finds.map(({ item }) => item), ...characters.flatMap((one) => one.carries ?? [])];
  const spilt = all.flatMap((id) => rules?.items?.[id]?.throw?.spills ?? []);
  for (const kind of spilt) {
    const pools = (burnables?.loose ?? []).filter(
      (thing) => burnables?.places[thing]?.kind.id === kind,
    );
    if (pools.length < spilt.filter((each) => each === kind).length) {
      throw new Error(`A run needs a pool of ${kind} for each flask that spills it`);
    }
  }
  return spilt.length > 0 ? { thrown: [] } : null;
}

/**
 * Whether one of two throws of a tick comes before the other: by where they go and from where, so that
 * who is listed first decides nothing.
 */
const isFirst = (a: Flask, b: Flask): boolean =>
  (byPlace(a.way.to, b.way.to) ||
    byPlace(a.way.from, b.way.from) ||
    Number(b.lit) - Number(a.lit)) < 0;

/** Throws a flask that it carries, which is spent as it leaves the hand. */
export function throwFlask(
  sim: RunningSim,
  character: RunningCharacter,
  rules: SimRules,
  item: string,
): void {
  const { finds, flasks, tick } = sim;
  const carried = finds?.carried[character.id];
  if (!carried || !flasks) return;
  carried.splice(carried.indexOf(item), 1);
  const from = { x: 0, y: 0, z: 0 };
  hold(from, character);
  const { range } = thrownAs(rules, item);
  const flask: Flask = {
    item,
    way: wayOf(sim, character, from, range, rules.combat.torch.lies),
    by: character.id,
    lit: holdsFlame(sim, character.id),
    landedAt: -1,
    thing: -1,
  };
  const { thrown } = flasks;
  let at = thrown.push(flask) - 1;
  for (let before = thrown[at - 1]; before; before = thrown[at - 1]) {
    if (before.way.since !== tick || !isFirst(flask, before)) break;
    thrown[at] = before;
    thrown[(at -= 1)] = flask;
  }
  sim.events.push({ kind: 'threw', character: character.id, item, at: placeOf(character) });
}

/** Writes into `out` where the pool of a flask lies that comes down at `to`: on what is under it. */
function poolPlace(
  sim: RunningSim,
  to: Point,
  out: { x: number; y: number; z: number },
): { x: number; y: number; z: number } {
  out.y = restOf(sim, to);
  out.x = to.x;
  out.z = to.z;
  return out;
}

// Scratch of `foreseeFlask`, which may be asked on every frame.
const hand = { x: 0, y: 0, z: 0 };
const halt = { x: 0, y: 0, z: 0 };
const landing = { x: 0, y: 0, z: 0 };

/**
 * Writes into `out` where the pool would lie of a flask of the item `item` that the character threw
 * on the next tick, at the point `aim` or with `null` straight ahead, and returns it. It goes by the
 * rules of the throw itself: the hand that he holds it in as he stands and faces now, the range, and
 * what is solid on the way. It writes nothing of the run and allocates nothing.
 */
export function foreseeFlask(
  sim: Sim,
  character: number,
  item: string,
  aim: ThrowAim,
  out: { x: number; y: number; z: number },
): { x: number; y: number; z: number } {
  const running = sim as RunningSim;
  const { rules } = running;
  const { range } = thrownAs(rules, item);
  const who = ofCharacter(running.characters, character);
  hold(hand, who);
  // A flask is thrown as a torch is, and as high as one lies.
  const lies = rules?.combat.torch.lies ?? 0;
  endOfWay(running, who, aim, hand, range, lies, halt, landing);
  return poolPlace(running, landing, out);
}

/** The first pool of a kind that is nowhere yet. */
function freePool(burnables: Burnables, kind: string): number {
  for (const thing of burnables.loose) {
    if (burnables.stage[thing] === 'away' && burnables.places[thing]?.kind.id === kind)
      return thing;
  }
  throw new Error(`There is no pool of ${kind} left`);
}

/** Breaks a flask where it has come down: its pool lies on what it rests on. */
function breaks(sim: RunningSim, flask: Flask): void {
  const { burnables, rules } = sim;
  if (!burnables) return;
  const { spills, noise } = thrownAs(rules, flask.item);
  const at = poolPlace(sim, flask.way.to, { x: 0, y: 0, z: 0 });
  const thing = freePool(burnables, spills);
  flask.landedAt = sim.tick;
  flask.thing = thing;
  spill(sim, thing, at);
  sim.events.push({ kind: 'spilt', character: flask.by, thing, noise, at });
  if (flask.lit) ignite(sim, thing, flask.by);
  else kindleAsItLies(sim, thing);
}

/** One tick of the flasks in the air: those that are at the end of their way break. */
export function stepFlasks(sim: RunningSim): void {
  const { flasks, rules, tick } = sim;
  if (!flasks) return;
  for (const flask of flasks.thrown) {
    if (flask.thing >= 0) continue;
    if (tick - flask.way.since < secondsToTicks(thrownAs(rules, flask.item).seconds)) continue;
    breaks(sim, flask);
  }
}

/** Whether a flask broke on this tick. */
export function hasBroken({ flasks, tick }: RunningSim): boolean {
  // A loop, and no list where there is none: it is asked on every tick.
  if (!flasks) return false;
  for (const { landedAt } of flasks.thrown) if (landedAt === tick) return true;
  return false;
}

/**
 * Where a flask of this thrower broke on this tick, if one with that hearing at `position` hears it
 * there, or `null`.
 */
export function brokenHeard(
  sim: RunningSim,
  by: number,
  position: Point,
  hearing: number,
): Point | null {
  const { flasks, burnables, rules, tick, world } = sim;
  if (!flasks) return null;
  for (const flask of flasks.thrown) {
    if (flask.landedAt !== tick || flask.by !== by) continue;
    const pool = burnables?.places[flask.thing]?.position;
    const reach = thrownAs(rules, flask.item).noise * hearing;
    if (pool && soundDistance(world, pool, position) <= reach) return pool;
  }
  return null;
}

// Scratch, made once so that a tick allocates nothing.
const raised = { x: 0, y: 0, z: 0 };

/** The middle of a pool, as high over it as a torch lies. */
function over({ x, y, z }: Point, { combat }: SimRules): Point {
  raised.x = x;
  raised.y = y + combat.torch.lies;
  raised.z = z;
  return raised;
}

/**
 * Whether oil keeps the box of a door from shutting: a pool that can still burn with its middle in it,
 * or a flask that flies through it. One that left a hand on this tick does not count yet, as a torch
 * does not.
 */
export function holdsOil(sim: RunningSim, box: Box): boolean {
  const { flasks, burnables, rules, tick } = sim;
  if (!flasks || !burnables || !rules) return false;
  for (const { way, thing } of flasks.thrown) {
    const { from, stop, to, since } = way;
    if (thing >= 0 || since === tick) continue;
    if (entersAt(from, stop, box) !== Infinity || entersAt(stop, to, box) !== Infinity) return true;
  }
  for (const thing of burnables.loose) {
    const stage = burnables.stage[thing];
    const position = burnables.places[thing]?.position;
    if (!position || (stage !== 'whole' && stage !== 'burning')) continue;
    const middle = over(position, rules);
    if (entersAt(middle, middle, box) !== Infinity) return true;
  }
  return false;
}

/** Lets down every pool that lies on nothing now, for a door has opened or a thing fallen apart. */
export function letDownPools(sim: RunningSim): void {
  const { burnables, rules } = sim;
  if (!burnables || !rules) return;
  for (const thing of burnables.loose) {
    const position = burnables.places[thing]?.position;
    if (!position || burnables.stage[thing] === 'away') continue;
    const onto = restOf(sim, over(position, rules));
    if (onto < position.y - TOUCH)
      layPool(burnables, thing, { x: position.x, y: onto, z: position.z });
  }
}

type Writable<T> = { -readonly [Key in keyof T]: T[Key] };

/**
 * Writes into the things that a brain knows where the pools of oil lie now, and whether each burns:
 * no other is anything to it. It knows where they lie as it knows the walls.
 */
export function placePools({ burnables }: RunningSim, kindling: readonly Kindling[]): void {
  if (!burnables || burnables.loose.length === 0) return;
  for (const known of kindling) {
    const { thing } = known;
    if (thing === undefined) continue;
    const stage = burnables.stage[thing];
    const flame = burnables.flames[thing];
    // Written field by field, so that a tick allocates nothing.
    const out = known as Writable<Kindling>;
    out.x = flame?.x ?? out.x;
    out.y = flame?.y ?? out.y;
    out.z = flame?.z ?? out.z;
    out.foot = burnables.places[thing]?.position.y ?? 0;
    out.there = stage === 'burning';
  }
}

/** A flask as the picture reads it. */
export interface FlaskState {
  /** The id of its item. */
  item: string;
  /** Where it is in the air, or where its pool lies. */
  readonly position: { x: number; y: number; z: number };
  flying: boolean;
  /** The place of its pool among the things that burn, or -1 while it flies. */
  thing: number;
}

/**
 * Writes how the flask stands that was thrown so many-th into `out`; `null` where there is no such
 * one. `position` is written anew.
 */
export function flaskOf(
  sim: Sim,
  place: number,
  out: FlaskState = { item: '', position: { x: 0, y: 0, z: 0 }, flying: true, thing: -1 },
): FlaskState | null {
  const { flasks, burnables, rules, tick } = sim as RunningSim;
  const flask = flasks?.thrown[place];
  if (!flask) return null;
  out.item = flask.item;
  out.flying = flask.thing < 0;
  out.thing = flask.thing;
  const pool = burnables?.places[flask.thing]?.position;
  if (pool) Object.assign(out.position, pool);
  else {
    const ticks = secondsToTicks(thrownAs(rules, flask.item).seconds);
    placeOnWay(flask.way, tick, ticks, out.position);
  }
  return out;
}
