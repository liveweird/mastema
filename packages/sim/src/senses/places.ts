// What is seen of a thing that is no character, such as an arrow: by the sight rule, at its place.
import { ofCharacter } from '../characters';
import { atRest, isNearer, takes } from '../projectiles/ammunition';
import type { RunningSim, Sim, SimRules } from '../sim';
import type { Point } from '../world-query';
import { seesAt } from './sight';

/**
 * Whether `observer`, an id, sees a thing at this point now. The dead see nothing. With `flame` the
 * thing is a flame, to which there is a line as light goes: through a door that burns.
 */
export function seesPlace(sim: Sim, observer: number, point: Point, flame = false): boolean {
  const who = ofCharacter(sim.characters, observer);
  if (who.dead) return false;
  const { world, lightWorld } = sim as RunningSim;
  return seesAt(sim as RunningSim, who, point, 0, null, flame ? lightWorld : world);
}

/** Whether a thing lies further above all that one could stand on by it than a hand gets up. */
function isTooHigh({ world, rules }: RunningSim, at: Point): boolean {
  const { reach, above } = (rules as SimRules).combat.hand;
  const under = world.ground(reach, at);
  // With nothing at all under it there is no telling.
  return under > -Infinity && at.y - under > above;
}

/**
 * Writes into `place` where the nearest arrow is that `observer` sees at rest and its hand would take,
 * and returns whether it sees one. Of two as near it is the one that comes first by its place. One
 * that lies so high over all that is within reach of it that no hand gets there counts for nothing.
 */
export function seesArrow(
  sim: RunningSim,
  observer: number,
  place: { x: number; y: number; z: number },
): boolean {
  const who = ofCharacter(sim.characters, observer);
  const { position } = who;
  let found = false;
  for (const arrow of sim.arrows) {
    if (!atRest(arrow) || (found && !isNearer(position, arrow.position, place))) continue;
    if (isTooHigh(sim, arrow.position) || !seesPlace(sim, observer, arrow.position)) continue;
    if (!takes(sim.arrows, who, arrow.ammunition)) continue;
    found = true;
    place.x = arrow.position.x;
    place.y = arrow.position.y;
    place.z = arrow.position.z;
  }
  return found;
}
