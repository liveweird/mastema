// Lights that a character carries, lets fall, throws and picks up. A light's place changes in this
// file alone. docs/design/light.md says the same in words.
import { ofCharacter, placeOf, type RunningCharacter } from './characters';
import type { RunningLight, RunningSim, SimRules } from './sim';
import { secondsToTicks } from './time';
import type { Point } from './world-query';

/** A torch in the air: straight to where something stops it, and from there straight down. */
export interface Throw {
  readonly from: Point;
  readonly stop: Point;
  readonly to: Point;
  /** The tick on which it left the hand. */
  readonly since: number;
}

/** How far in front of what stopped it a torch falls, in metres. */
const CLEAR = 0.05;

/** The light in the hand of a character, lit or not; `undefined` for one with a free hand. */
export function torchOf(sim: RunningSim, character: number): RunningLight | undefined {
  // A loop, for it is asked on every tick.
  for (const light of sim.lights) if (light.carriedBy === character) return light;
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
 * Lets what it carries fall straight down, where it burns on. Returns false when its hand is empty.
 * On the floor the light is nearer to its middle than its radius, so it never falls into a wall.
 */
export function letFall(sim: RunningSim, character: RunningCharacter, rules: SimRules): boolean {
  const light = torchOf(sim, character.id);
  if (!light) return false;
  hold(light, character);
  light.position.y = character.position.y + rules.combat.torch.lies;
  leaves(sim, character, light);
  return true;
}

const lengthOf = (a: Point, b: Point): number => {
  const x = b.x - a.x;
  const y = b.y - a.y;
  const z = b.z - a.z;
  return Math.sqrt(x * x + y * y + z * z);
};

/** The point `share` of the way from `a` to `b`. */
const between = (a: Point, b: Point, share: number): Point => ({
  x: a.x + (b.x - a.x) * share,
  y: a.y + (b.y - a.y) * share,
  z: a.z + (b.z - a.z) * share,
});

/**
 * Throws what it carries at the point it aims at, or straight ahead as far as it can. The first solid
 * thing on the way stops it, and it falls from there to whatever is under it. Returns false when its
 * hand is empty.
 */
export function throwTorch(sim: RunningSim, character: RunningCharacter, rules: SimRules): boolean {
  const light = torchOf(sim, character.id);
  if (!light) return false;
  const { lies, throw: thrown } = rules.combat.torch;
  const { position, facing, intent } = character;
  hold(light, character);
  const from = { ...light.position };
  const x = intent.aiming ? intent.aim.x - from.x : facing.x * thrown.range;
  const z = intent.aiming ? intent.aim.z - from.z : facing.z * thrown.range;
  const far = Math.sqrt(x * x + z * z);
  const share = far > thrown.range ? thrown.range / far : 1;
  const goal = { x: from.x + x * share, y: position.y + lies, z: from.z + z * share };

  const met = sim.world.ray(from, goal);
  let stop: Point = goal;
  let to: Point = goal;
  if (met !== Infinity) {
    const length = lengthOf(from, goal);
    stop = between(from, goal, Math.max(0, met - CLEAR / length));
    const under = sim.world.ray(stop, { x: stop.x, y: 0, z: stop.z });
    const ground = under === Infinity ? 0 : stop.y * (1 - under);
    const lying = { x: stop.x, y: ground + lies, z: stop.z };
    // On something high it may have come down lower than it lies. It gets up only where there is room.
    to = lying.y > stop.y && sim.world.ray(stop, lying) !== Infinity ? stop : lying;
  }
  light.thrown = { from, stop, to, since: sim.tick };
  leaves(sim, character, light);
  return true;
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

/** Puts a light where its carrier holds it. */
function hold(
  { position }: RunningLight,
  { position: feet, facing, stats }: RunningCharacter,
): void {
  const { forward, left, height } = stats.carry;
  // Seen from above, the left of one who faces x, z is z, -x.
  position.x = feet.x + forward * facing.x + left * facing.z;
  position.y = feet.y + height;
  position.z = feet.z + forward * facing.z - left * facing.x;
}

/** One tick of a throw. On its last the torch lies, and is heard. */
function fly(sim: RunningSim, light: RunningLight, thrown: Throw, ticks: number): void {
  const { from, stop, to, since } = thrown;
  const { position } = light;
  const share = Math.min(1, (sim.tick - since) / ticks);
  const across = lengthOf(from, stop);
  const down = lengthOf(stop, to);
  const gone = (across + down) * share;
  // Never a whole new point, for this runs every tick.
  const falls = gone > across;
  const a = falls ? stop : from;
  const b = falls ? to : stop;
  const length = falls ? down : across;
  const part = length > 0 ? Math.min(1, (falls ? gone - across : gone) / length) : 1;
  position.x = a.x + (b.x - a.x) * part;
  position.y = a.y + (b.y - a.y) * part;
  position.z = a.z + (b.z - a.z) * part;
  if (share < 1) return;
  position.x = to.x;
  position.y = to.y;
  position.z = to.z;
  light.thrown = null;
  light.landedAt = sim.tick;
}

/**
 * Brings every carried light to its carrier's place plus its carry, turned by the way it faces, and
 * every thrown one further on its way. `step` calls it every tick, so it allocates nothing.
 */
export function carryLights(sim: RunningSim): void {
  for (const light of sim.lights) {
    if (light.carriedBy !== null) hold(light, ofCharacter(sim.characters, light.carriedBy));
    else if (light.thrown && sim.rules) {
      fly(sim, light, light.thrown, secondsToTicks(sim.rules.combat.torch.throw.seconds));
    }
  }
}
