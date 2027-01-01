// The whole state of a run as one number, to tell that two runs are the same.
import type { Rng } from './rng';
import type { RunningSim, Sim } from './sim';

/**
 * The version of the rules. Raise it with every change that makes the same setup and commands run
 * differently, and run `make fights-update`: a recording of another version is not replayed.
 * docs/design/simulation.md.
 */
export const RULES_VERSION = 62;

// FNV-1a, over bytes. A game takes a hash once a second in the middle of a tick, so not every byte
// is walked: one that is 0 only multiplies, and most are 0. The numbers are those of a walk over
// every byte (test/reference/hash-by-bytes.ts).
const OFFSET = 0x811c9dc5;
const PRIME = 0x01000193;
/** Its powers: what so many bytes multiply by when all but the first are 0. */
const PRIME_2 = Math.imul(PRIME, PRIME);
const PRIME_4 = Math.imul(PRIME_2, PRIME_2);
const PRIME_9 = Math.imul(Math.imul(PRIME_4, PRIME_4), PRIME);
/** One byte before each value, so that values of different kinds cannot read as each other. */
const TAG = { number: 1, nan: 2, string: 3, no: 4, yes: 5, none: 6, list: 7, record: 8, rng: 9 };

const float = new Float64Array(1);
/** The same 8 bytes as two halves. Every machine that a browser runs on puts the low one first. */
const halves = new Uint32Array(float.buffer);

function addByte(hash: number, byte: number): number {
  return Math.imul(hash ^ byte, PRIME);
}

/** Four bytes, the highest first. */
function addHalf(hash: number, half: number): number {
  if (half === 0) return Math.imul(hash, PRIME_4);
  let next = Math.imul(hash ^ (half >>> 24), PRIME);
  next = Math.imul(next ^ ((half >>> 16) & 0xff), PRIME);
  next = Math.imul(next ^ ((half >>> 8) & 0xff), PRIME);
  return Math.imul(next ^ (half & 0xff), PRIME);
}

function addNumber(hash: number, value: number): number {
  // This takes -0 for 0 too: a command written to a file and read back has lost the sign.
  if (value === 0) return Math.imul(hash ^ TAG.number, PRIME_9);
  // NaN has many patterns of bits, and engines differ in which they make.
  if (Number.isNaN(value)) return addByte(hash, TAG.nan);
  float[0] = value;
  return addHalf(addHalf(addByte(hash, TAG.number), halves[1] ?? 0), halves[0] ?? 0);
}

function addString(hash: number, text: string): number {
  let next = addNumber(addByte(hash, TAG.string), text.length);
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    // The low byte, then the high one, which is 0 in every key.
    next =
      code < 0x100
        ? Math.imul(next ^ code, PRIME_2)
        : addByte(addByte(next, code & 0xff), code >>> 8);
  }
  return next;
}

/** The keys of a kind of object as it holds them, and in order. */
interface Shape {
  readonly held: readonly string[];
  readonly sorted: readonly string[];
}

/** The shapes met so far, by their first key. The state has some fifty in all. */
const shapes = new Map<string, Shape[]>();

function isSame(one: readonly string[], other: readonly string[]): boolean {
  if (one.length !== other.length) return false;
  for (let i = 0; i < one.length; i += 1) if (one[i] !== other[i]) return false;
  return true;
}

/** The keys of the object in order, sorted once for each shape. */
function keysOf(record: object): readonly string[] {
  const held = Object.keys(record);
  const [first] = held;
  if (first === undefined) return held;
  let alike = shapes.get(first);
  if (!alike) {
    alike = [];
    shapes.set(first, alike);
  }
  for (const shape of alike) if (isSame(shape.held, held)) return shape.sorted;
  const sorted = held.toSorted();
  alike.push({ held, sorted });
  return sorted;
}

function addObject(hash: number, value: object): number {
  if (Array.isArray(value)) {
    let next = addNumber(addByte(hash, TAG.list), value.length);
    for (const item of value) next = addValue(next, item);
    return next;
  }
  // A generator: what counts is where its sequence has got to.
  if ('state' in value && typeof value.state === 'function') {
    return addNumber(addByte(hash, TAG.rng), (value as Rng).state());
  }
  // A Map, a Set or an object of a class can hold state that no key shows.
  if (Object.getPrototypeOf(value) !== Object.prototype) {
    throw new Error('The simulation cannot hash an object that is not plain data');
  }
  const record = value as Readonly<Record<string, unknown>>;
  const keys = keysOf(record);
  let next = addNumber(addByte(hash, TAG.record), keys.length);
  for (const key of keys) next = addValue(addString(next, key), record[key]);
  return next;
}

function addValue(hash: number, value: unknown): number {
  switch (typeof value) {
    case 'number':
      return addNumber(hash, value);
    case 'string':
      return addString(hash, value);
    case 'boolean':
      return addByte(hash, value ? TAG.yes : TAG.no);
    case 'undefined':
      return addByte(hash, TAG.none);
    case 'object':
      return value === null ? addByte(hash, TAG.none) : addObject(hash, value);
    default:
      throw new Error(`The simulation cannot hash a ${typeof value}`);
  }
}

/**
 * A whole number of 32 bits that stands for the state of the run: the tick, the lights, the
 * characters, what combat, senses and brains keep, the effects, the arrows and the generator for
 * rules. Two runs that differ in any of it give, in all likelihood, different numbers. The world, the
 * rules and the events of the tick are left out.
 */
export function hashSim(sim: Sim): number {
  const running = sim as RunningSim;
  const { tick, lights, characters, combat, senses, brains, effects, arrows, chance } = running;
  let hash = addNumber(OFFSET, tick);
  // The spare lights come last, and until a flame is used they are as the setup has them.
  const { flames } = running;
  const own = flames && !flames.used ? (flames.spares[0] ?? lights.length) : lights.length;
  for (let place = 0; place < own; place += 1) {
    const light = lights[place];
    if (!light) continue;
    const { position, lit, brightness, flicker } = light;
    const { carriedBy, lastCarrier, thrown, landedAt, litBy } = light;
    hash = addValue(hash, [position, lit, brightness, flicker]);
    hash = addValue(hash, [carriedBy, lastCarrier, thrown, landedAt, litBy]);
    // Only what is put away says so, that a run without one stays as it was.
    if (light.stowed) hash = addByte(hash, TAG.yes);
  }
  hash = addValue(hash, [characters, combat, senses, brains, effects, arrows, chance]);
  // Only a run with doorways has doors, so one without takes nothing here.
  const { doors } = running;
  if (doors) hash = addValue(hash, [doors.shut, doors.since, doors.known]);
  // And only one with a web across a way or a door that can burn, which of them fire took.
  if (doors?.webs || doors?.things.some((thing) => thing >= 0)) {
    hash = addValue(hash, doors.burned);
  }
  // And only one with an exit, who has left by it.
  if (running.exits) hash = addValue(hash, running.exits.left);
  // And only one with treasure, who has taken what.
  if (running.treasures) hash = addValue(hash, running.treasures.takenBy);
  // And only one with webs over things, what has become of them.
  const { webbed } = running;
  if (webbed) hash = addValue(hash, [webbed.whole, webbed.since, webbed.burned]);
  // And only one with things that burn, how each stands.
  const { burnables } = running;
  if (burnables) {
    const { stage, since, fuel, light, by, warmth } = burnables;
    hash = addValue(hash, [stage, since, fuel, light, by, warmth]);
  }
  // And only one with a flask, where each pool lies and what was thrown.
  if (burnables && burnables.loose.length > 0) {
    for (const thing of burnables.loose) hash = addValue(hash, burnables.places[thing]?.position);
    hash = addValue(hash, running.flasks?.thrown);
  }
  // And only one in which a flame was used, whose the spare lights are and who stands in flames.
  if (flames?.used) {
    const { spares, host, swell, since, last, at, felt, from, reach, first, known } = flames;
    hash = addValue(hash, [host, swell, since, last, at, felt, from, reach, first, known]);
    for (const place of spares) hash = addValue(hash, lights[place]?.burnsOn);
  }
  // And only one in which an arrow was loosed burning, which arrows burn and whose they were.
  if (flames?.arrows.used) hash = addValue(hash, [flames.arrows.until, flames.arrows.by]);
  // And only one with finds, or whose characters carry items, what each carries and who has taken
  // which.
  if (running.finds) {
    hash = addValue(hash, running.finds.carried);
    hash = addValue(hash, running.finds.takenBy);
  }
  // And only one with a bearer, what each knows of the dark lights.
  if (running.tending) hash = addValue(hash, running.tending.known);
  return hash >>> 0;
}
