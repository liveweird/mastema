// The hash as it was before it was made faster: every byte by itself, and the keys of every object
// sorted anew. It is the measure that `hashSim` is held to, so it is a copy and not an import. What a
// run hashes may change with a new version of the rules, and then it changes here too.
import type { Sim } from '../../src';
import type { Rng } from '../../src/rng';
import type { RunningSim } from '../../src/sim';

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

export function hashByBytes(sim: Sim): number {
  const running = sim as RunningSim;
  const { tick, lights, characters, combat, senses, brains, effects, arrows, chance } = running;
  let hash = addNumber(OFFSET, tick);
  const { flames } = running;
  // The lights that wait to be lent are left out until a flame is used.
  for (const light of flames && !flames.used ? lights.slice(0, flames.spares[0]) : lights) {
    const { position, lit, brightness, flicker } = light;
    const { carriedBy, lastCarrier, thrown, landedAt, litBy } = light;
    hash = addValue(hash, [position, lit, brightness, flicker]);
    hash = addValue(hash, [carriedBy, lastCarrier, thrown, landedAt, litBy]);
    if (light.stowed) hash = addByte(hash, TAG.yes);
  }
  hash = addValue(hash, [characters, combat, senses, brains, effects, arrows, chance]);
  // Only a run with doorways has doors, so one without takes nothing here.
  const { doors } = running;
  if (doors) hash = addValue(hash, [doors.shut, doors.since, doors.known]);
  // And only one with a web across a way, which of them fire took.
  if (doors?.webs || doors?.things.some((thing) => thing >= 0)) hash = addValue(hash, doors.burned);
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
