// How a character turns and walks. It moves along a straight line, slides along what it meets and
// stops at the others. Nobody is pushed. What combat allows of this, it says through `steer`.
// docs/design/simulation.md says the same in words.
import { cosDegrees, sinDegrees, unitOf } from './angles';
import type { RunningCharacter } from './characters';
import { steer, type Steering } from './combat/steering';
import type { Pace } from './commands';
import type { RunningSim, SimRules } from './sim';
import { TICKS_PER_SECOND } from './time';
import type { SweepHit } from './world-query';

/** How far a body holds itself from what it meets, in metres, square to the surface. */
const CLEARANCE = 0.01;
/** The most sweeps of one move. Each after the first slides along what the one before met. */
const SWEEPS = 3;
/** How deep a move must go towards another body to be stopped by it: rounding goes no deeper. */
const TOUCH = 1e-9;
/** A run at exactly the run angle counts as within it, whatever the rounding. */
const ROUNDING = 1e-9;
/** A tick's move shorter than this, in metres, is standing still. */
const STILL = 1e-6;

const NOISE = { sneak: 'sneaking', walk: 'walking', run: 'running' } as const;

// Scratch for one sweep, made once so that a tick allocates nothing.
const body = { radius: 0, height: 0 };
const to = { x: 0, y: 0, z: 0 };
const hit: SweepHit = { fraction: 0, normalX: 0, normalZ: 0 };
const towards = { x: 0, z: 0 };
const steering: Steering = { turns: false, x: 0, z: 0, walkShare: null };

/**
 * The shape that is swept for a character: its body grown by the clearance. What this shape only
 * touches, the body stays 1 cm clear of, square to the surface and whatever the angle of the move.
 */
function sweptShape({ stats }: RunningCharacter): typeof body {
  body.radius = stats.radius + CLEARANCE;
  body.height = stats.height;
  return body;
}

/** How near the middles of two bodies may come. */
const reach = (a: RunningCharacter, b: RunningCharacter): number =>
  a.stats.radius + b.stats.radius + CLEARANCE;

/** Whether a new character stands clear of the boxes and of everyone before it. */
export function hasRoom(sim: RunningSim, character: RunningCharacter): boolean {
  const { position } = character;
  return (
    !sim.world.sweep(sweptShape(character), position, position, hit) &&
    sim.characters.slice(0, character.id).every((other) => {
      const x = other.position.x - position.x;
      const z = other.position.z - position.z;
      return Math.sqrt(x * x + z * z) >= reach(character, other);
    })
  );
}

/**
 * Lowers `hit` to the moment, as a share of the move, at which the body reaches another. It stops
 * only a move that goes nearer, so that two that touch can always part.
 */
function meetBody(
  mover: RunningCharacter,
  other: RunningCharacter,
  moveX: number,
  moveZ: number,
  stopped: boolean,
): boolean {
  const x = mover.position.x - other.position.x;
  const z = mover.position.z - other.position.z;
  const radius = reach(mover, other);
  const lengthSquared = moveX * moveX + moveZ * moveZ;
  const approach = -(x * moveX + z * moveZ);
  if (approach <= 0) return stopped;
  // How near the middles come during the move.
  const nearest = Math.min(1, approach / lengthSquared);
  const nearX = x + moveX * nearest;
  const nearZ = z + moveZ * nearest;
  if (Math.sqrt(nearX * nearX + nearZ * nearZ) >= radius - TOUCH) return stopped;

  const inside = approach * approach - lengthSquared * (x * x + z * z - radius * radius);
  const share = Math.max(0, (approach - Math.sqrt(Math.max(0, inside))) / lengthSquared);
  if (stopped && share >= hit.fraction) return stopped;
  const atX = x + moveX * share;
  const atZ = z + moveZ * share;
  const length = Math.sqrt(atX * atX + atZ * atZ);
  hit.fraction = share;
  hit.normalX = atX / length;
  hit.normalZ = atZ / length;
  return true;
}

/** Writes into `hit` the first thing that stops this move, if anything does. */
function meet(sim: RunningSim, character: RunningCharacter, x: number, z: number): boolean {
  const { position } = character;
  to.x = position.x + x;
  to.y = position.y;
  to.z = position.z + z;
  let stopped = sim.world.sweep(sweptShape(character), position, to, hit);
  for (const other of sim.characters) {
    if (other === character || other.dead) continue;
    stopped = meetBody(character, other, x, z, stopped);
  }
  return stopped;
}

/** Moves the character by up to `dx`, `dz`, sliding along whatever is in the way. */
function slide(sim: RunningSim, character: RunningCharacter, dx: number, dz: number): void {
  const { position } = character;
  // The part of the move still to make.
  let x = dx;
  let z = dz;
  for (let sweeps = 0; sweeps < SWEEPS; sweeps += 1) {
    const stopped = meet(sim, character, x, z);
    const share = stopped ? hit.fraction : 1;
    position.x += x * share;
    position.z += z * share;
    if (!stopped) return;
    x *= 1 - share;
    z *= 1 - share;
    // What goes into the surface is lost. A sweep only stops a move that goes into what it met.
    const into = x * hit.normalX + z * hit.normalZ;
    x -= into * hit.normalX;
    z -= into * hit.normalZ;
    // A slide never turns back on the move, or a body in a corner would shake from side to side.
    if (x * dx + z * dz <= 0) return;
  }
}

/** Turns the character towards where it is steered, by no more than its turning speed allows. */
function turn({ facing, position, stats }: RunningCharacter, { turns, x, z }: Steering): void {
  if (!turns) return;
  if (!unitOf(x - position.x, z - position.z, towards)) return;
  const degrees = Math.min(stats.turnSpeed / TICKS_PER_SECOND, 180);
  const cos = cosDegrees(degrees);
  if (facing.x * towards.x + facing.z * towards.z >= cos) {
    facing.x = towards.x;
    facing.z = towards.z;
    return;
  }
  const left = facing.x * towards.z - facing.z * towards.x >= 0;
  const sin = left ? sinDegrees(degrees) : -sinDegrees(degrees);
  // Made a unit vector again each time, so that rounding never adds up.
  unitOf(facing.x * cos - facing.z * sin, facing.x * sin + facing.z * cos, facing);
}

/** Running is only towards where the character faces. */
function paceOf({ intent, facing }: RunningCharacter, { combat }: SimRules): Pace {
  if (intent.pace !== 'run') return intent.pace;
  const along = facing.x * intent.move.x + facing.z * intent.move.z;
  return along >= cosDegrees(combat.runAngle) - ROUNDING ? 'run' : 'walk';
}

/**
 * Moves the character at its pace, and gives it the noise of what it did. Held to a share of its
 * walking speed, it does not run, and goes no faster than the share nor than its pace.
 */
function walk(
  sim: RunningSim,
  character: RunningCharacter,
  rules: SimRules,
  { walkShare }: Steering,
): void {
  const { intent, position, stats } = character;
  let reachOfNoise = rules.senses.noise.standing;
  if ((intent.move.x !== 0 || intent.move.z !== 0) && walkShare !== 0) {
    const held = intent.pace === 'sneak' ? 'sneak' : 'walk';
    const pace = walkShare === null ? paceOf(character, rules) : held;
    const most = walkShare === null ? Infinity : walkShare * stats.speed.walk;
    const speed = Math.min(stats.speed[pace], most);
    const length = speed / TICKS_PER_SECOND;
    const { x, z } = position;
    slide(sim, character, intent.move.x * length, intent.move.z * length);
    // One who is held where it stands makes no noise of walking.
    if (Math.abs(position.x - x) > STILL || Math.abs(position.z - z) > STILL) {
      reachOfNoise = rules.senses.noise[NOISE[pace]];
    }
  }
  character.noise = Math.max(character.noise, reachOfNoise);
}

/**
 * Turns every living character and then moves each, in the order of their ids. All turn first, so
 * that who turns to whom does not depend on who is listed first.
 */
export function stepMovement(sim: RunningSim): void {
  const { rules } = sim;
  // Only a simulation with characters needs rules.
  if (!rules) return;
  for (const character of sim.characters) {
    if (character.dead) continue;
    steer(sim, character, steering);
    turn(character, steering);
  }
  for (const character of sim.characters) {
    if (character.dead) continue;
    steer(sim, character, steering);
    walk(sim, character, rules, steering);
  }
}
