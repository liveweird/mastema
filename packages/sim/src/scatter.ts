// Which things that burn a blow scatters, and what that does: the thing is burnt out at once, and
// everyone near its flame catches fire. Only a blow does, as it alone fells a web (`webs.ts`), and
// only one whose kind says so. `combat/hits.ts` asks as it collects the hits, and scatters when all
// are dealt. docs/design/light.md says the same in words.
import { apartSquared, type BurnablePlacement, burnOut } from './burnables';
import { ofCharacter, type RunningCharacter } from './characters';
import { type Area, atBlowHeight, overlaps } from './combat/areas';
import { invulnerable } from './combat/dodge';
import { give } from './effects';
import { reachesHeight } from './fires';
import type { RunningSim, SimRules } from './sim';
import { CLEARANCE, type Point } from './world-query';

// Scratch, made once so that a tick allocates nothing.
const side = { x: 0, y: 0, z: 0 };
const eyes = { x: 0, y: 0, z: 0 };
const body = { x: 0, y: 0, z: 0 };

/**
 * Whether nothing solid stands between the striker's middle and the near side of a thing, at the
 * middle of its height, as a blow asks of a body's middle. The side is that of its footprint, just
 * outside it, or the thing itself would stand between.
 */
function isOpenTo(
  sim: RunningSim,
  { position, stats }: RunningCharacter,
  { position: foot, height, radius }: BurnablePlacement,
): boolean {
  eyes.x = position.x;
  eyes.y = position.y + stats.height / 2;
  eyes.z = position.z;
  const x = position.x - foot.x;
  const z = position.z - foot.z;
  const far = Math.max(Math.abs(x), Math.abs(z));
  const out = radius + CLEARANCE;
  const share = far > out ? out / far : 1;
  side.x = foot.x + x * share;
  side.y = foot.y + height / 2;
  side.z = foot.z + z * share;
  return sim.world.lineOfSight(eyes, side);
}

/**
 * Writes into `out` the places of the things that burn, that a blow can scatter and that the blow of
 * `striker` on `area` reaches: its foot is at a height that a blow reaches, the area takes in some of
 * the circle of its radius, and the way to its near side is open.
 */
export function burningReached(
  sim: RunningSim,
  { combat }: SimRules,
  striker: RunningCharacter,
  area: Area,
  out: number[],
): void {
  out.length = 0;
  const { burnables } = sim;
  if (!burnables) return;
  for (let thing = 0; thing < burnables.stage.length; thing += 1) {
    if (burnables.stage[thing] !== 'burning') continue;
    const place = burnables.places[thing];
    if (!place?.kind.scatter) continue;
    const { x, y, z } = place.position;
    if (!atBlowHeight(area, y, combat.blowHeight)) continue;
    if (overlaps(area, x, z, place.radius) && isOpenTo(sim, striker, place)) out.push(thing);
  }
}

/**
 * Whether what bursts from a flame gets to a body: within `radius` of it seen from above and in
 * height, with a clear line to the place of the body that is nearest to the flame's height.
 */
function isTaken(
  sim: RunningSim,
  { position, stats }: RunningCharacter,
  flame: Point,
  radius: number,
): boolean {
  if (apartSquared(flame, position) > radius * radius) return false;
  if (!reachesHeight(flame.y, radius, position.y, stats.height)) return false;
  body.x = position.x;
  body.y = Math.min(position.y + stats.height, Math.max(position.y, flame.y));
  body.z = position.z;
  return sim.world.lineOfSight(flame, body);
}

/**
 * Burns a thing out for the blow of `by`, and sets alight everyone alive near its flame, friend and
 * foe and he himself, but for one in the harmless time of a dodge. A guard does not stop it. It sets
 * no thing alight.
 */
export function scatter(sim: RunningSim, rules: SimRules, thing: number, by: number): void {
  const { burnables, flames, tick } = sim;
  const radius = burnables?.places[thing]?.kind.scatter?.radius;
  const flame = burnables?.flames[thing];
  // A run with things that burn has the rules of them: `createBurnables` sees to it.
  const catches = rules.combat.fire?.catches;
  if (!flame || radius === undefined || !catches) return;
  burnOut(sim, thing);
  // It may have caught on this very tick, before any light was lent.
  if (flames) flames.used = true;
  for (const character of sim.characters) {
    if (character.dead) continue;
    const fighter = ofCharacter(sim.combat, character.id);
    // One with no health left is dead by the end of the tick.
    if (fighter.health <= 0 || invulnerable(fighter, tick)) continue;
    if (isTaken(sim, character, flame, radius)) give(sim, rules, character, catches.effect, by);
  }
}
