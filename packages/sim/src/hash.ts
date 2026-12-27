// The whole state of a run as one number, to tell that two runs are the same.
import type { Rng } from './rng';
import type { RunningSim, Sim } from './sim';

/**
 * The version of the rules. Raise it with every change that makes the same setup and commands run
 * differently, and run `make fights-update`: a recording of another version is not replayed.
 * docs/design/simulation.md.
 */
export const RULES_VERSION = 27;

// FNV-1a, over bytes.
const OFFSET = 0x811c9dc5;
const PRIME = 0x01000193;
/** One byte before each value, so that values of different kinds cannot read as each other. */
const TAG = { number: 1, nan: 2, string: 3, no: 4, yes: 5, none: 6, list: 7, record: 8, rng: 9 };

const float = new DataView(new ArrayBuffer(8));

function addByte(hash: number, byte: number): number {
  return Math.imul(hash ^ byte, PRIME);
}

function addNumber(hash: number, value: number): number {
  // NaN has many patterns of bits, and engines differ in which they make.
  if (Number.isNaN(value)) return addByte(hash, TAG.nan);
  // Adding 0 turns -0 into 0: a command written to a file and read back has lost the sign.
  float.setFloat64(0, value + 0);
  let next = addByte(hash, TAG.number);
  for (let i = 0; i < 8; i += 1) next = addByte(next, float.getUint8(i));
  return next;
}

function addString(hash: number, text: string): number {
  let next = addNumber(addByte(hash, TAG.string), text.length);
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    next = addByte(addByte(next, code & 0xff), code >>> 8);
  }
  return next;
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
  const keys = Object.keys(record).sort();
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
  for (const light of lights) {
    const { position, lit, brightness, flicker } = light;
    const { carriedBy, lastCarrier, thrown, landedAt, litBy } = light;
    hash = addValue(hash, [position, lit, brightness, flicker]);
    hash = addValue(hash, [carriedBy, lastCarrier, thrown, landedAt, litBy]);
  }
  hash = addValue(hash, [characters, combat, senses, brains, effects, arrows, chance]);
  // Only a run with doorways has doors, so one without takes nothing here.
  const { doors } = running;
  if (doors) hash = addValue(hash, [doors.shut, doors.since, doors.known]);
  // And only one with an exit, who has left by it.
  if (running.exits) hash = addValue(hash, running.exits.left);
  // And only one with treasure, who has taken what.
  if (running.treasures) hash = addValue(hash, running.treasures.takenBy);
  return hash >>> 0;
}
