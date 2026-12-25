// What is seen of a thing that is no character, such as an arrow: by the sight rule, at its place.
import { ofCharacter } from '../characters';
import { atRest, isNearer } from '../projectiles/ammunition';
import type { RunningSim, Sim } from '../sim';
import type { Point } from '../world-query';
import { seesAt } from './sight';

/** Whether `observer`, an id, sees a thing at this point now. The dead see nothing. */
export function seesPlace(sim: Sim, observer: number, point: Point): boolean {
  const who = ofCharacter(sim.characters, observer);
  return !who.dead && seesAt(sim as RunningSim, who, point, 0);
}

/**
 * Writes into `place` where the nearest arrow is that `observer` sees at rest, and returns whether it
 * sees one. Of two as near it is the one that comes first by its place.
 */
export function seesArrow(
  sim: RunningSim,
  observer: number,
  place: { x: number; y: number; z: number },
): boolean {
  const { position } = ofCharacter(sim.characters, observer);
  let found = false;
  for (const arrow of sim.arrows) {
    if (!atRest(arrow) || (found && !isNearer(position, arrow.position, place))) continue;
    if (!seesPlace(sim, observer, arrow.position)) continue;
    found = true;
    place.x = arrow.position.x;
    place.y = arrow.position.y;
    place.z = arrow.position.z;
  }
  return found;
}
