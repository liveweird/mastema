// How a character turns and moves. It goes along a straight line, slides along what it meets and
// stops at the others. Nobody is pushed. It goes up and down with what is under its middle. A walk
// stops at an edge, a dodge and a leap carry over it, and what is left with nothing under it falls
// straight down (`footing.ts`, `combat/fall.ts`). What combat allows of this, and when a dodge, a leap
// or a fall takes the place of walking, it says through `steer`.
// docs/design/simulation.md says the same in words.
import { cosDegrees, sinDegrees, unitOf } from './angles';
import { ofCharacter, type RunningCharacter } from './characters';
import { beginFall, heightOfFall, land } from './combat/fall';
import { steer, type Steering } from './combat/steering';
import type { Pace } from './commands';
import { type Footing, footingAt, landingAt } from './footing';
import type { RunningSim, SimRules } from './sim';
import { moreThanStep } from './sweep';
import { TICKS_PER_SECOND } from './time';
import { CLEARANCE, type Point, type SweepHit } from './world-query';

/** The most sweeps of one move. Each after the first slides along what the one before met. */
const SWEEPS = 3;
/** How deep a move must go towards another body to be stopped by it: rounding goes no deeper. */
const TOUCH = 1e-9;
/** A run at exactly the run angle counts as within it, whatever the rounding. */
const ROUNDING = 1e-9;
/**
 * A dodge or a leap that goes this straight at a body ends there: the cosine of 45 degrees. More
 * to the side, it slides past, so that one who is held close can still get away.
 */
const HEAD_ON = cosDegrees(45);
/** A tick's move shorter than this, in metres, is standing still. */
const STILL = 1e-6;

const NOISE = { sneak: 'sneaking', walk: 'walking', run: 'running' } as const;

// Scratch for one sweep, made once so that a tick allocates nothing.
const body = { radius: 0, height: 0 };
const to = { x: 0, y: 0, z: 0 };
const hit: SweepHit = { fraction: 0, normalX: 0, normalZ: 0 };
/** Whether `hit` is another body, not a box. */
let metBody = false;
/** Where a try of a move began, and the height that its footing gives. */
const began = { x: 0, z: 0 };
const footed = { y: 0 };
/** Those that came down on this tick, by id: that was their move. */
const down: number[] = [];
/** A place on the way of a dodge or a leap. */
const on = { x: 0, y: 0, z: 0 };
/** How far off the ground each footing is. No move takes a body further off than it was. */
const OFF: Record<Footing, number> = { ground: 0, hang: 1, drop: 2 };
const towards = { x: 0, z: 0 };
const steering: Steering = {
  turns: false,
  x: 0,
  z: 0,
  walkShare: null,
  by: 'walk',
  thrown: { x: 0, z: 0 },
};
/**
 * The order in which the kinds of move are made. Those that fall go first. Where two would take the
 * same room, a dodge goes before a walk and a leap last, whoever is listed first: a tie goes to the
 * defender.
 */
const MOVES = ['fall', 'dodge', 'walk', 'leap'] as const;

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

/** Whether two bodies are at heights that overlap: only such stop each other. */
const atOneHeight = (a: RunningCharacter, b: RunningCharacter): boolean =>
  a.position.y < b.position.y + b.stats.height && b.position.y < a.position.y + a.stats.height;

/** Whether a new character stands clear of the boxes and of everyone before it. */
export function hasRoom(sim: RunningSim, character: RunningCharacter): boolean {
  const { position } = character;
  return (
    !sim.world.sweep(sweptShape(character), position, position, hit) &&
    sim.characters.slice(0, character.id).every((other) => {
      if (!atOneHeight(character, other)) return true;
      const x = other.position.x - position.x;
      const z = other.position.z - position.z;
      return Math.sqrt(x * x + z * z) >= reach(character, other);
    })
  );
}

/**
 * Lowers `hit` to the moment, as a share of the move, at which the body reaches another. It stops
 * only a move that goes nearer, so that two that touch can always part. Two whose middles are already
 * nearer than their bodies are wide came to overlap by a fall, and neither stops the other until they
 * are apart: else a small pit could hold both for good.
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
  const width = mover.stats.radius + other.stats.radius;
  if (x * x + z * z < width * width) return stopped;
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
  metBody = true;
  return true;
}

/** Writes into `hit` the first thing that stops this move, if anything does. */
function meet(sim: RunningSim, character: RunningCharacter, x: number, z: number): boolean {
  const { position } = character;
  to.x = position.x + x;
  to.y = position.y;
  to.z = position.z + z;
  metBody = false;
  let stopped = sim.world.sweep(sweptShape(character), position, to, hit);
  for (const other of sim.characters) {
    if (other === character || other.dead || !atOneHeight(character, other)) continue;
    stopped = meetBody(character, other, x, z, stopped);
  }
  return stopped;
}

/**
 * Looks along a straight part of the way of a dodge or a leap for the first place with nothing within
 * a step under the body, from which it has a way down. It puts the body there and gives the height
 * that it falls to, or else `null`. It looks every centimetre: at the ends of the ticks alone, one
 * could pass over a pit that is a little wider than its body.
 */
function overTheEdge(
  sim: RunningSim,
  { position, stats }: RunningCharacter,
  dx: number,
  dz: number,
): number | null {
  const places = Math.ceil(Math.sqrt(dx * dx + dz * dz) / CLEARANCE);
  for (let place = 1; place <= places; place += 1) {
    on.x = position.x + (dx * place) / places;
    on.y = position.y;
    on.z = position.z + (dz * place) / places;
    if (footingAt(sim.world, stats.radius, on, on.y, footed) !== 'drop') continue;
    const onto = landingAt(sim.world, stats.radius, on, sim.bottom);
    if (!moreThanStep(on.y, onto)) continue;
    position.x = on.x;
    position.z = on.z;
    return onto;
  }
  return null;
}

/**
 * Moves the character by up to `dx`, `dz`, sliding along whatever is in the way. `thrown`: by a
 * dodge or a leap, which does not slide round a body that it goes straight at, and which ends where
 * a fall begins: then it gives the height that the body falls to, and else `null`.
 */
function slide(
  sim: RunningSim,
  character: RunningCharacter,
  dx: number,
  dz: number,
  thrown: boolean,
): number | null {
  const { position } = character;
  // The part of the move still to make.
  let x = dx;
  let z = dz;
  for (let sweeps = 0; sweeps < SWEEPS; sweeps += 1) {
    const stopped = meet(sim, character, x, z);
    const share = stopped ? hit.fraction : 1;
    if (thrown) {
      const onto = overTheEdge(sim, character, x * share, z * share);
      if (onto !== null) return onto;
    }
    position.x += x * share;
    position.z += z * share;
    if (!stopped) return null;
    x *= 1 - share;
    z *= 1 - share;
    // What goes into the surface is lost. A sweep only stops a move that goes into what it met.
    const into = x * hit.normalX + z * hit.normalZ;
    if (thrown && metBody && -into >= HEAD_ON * Math.sqrt(x * x + z * z)) return null;
    x -= into * hit.normalX;
    z -= into * hit.normalZ;
    // A slide never turns back on the move, or a body in a corner would shake from side to side.
    if (x * dx + z * dz <= 0) return null;
  }
  return null;
}

/** Whether what is under the middle of one who hangs, or else the bottom of the room, is a fall. */
function isBesideAFall(sim: RunningSim, position: Point): boolean {
  const under = sim.world.ground(0, position);
  return moreThanStep(position.y, under === -Infinity ? sim.bottom : under);
}

/** What came of a try to move: it was `made`, or an `edge` or the want of `room` forbade it. */
type Try = 'made' | 'edge' | 'room';

/**
 * Slides the character by up to `dx`, `dz` and then puts it on what is under its middle there. A walk
 * that would take it off its ground over a drop is not made, nor any move to a height at which it has
 * no room: it stays where it was. A dodge or a leap carries over an edge, and may begin a fall.
 */
function tryMove(
  sim: RunningSim,
  rules: SimRules,
  character: RunningCharacter,
  dx: number,
  dz: number,
  thrown: boolean,
): Try {
  const { position, stats } = character;
  const { x, y, z } = position;
  const onto = slide(sim, character, dx, dz, thrown);
  if (onto !== null) {
    beginFall(sim, character, rules, onto);
    return 'made';
  }
  if (position.x === x && position.z === z) return 'made';

  const footing = footingAt(sim.world, stats.radius, position, y, footed);
  let refused: Try;
  if (footing === 'ground') {
    if (footed.y === y) return 'made';
    position.y = footed.y;
    // At another height other boxes are in the way, and no body may end a move in one.
    if (!sim.world.sweep(sweptShape(character), position, position, hit)) return 'made';
    refused = 'room';
  } else {
    // A dodge and a leap carry over a rim that has something to fall to beside it. Where a floor just
    // ends with nothing lower, and over a drop, which `slide` leaves only where there is nothing to
    // fall to, the edge stops them as it does a walk: no body leaves the world.
    if (thrown && footing === 'hang' && isBesideAFall(sim, position)) return 'made';
    began.x = x;
    began.z = z;
    // One who already hangs, or is over nothing at all, may go on as far from the ground as that.
    if (OFF[footing] <= OFF[footingAt(sim.world, stats.radius, began, y, footed)]) return 'made';
    refused = 'edge';
  }
  position.x = x;
  position.y = y;
  position.z = z;
  return refused;
}

/**
 * Moves the character by up to `dx`, `dz`. A move that an edge forbids is tried along x alone and
 * along z alone, the longer first: every edge runs along one of them, so that is a slide along it.
 */
function stride(
  sim: RunningSim,
  rules: SimRules,
  character: RunningCharacter,
  dx: number,
  dz: number,
  thrown: boolean,
): void {
  if (tryMove(sim, rules, character, dx, dz, thrown) !== 'edge') return;
  // A move straight along x or z has no other part.
  if (dx === 0 || dz === 0) return;
  const xFirst = Math.abs(dx) >= Math.abs(dz);
  if (tryMove(sim, rules, character, xFirst ? dx : 0, xFirst ? 0 : dz, thrown) === 'made') return;
  tryMove(sim, rules, character, xFirst ? 0 : dx, xFirst ? dz : 0, thrown);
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
    stride(sim, rules, character, intent.move.x * length, intent.move.z * length, false);
    // One who is held where it stands makes no noise of walking.
    if (Math.abs(position.x - x) > STILL || Math.abs(position.z - z) > STILL) {
      reachOfNoise = rules.senses.noise[NOISE[pace]];
    }
  }
  character.noise = Math.max(character.noise, reachOfNoise);
}

/**
 * Makes the move of a dodge or a leap, through the same sweep as a step. A dodge is as loud as
 * running; a leap says nothing that its windup did not.
 */
function hurl(
  sim: RunningSim,
  character: RunningCharacter,
  rules: SimRules,
  { by, thrown }: Steering,
): void {
  stride(sim, rules, character, thrown.x, thrown.z, true);
  const loud = rules.senses.noise[by === 'dodge' ? 'running' : 'standing'];
  character.noise = Math.max(character.noise, loud);
}

/** One tick of a fall, straight down. On its last the body lands. */
function plunge(sim: RunningSim, rules: SimRules, character: RunningCharacter): void {
  character.position.y = heightOfFall(sim, character, rules);
  if (sim.tick < ofCharacter(sim.combat, character.id).until) return;
  land(sim, character, rules);
  down.push(character.id);
}

/**
 * Turns every living character and then moves each. All turn first, so that who turns to whom does
 * not depend on who is listed first. Those that move in the same way move in the order of their ids.
 */
export function stepMovement(sim: RunningSim): void {
  const { rules } = sim;
  // Only a simulation with characters needs rules.
  if (!rules) return;
  for (const character of sim.characters) {
    if (character.dead) continue;
    steer(sim, rules, character, steering);
    turn(character, steering);
  }
  down.length = 0;
  for (const by of MOVES) {
    for (const character of sim.characters) {
      // The dead do not move, but one who dies in the air falls on.
      if ((character.dead && by !== 'fall') || down.includes(character.id)) continue;
      steer(sim, rules, character, steering);
      if (steering.by !== by) continue;
      if (by === 'fall') plunge(sim, rules, character);
      else if (by === 'walk') walk(sim, character, rules, steering);
      else hurl(sim, character, rules, steering);
    }
  }
}
