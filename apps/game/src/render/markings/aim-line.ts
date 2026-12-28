// The faint line along an archer's aim while he draws, or while the player places it: in pieces, each
// as strong as the light where it lies, so that nothing of it shows in the dark. It says nothing of
// commitment. No engine here, so that tests run it in Node.
import { type Attack, lightLevelAt, type Sim, type SimCharacter } from '@mastema/sim';

/** The longest one piece is, in metres. */
export const AIM_PIECE = 1;

/** What of an attack the line goes by. One that is being placed has no more. */
export type Drawn = Pick<Attack, 'skill' | 'phase' | 'area'>;
/** How strongly the line shows at its clearest, from 0 to 1: far less than a blow's marking. */
const FAINT = 0.75;
/** How far before the body of the archer it begins, in metres. */
const CLEAR = 0.15;
/** How high above the floor the light of a piece is taken, in metres. */
const ABOVE_THE_FLOOR = 0.05;

export interface AimLine {
  /** The floor at the archer's feet, and the unit vector of its aim. */
  x: number;
  y: number;
  z: number;
  dirX: number;
  dirZ: number;
  /** How many pieces it has: 0 for no line. */
  count: number;
  /** By piece: how far out it starts and how long it is, in metres, and how strongly it shows. */
  readonly starts: number[];
  readonly lengths: number[];
  readonly strengths: number[];
}

export const createAimLine = (): AimLine => ({
  x: 0,
  y: 0,
  z: 0,
  dirX: 1,
  dirZ: 0,
  count: 0,
  starts: [],
  lengths: [],
  strengths: [],
});

/** The length of the line that a skill is aimed along, or 0 for a skill that is not. */
export function aimLengthOf({ skills }: SimCharacter, skill: string): number {
  for (let i = 0; i < skills.length; i++) {
    const one = skills[i];
    if (one?.id === skill) return one.aim.kind === 'line' ? one.aim.length : 0;
  }
  return 0;
}

// Scratch, made once: it is asked on every frame.
const eye = { x: 0, y: 0, z: 0 };
const end = { x: 0, y: 0, z: 0 };
const middle = { x: 0, y: 0, z: 0 };

/** Where stone would stop a level shot along it, at the most `length` out. */
function stoneAt(
  sim: Sim,
  { x, y, z, dirX, dirZ }: Drawn['area'],
  eyeHeight: number,
  length: number,
): number {
  eye.x = x;
  eye.y = y + eyeHeight;
  eye.z = z;
  end.x = eye.x + dirX * length;
  end.y = eye.y;
  end.z = eye.z + dirZ * length;
  return Math.min(1, sim.world.ray(eye, end)) * length;
}

/**
 * Writes into `out` the line of an attack of `archer` that is being drawn, and returns it. It has no
 * pieces for any other attack or part of one. `own` is the player's; `share` is how much of the
 * archer is drawn. It ends `endsAt` metres out, as the player's does where his shot would
 * (`shot-sight.ts`); without that, where stone would stop a level shot.
 */
export function aimLineOf(
  sim: Sim,
  archer: SimCharacter,
  { skill, phase, area }: Drawn,
  own: boolean,
  share: number,
  out: AimLine,
  endsAt?: number,
): AimLine {
  out.count = 0;
  const length = phase === 'windup' ? aimLengthOf(archer, skill) : 0;
  if (length === 0) return out;
  out.x = area.x;
  out.y = area.y;
  out.z = area.z;
  out.dirX = area.dirX;
  out.dirZ = area.dirZ;
  const reach = endsAt ?? stoneAt(sim, area, archer.stats.eyeHeight, length);

  for (let from = archer.stats.radius + CLEAR; from < reach; from += AIM_PIECE) {
    const long = Math.min(AIM_PIECE, reach - from);
    middle.x = out.x + out.dirX * (from + long / 2);
    middle.y = out.y + ABOVE_THE_FLOOR;
    middle.z = out.z + out.dirZ * (from + long / 2);
    const level = own ? 1 : share > 0 ? share * lightLevelAt(sim, middle) : 0;
    out.starts[out.count] = from;
    out.lengths[out.count] = long;
    out.strengths[out.count] = FAINT * level;
    out.count++;
  }
  return out;
}
