// Which webs a blow reaches, across ways and over things: it fells each of them at once. Only a blow
// does, one that harms and looses nothing: not an arrow, a dodge or a torch. `combat/hits.ts` asks as
// it collects the hits, and fells them when all are dealt. docs/design/combat.md says the same in
// words.
import type { Skill } from '@mastema/contracts';

import { cosDegrees, sinDegrees } from './angles';
import type { RunningCharacter } from './characters';
import { type Area, atBlowHeight, overlaps } from './combat/areas';
import { onFace } from './doors';
import type { RunningSim, SimRules } from './sim';
import { handleOfWeb } from './webbed';
import { type Box, CLEARANCE } from './world-query';

/** Whether a blow of this skill fells a web. */
export const felling = ({ damage, ammunition }: Skill): boolean =>
  damage > 0 && ammunition === null;

/** A place on the edge of an area is in it, whatever the rounding. */
const ROUNDING = 1e-9;

// Scratch, made once so that a tick allocates nothing.
const face = { x: 0, y: 0, z: 0 };
const eyes = { x: 0, y: 0, z: 0 };

const within = (value: number, centre: number, size: number): number =>
  Math.min(centre + size / 2, Math.max(centre - size / 2, value));

/** Whether the place in `face` lies in the area, with nothing solid between it and `eyes`. */
const lands = (sim: RunningSim, area: Area): boolean =>
  overlaps(area, face.x, face.z, ROUNDING) && sim.world.lineOfSight(eyes, face);

/**
 * As `lands`, for the place where the way from the point of a cone along `x`, `z` meets the face of
 * this box, if it does within its width. `long` is the axis of the width, and `face` lies in the
 * plane of the face.
 */
function landsAlong(
  sim: RunningSim,
  area: Area,
  { centre, size }: Box,
  long: 'x' | 'z',
  x: number,
  z: number,
): boolean {
  const thin = long === 'x' ? 'z' : 'x';
  const towards = thin === 'x' ? x : z;
  // Along the face, or away from it.
  const far = towards === 0 ? -1 : (face[thin] - area[thin]) / towards;
  if (far < 0) return false;
  face[long] = area[long] + far * (long === 'x' ? x : z);
  return Math.abs(face[long] - centre[long]) <= size[long] / 2 && lands(sim, area);
}

/**
 * Whether the blow of one that lands on `area` reaches the web of this box: some height of it is one
 * that a blow reaches, and a place of its face on his side lies in the area with nothing solid
 * between it and his middle. The places asked are the nearest to the area's point and, of a cone,
 * those where its middle and its two edges meet the face. A face that has any place in the area has
 * the nearest of them or one on an edge there, so no sweep passes across it unseen.
 */
function isReached(
  sim: RunningSim,
  { combat }: SimRules,
  { position, stats }: RunningCharacter,
  area: Area,
  web: Box,
): boolean {
  const { centre, size } = web;
  if (!atBlowHeight(area, within(area.y, centre.y, size.y), combat.blowHeight)) return false;
  eyes.x = position.x;
  eyes.y = position.y + stats.height / 2;
  eyes.z = position.z;
  const long = onFace(web, position, stats.height / 2, face);
  face[long] = within(area[long], centre[long], size[long]);
  if (lands(sim, area)) return true;
  if (area.kind !== 'cone') return false;
  const { dirX, dirZ, arc } = area;
  const cos = cosDegrees(arc / 2);
  const sin = sinDegrees(arc / 2);
  return (
    landsAlong(sim, area, web, long, dirX, dirZ) ||
    landsAlong(sim, area, web, long, dirX * cos - dirZ * sin, dirZ * cos + dirX * sin) ||
    landsAlong(sim, area, web, long, dirX * cos + dirZ * sin, dirZ * cos - dirX * sin)
  );
}

/**
 * Writes into `out` the places of the doorways whose webs are whole and reached by a blow of
 * `striker` on `area`, in no order to rely on. It looks only at the doorways about the area.
 */
export function websReached(
  sim: RunningSim,
  rules: SimRules,
  striker: RunningCharacter,
  area: Area,
  out: number[],
): void {
  out.length = 0;
  const { doors } = sim;
  if (!doors?.webs) return;
  // A face is that little off its box.
  const count = doors.near.find(area, area, area.radius + CLEARANCE);
  for (let at = 0; at < count; at += 1) {
    const door = doors.near.found[at] ?? 0;
    const doorway = doors.doorways[door];
    if (doorway?.door !== 'web' || doors.shut[door] !== 1) continue;
    if (isReached(sim, rules, striker, area, doorway)) out.push(door);
  }
}

// Scratch, as above.
const thing = { x: 0, y: 0, z: 0 };

/**
 * Whether the blow of one that lands on `area` reaches a web over a thing: its floor is at a height
 * that a blow reaches, the circle of its radius about the thing takes in some of the area, and
 * nothing solid stands between the striker's middle, the side of the web towards him and the thing.
 * The side, for what holds a light up would hide the thing itself.
 */
function isThingReached(
  sim: RunningSim,
  { combat }: SimRules,
  { position, stats }: RunningCharacter,
  area: Area,
  web: number,
  radius: number,
): boolean {
  const floor = sim.webbed?.floor[web] ?? Number.NaN;
  if (!atBlowHeight(area, floor, combat.blowHeight) || !handleOfWeb(sim, web, thing)) return false;
  if (!overlaps(area, thing.x, thing.z, radius + ROUNDING)) return false;
  eyes.x = position.x;
  eyes.y = position.y + stats.height / 2;
  eyes.z = position.z;
  const x = position.x - thing.x;
  const z = position.z - thing.z;
  const far = Math.sqrt(x * x + z * z);
  const share = far > radius ? radius / far : 1;
  face.x = thing.x + x * share;
  face.y = thing.y;
  face.z = thing.z + z * share;
  return sim.world.lineOfSight(eyes, face) && sim.world.lineOfSight(face, thing);
}

/**
 * Writes into `out` the places of the webs over things that are whole and reached by a blow of
 * `striker` on `area`, the lower place first.
 */
export function thingsReached(
  sim: RunningSim,
  rules: SimRules,
  striker: RunningCharacter,
  area: Area,
  out: number[],
): void {
  out.length = 0;
  const { webbed } = sim;
  // A run with a web over a thing has its rules: `createSim` sees to it.
  const radius = rules.combat.web?.radius;
  if (!webbed || radius === undefined) return;
  for (let web = 0; web < webbed.places.length; web += 1) {
    if (webbed.whole[web] !== 1) continue;
    if (isThingReached(sim, rules, striker, area, web, radius)) out.push(web);
  }
}
