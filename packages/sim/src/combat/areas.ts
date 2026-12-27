// Where a skill lands. `areaOf` gives the one shape that the hit test reads and the picture draws, so
// what is drawn is what hits. Also which skill is a blow, and the line that a blow needs, which the
// hit and a brain both ask.
import type { Skill } from '@mastema/contracts';

import { cosDegrees, sinDegrees, unitOf } from '../angles';
import type { IWorldQuery, Point } from '../world-query';

/** A part of a circle, or a whole one, on the floor. Plain data. */
export interface Area {
  kind: 'cone' | 'circle';
  /** The point of a cone, or the centre of a circle. `y` is the height of the striker's feet. */
  x: number;
  y: number;
  z: number;
  /** The unit vector along the middle of a cone. A circle keeps 1, 0. */
  dirX: number;
  dirZ: number;
  /** From `x`, `z` to the far edge: the reach of a cone, the radius of a circle. */
  radius: number;
  /** The whole angle, in degrees: 360 for a circle. */
  arc: number;
}

export function emptyArea(): Area {
  return { kind: 'circle', x: 0, y: 0, z: 0, dirX: 1, dirZ: 0, radius: 0, arc: 360 };
}

/**
 * Whether a skill does something to whom it lands on: it harms, gives or looses. One that does none
 * of these hits nobody, and is no blow to a brain.
 */
export const isBlow = ({ harm, gives, ammunition }: Skill): boolean =>
  harm !== 'none' || gives.length > 0 || ammunition !== null;

const towards = { x: 0, z: 0 };

/** What of a character an area goes by. */
export interface Striker {
  readonly position: Point;
  readonly facing: { readonly x: number; readonly z: number };
  readonly intent: {
    readonly aiming: boolean;
    readonly aim: { readonly x: number; readonly z: number };
  };
}

/**
 * The area of a skill as the character stands, faces and aims now, written into `out`. A cone starts
 * at the character and lies along its facing. A circle lies at the point aimed at, pulled in to the
 * skill's range; one who has not aimed strikes straight ahead, as far as the range. A skill aimed
 * along a line or at oneself has a cone of no size, which hits nobody.
 */
export function areaOf(striker: Striker, skill: Skill, out: Area = emptyArea()): Area {
  const { position, facing, intent } = striker;
  const { aim } = skill;
  out.x = position.x;
  out.y = position.y;
  out.z = position.z;
  if (aim.kind !== 'circle') {
    out.kind = 'cone';
    out.dirX = facing.x;
    out.dirZ = facing.z;
    const sweeps = aim.kind === 'cone' || aim.kind === 'target';
    out.radius = sweeps ? aim.reach : 0;
    out.arc = sweeps ? aim.arc : 0;
    return out;
  }
  out.kind = 'circle';
  out.dirX = 1;
  out.dirZ = 0;
  out.radius = aim.radius;
  out.arc = 360;
  const x = intent.aiming ? intent.aim.x - position.x : facing.x * aim.range;
  const z = intent.aiming ? intent.aim.z - position.z : facing.z * aim.range;
  // The length is taken along the unit vector, for the square of a far point is too large.
  const far = unitOf(x, z, towards) ? x * towards.x + z * towards.z : 0;
  out.x += far > aim.range ? towards.x * aim.range : x;
  out.z += far > aim.range ? towards.z * aim.range : z;
  return out;
}

const from = { x: 0, y: 0, z: 0 };
const to = { x: 0, y: 0, z: 0 };

/**
 * Whether nothing solid stands between the middles of two bodies, each given by where its feet are
 * and how tall it is. No blow lands without it.
 */
export function middlesSee(
  world: Pick<IWorldQuery, 'lineOfSight'>,
  one: Point,
  oneHeight: number,
  other: Point,
  otherHeight: number,
): boolean {
  from.x = one.x;
  from.y = one.y + oneHeight / 2;
  from.z = one.z;
  to.x = other.x;
  to.y = other.y + otherHeight / 2;
  to.z = other.z;
  return world.lineOfSight(from, to);
}

/** A height of exactly the blow height is within it, whatever the rounding. */
const ROUNDING = 1e-9;

/**
 * Whether two whose feet are at these heights are near enough for a blow of one to land on the other:
 * no more than `blowHeight` apart, up or down (decision 19 of docs/milestones/m4.md).
 */
export const withinBlowHeight = (one: number, other: number, blowHeight: number): boolean =>
  Math.abs(other - one) <= blowHeight + ROUNDING;

/**
 * Whether one whose feet are at `feet` is at a height where the area lands. `overlaps` says whether it
 * lands there on the floor.
 */
export const atBlowHeight = ({ y }: Area, feet: number, blowHeight: number): boolean =>
  withinBlowHeight(y, feet, blowHeight);

/** Whether a body, a circle about `x`, `z`, reaches into the area. To touch it is enough. */
export function overlaps(area: Area, x: number, z: number, radius: number): boolean {
  const dx = x - area.x;
  const dz = z - area.z;
  const far = Math.sqrt(dx * dx + dz * dz);
  const along = dx * area.dirX + dz * area.dirZ;
  const cos = cosDegrees(area.arc / 2);
  // Within the angle only the distance counts.
  if (along >= far * cos) return far <= area.radius + radius;
  // Outside it, the nearest point of the area is on the nearer straight edge.
  const sin = sinDegrees(area.arc / 2);
  const aside = Math.abs(dz * area.dirX - dx * area.dirZ);
  const on = Math.min(Math.max(along * cos + aside * sin, 0), area.radius);
  const offAlong = along - on * cos;
  const offAside = aside - on * sin;
  return Math.sqrt(offAlong * offAlong + offAside * offAside) <= radius;
}
