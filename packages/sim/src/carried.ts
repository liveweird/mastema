// Lights that a character carries, puts away, lets fall, throws and picks up. A light's place changes
// in this file alone. docs/design/light.md says the same in words.
import { ofCharacter, placeOf, type RunningCharacter } from './characters';
import { goOut } from './fires';
import type { SimLight } from './light';
import { restOf } from './rest';
import type { RunningLight, RunningSim, SimRules } from './sim';
import { TOUCH } from './sweep';
import { secondsToTicks } from './time';
import type { Point } from './world-query';

/**
 * What is in the air, a torch or a flask of oil (`flasks.ts`): straight to where something stops it,
 * and from there straight down.
 */
export interface Throw {
  readonly from: Point;
  readonly stop: Point;
  readonly to: Point;
  /** The tick on which it left the hand. */
  readonly since: number;
}

/** How far in front of what stopped it a thrown thing falls, in metres. */
const CLEAR = 0.05;

/**
 * In whose hand a light is; `null` for one that is in nobody's, as one that its owner has put away.
 * `carriedBy` alone says whose it is.
 */
export const inHandOf = ({ carriedBy, stowed }: SimLight): number | null =>
  stowed ? null : carriedBy;

/**
 * The light in the hand of a character, lit or not; `undefined` for one with a free hand. The one
 * question of what is in the hand: a torch that is put away is not.
 */
export function torchOf(sim: RunningSim, character: number): RunningLight | undefined {
  // A loop, for it is asked on every tick.
  for (const light of sim.lights) if (inHandOf(light) === character) return light;
  return undefined;
}

/** The torch that a character has put away, or `undefined`. */
export function stowedOf(sim: RunningSim, character: number): RunningLight | undefined {
  for (const light of sim.lights) {
    if (light.stowed && light.carriedBy === character) return light;
  }
  return undefined;
}

/**
 * Puts the torch in its hand away, which puts it out, or takes the one that it has put away into its
 * hand, dark as it is. Nothing where it has neither.
 */
export function swapTorch(sim: RunningSim, character: RunningCharacter): void {
  const { id } = character;
  const light = torchOf(sim, id) ?? stowedOf(sim, id);
  if (!light) return;
  const quenched = !light.stowed && light.lit;
  light.stowed = !light.stowed;
  if (light.stowed) goOut(light);
  sim.events.push({
    kind: 'swapped',
    character: id,
    light: sim.lights.indexOf(light),
    stowed: light.stowed,
    quenched,
    at: placeOf(character),
  });
}

/** Whom a light goes with: in whose hand it is, or on whom it burns; `null` for nobody. */
export const bearerOf = ({ carriedBy, burnsOn }: RunningLight): number | null =>
  carriedBy ?? burnsOn;

/**
 * Who let go of the light at this place on this tick, or threw it; `undefined` for nobody. The hands
 * act in the order of the list, so what one asks for must not turn on a torch that another has just
 * let go of.
 */
export function leftBy({ events }: RunningSim, place: number): number | undefined {
  // A loop, for one who asks on every frame allocates nothing.
  for (const event of events) {
    if (event.kind === 'dropped' && event.light === place) return event.character;
  }
  return undefined;
}

/** Takes a light out of the hand and tells of it. */
function leaves(sim: RunningSim, { id }: RunningCharacter, light: RunningLight): void {
  light.carriedBy = null;
  sim.events.push({
    kind: 'dropped',
    character: id,
    light: sim.lights.indexOf(light),
    at: placeOf(ofCharacter(sim.characters, id)),
  });
}

/**
 * Lets what it carries fall straight down, onto what is under its own place, where it burns on. So
 * one held over a pit lies at the bottom of it. Returns false when its hand is empty. The light is
 * nearer to the middle of its carrier than his radius, so it is never in a wall.
 */
export function letFall(sim: RunningSim, character: RunningCharacter, rules: SimRules): boolean {
  const light = torchOf(sim, character.id);
  if (!light) return false;
  hold(light.position, character);
  light.position.y = restOf(sim, light.position) + rules.combat.torch.lies;
  leaves(sim, character, light);
  return true;
}

const lengthOf = (a: Point, b: Point): number => {
  const x = b.x - a.x;
  const y = b.y - a.y;
  const z = b.z - a.z;
  return Math.sqrt(x * x + y * y + z * z);
};

/** The point that one aims at on the floor, or `null` for none: he then throws straight ahead. */
export type ThrowAim = { readonly x: number; readonly z: number } | null;

/**
 * Writes where a throw of what `thrower` has at `from` goes: at `aim`, level with his feet, or
 * straight ahead as far as `range`, into `stop` where the first solid thing on the way stops it, and
 * into `to` where it comes to lie, `lies` over what is under that. It writes nothing of the run and
 * allocates nothing, so that a throw can be asked about before it is made.
 */
export function endOfWay(
  sim: RunningSim,
  { position, facing }: RunningCharacter,
  aim: ThrowAim,
  from: Point,
  range: number,
  lies: number,
  stop: { x: number; y: number; z: number },
  to: { x: number; y: number; z: number },
): void {
  const x = aim ? aim.x - from.x : facing.x * range;
  const z = aim ? aim.z - from.z : facing.z * range;
  const far = Math.sqrt(x * x + z * z);
  const share = far > range ? range / far : 1;
  stop.x = from.x + x * share;
  stop.y = position.y + lies;
  stop.z = from.z + z * share;

  const met = sim.world.ray(from, stop);
  if (met !== Infinity) {
    const before = Math.max(0, met - CLEAR / lengthOf(from, stop));
    stop.x = from.x + (stop.x - from.x) * before;
    stop.y = from.y + (stop.y - from.y) * before;
    stop.z = from.z + (stop.z - from.z) * before;
  }
  to.x = stop.x;
  to.y = restOf(sim, stop) + lies;
  to.z = stop.z;
  // On something high it may have come down lower than it lies. It gets up only where there is room.
  if (to.y > stop.y && sim.world.ray(stop, to) !== Infinity) to.y = stop.y;
}

/**
 * The way of what a character throws from `from`, which it keeps, on this tick: at the point that he
 * aims at, as `endOfWay` says.
 */
export function wayOf(
  sim: RunningSim,
  character: RunningCharacter,
  from: Point,
  range: number,
  lies: number,
): Throw {
  const { aiming, aim } = character.intent;
  const stop = { x: 0, y: 0, z: 0 };
  const to = { x: 0, y: 0, z: 0 };
  endOfWay(sim, character, aiming ? aim : null, from, range, lies, stop, to);
  return { from, stop, to, since: sim.tick };
}

/** Throws what it carries from its hand, as `wayOf` says. Returns false when its hand is empty. */
export function throwTorch(sim: RunningSim, character: RunningCharacter, rules: SimRules): boolean {
  const light = torchOf(sim, character.id);
  if (!light) return false;
  const { lies, throw: thrown } = rules.combat.torch;
  hold(light.position, character);
  light.thrown = wayOf(sim, character, { ...light.position }, thrown.range, lies);
  leaves(sim, character, light);
  return true;
}

/**
 * Writes into `out` where a throw that lasts `ticks` is on the tick `tick`, and returns whether it
 * has come to the end of its way. It allocates nothing.
 */
export function placeOnWay(
  { from, stop, to, since }: Throw,
  tick: number,
  ticks: number,
  out: { x: number; y: number; z: number },
): boolean {
  const share = Math.min(1, (tick - since) / ticks);
  if (share >= 1) {
    out.x = to.x;
    out.y = to.y;
    out.z = to.z;
    return true;
  }
  const across = lengthOf(from, stop);
  const down = lengthOf(stop, to);
  const gone = (across + down) * share;
  const falls = gone > across;
  const a = falls ? stop : from;
  const b = falls ? to : stop;
  const length = falls ? down : across;
  const part = length > 0 ? Math.min(1, (falls ? gone - across : gone) / length) : 1;
  out.x = a.x + (b.x - a.x) * part;
  out.y = a.y + (b.y - a.y) * part;
  out.z = a.z + (b.z - a.z) * part;
  return false;
}

/**
 * Lets a torch that nobody holds come down when nothing holds it up any more, at once as one that is
 * let go does, and counts that as a landing, so that it is heard. Only a door that opens and a thing
 * that falls apart take away what held one.
 */
function comeDown(sim: RunningSim, light: RunningLight, rules: SimRules): void {
  const onto = restOf(sim, light.position) + rules.combat.torch.lies;
  // Never up: one that had no room to get up lies lower than that.
  if (onto >= light.position.y - TOUCH) return;
  light.position.y = onto;
  light.landedAt = sim.tick;
}

/** Lets down every torch that lies on nothing now, for a door has opened or a thing fallen apart. */
export function letDownTorches(sim: RunningSim, rules: SimRules): void {
  for (const light of sim.lights) {
    // A light that nobody ever held is fixed where it is.
    if (light.lastCarrier === null || light.carriedBy !== null || light.thrown) continue;
    comeDown(sim, light, rules);
  }
}

/** Puts a light that lies on the floor into a hand. */
export function pickUp(sim: RunningSim, character: RunningCharacter, light: RunningLight): void {
  light.carriedBy = character.id;
  light.lastCarrier = character.id;
  sim.events.push({
    kind: 'took',
    character: character.id,
    item: 'torch',
    at: placeOf(character),
  });
}

/** Moves a light that nobody holds to a place, and it stands there. */
export function standAt({ position }: RunningLight, at: Point): void {
  position.x = at.x;
  position.y = at.y;
  position.z = at.z;
}

/** Takes a light that nobody holds one step on, straight towards a place, and no further than it. */
export function glideTo(light: RunningLight, to: Point, step: number): void {
  const { position } = light;
  const far = lengthOf(position, to);
  if (far <= step) {
    standAt(light, to);
    return;
  }
  // Never a whole new point, for this may run every tick.
  const share = step / far;
  position.x += (to.x - position.x) * share;
  position.y += (to.y - position.y) * share;
  position.z += (to.z - position.z) * share;
}

/**
 * Writes where a character holds a light, and where one burns on him: nearer to his middle than his
 * radius, so it is never in a wall.
 */
export function hold(
  out: { x: number; y: number; z: number },
  { position: feet, facing, stats }: RunningCharacter,
): void {
  const { forward, left, height } = stats.carry;
  // Seen from above, the left of one who faces x, z is z, -x.
  out.x = feet.x + forward * facing.x + left * facing.z;
  out.y = feet.y + height;
  out.z = feet.z + forward * facing.z - left * facing.x;
}

/** One tick of a throw. On its last the torch lies, and is heard. */
function fly(sim: RunningSim, light: RunningLight, thrown: Throw, rules: SimRules): void {
  const ticks = secondsToTicks(rules.combat.torch.throw.seconds);
  if (!placeOnWay(thrown, sim.tick, ticks, light.position)) return;
  light.thrown = null;
  light.landedAt = sim.tick;
  // It was to lie on the top of a door, and that may have opened meanwhile.
  comeDown(sim, light, rules);
}

/**
 * Brings every light that is carried, or that burns on somebody, to his place plus his carry, turned
 * by the way he faces, and every thrown one further on its way. `step` calls it every tick, so it
 * allocates nothing.
 */
export function carryLights(sim: RunningSim): void {
  for (const light of sim.lights) {
    const by = bearerOf(light);
    if (by !== null) hold(light.position, ofCharacter(sim.characters, by));
    else if (light.thrown && sim.rules) fly(sim, light, light.thrown, sim.rules);
  }
}
