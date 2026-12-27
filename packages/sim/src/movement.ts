// How a character turns and moves. It goes along a straight line, slides along what it meets and
// stops at the others. Nobody is pushed. It goes up and down with what is under its middle. A walk
// stops at an edge, a dodge and a leap carry over it, and what is left with nothing under it falls
// straight down (`footing.ts`, `combat/fall.ts`). What combat allows of this, and when a dodge, a leap
// or a fall takes the place of walking, it says through `steer`. The move of one body is `stride.ts`.
// docs/design/simulation.md says the same in words.
import { cosDegrees, sinDegrees, unitOf } from './angles';
import { ofCharacter, type RunningCharacter } from './characters';
import { beginFall, heightOfFall, land } from './combat/fall';
import { steer, type Steering } from './combat/steering';
import type { Pace } from './commands';
import type { RunningSim, SimRules } from './sim';
import { atOneHeight, type Crowd, meetBody, type Mover, shapeOf, stride } from './stride';
import { TICKS_PER_SECOND } from './time';
import { CLEARANCE, type SweepHit } from './world-query';

/** A run at exactly the run angle counts as within it, whatever the rounding. */
const ROUNDING = 1e-9;
/** A tick's move shorter than this, in metres, is standing still. */
const STILL = 1e-6;

const NOISE = { sneak: 'sneaking', walk: 'walking', run: 'running' } as const;

// Scratch, made once so that a tick allocates nothing.
const hit: SweepHit = { fraction: 0, normalX: 0, normalZ: 0 };
/** Those that came down on this tick, by id: that was their move. */
const down: number[] = [];
const mover: Mover = { position: { x: 0, y: 0, z: 0 }, radius: 0, height: 0 };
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

/** The shape that is swept for a character (`shapeOf`). */
export const sweptShape = ({ stats }: RunningCharacter): ReturnType<typeof shapeOf> =>
  shapeOf(stats.radius, stats.height);

/** How near the middles of two bodies may come. */
const reach = (a: RunningCharacter, b: RunningCharacter): number =>
  a.stats.radius + b.stats.radius + CLEARANCE;

/** Whether two characters are at heights that overlap. */
const meetable = (a: RunningCharacter, b: RunningCharacter): boolean =>
  atOneHeight(a.position.y, a.stats.height, b.position.y, b.stats.height);

/** Whether a new character stands clear of the boxes and of everyone before it. */
export function hasRoom(sim: RunningSim, character: RunningCharacter): boolean {
  const { position } = character;
  return (
    !sim.world.sweep(sweptShape(character), position, position, hit) &&
    sim.characters.slice(0, character.id).every((other) => {
      if (!meetable(character, other)) return true;
      const x = other.position.x - position.x;
      const z = other.position.z - position.z;
      return Math.sqrt(x * x + z * z) >= reach(character, other);
    })
  );
}

/** The other living characters, to the one that moves. */
const crowd: Crowd & { sim: RunningSim | null; self: RunningCharacter | null } = {
  sim: null,
  self: null,
  meet(moving, x, z, into, stopped) {
    const { sim, self } = this;
    if (!sim || !self) return false;
    let met = false;
    for (const other of sim.characters) {
      if (other === self || other.dead || !meetable(self, other)) continue;
      const { position, stats } = other;
      if (meetBody(moving, position, stats.radius, x, z, into, stopped || met)) met = true;
    }
    return met;
  },
};

/** Moves the character by up to `dx`, `dz`; where that takes it over an edge, it begins to fall. */
function move(
  sim: RunningSim,
  rules: SimRules,
  character: RunningCharacter,
  dx: number,
  dz: number,
  thrown: boolean,
): void {
  const { position, stats } = character;
  mover.position = position;
  mover.radius = stats.radius;
  mover.height = stats.height;
  crowd.sim = sim;
  crowd.self = character;
  const onto = stride(sim, mover, crowd, dx, dz, thrown);
  if (onto !== null) beginFall(sim, character, rules, onto);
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
 * Moves the character at its pace, and gives it the noise of what it did: that of a step as its tread
 * has it. Held to a share of its walking speed, it does not run, and goes no faster than the share nor
 * than its pace.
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
    move(sim, rules, character, intent.move.x * length, intent.move.z * length, false);
    // One who is held where it stands makes no noise of walking.
    if (Math.abs(position.x - x) > STILL || Math.abs(position.z - z) > STILL) {
      reachOfNoise = rules.senses.noise[NOISE[pace]] * stats.tread;
    }
  }
  character.noise = Math.max(character.noise, reachOfNoise);
}

/**
 * Makes the move of a dodge or a leap, through the same sweep as a step. A dodge is as loud as
 * running, by the same tread; a leap says nothing that its windup did not.
 */
function hurl(
  sim: RunningSim,
  character: RunningCharacter,
  rules: SimRules,
  { by, thrown }: Steering,
): void {
  move(sim, rules, character, thrown.x, thrown.z, true);
  const { running, standing } = rules.senses.noise;
  const loud = by === 'dodge' ? running * character.stats.tread : standing;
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
