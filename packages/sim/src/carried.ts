// A light that a character carries goes where its carrier goes. docs/design/light.md says the same
// in words.
import { ofCharacter } from './characters';
import type { RunningSim } from './sim';

/** How high the light of one who has fallen lies, in metres above its feet. It burns on there. */
const FALLEN_HEIGHT = 0.3;

/**
 * Puts every carried light at its carrier's place plus its carry, turned by the way it faces. `step`
 * calls it every tick, so it allocates nothing.
 */
export function carryLights(sim: RunningSim): void {
  for (const { carriedBy, position } of sim.lights) {
    if (carriedBy === null) continue;
    const { position: feet, facing, stats, dead } = ofCharacter(sim.characters, carriedBy);
    const { forward, left, height } = stats.carry;
    // Seen from above, the left of one who faces x, z is z, -x.
    position.x = feet.x + forward * facing.x + left * facing.z;
    position.y = feet.y + (dead ? FALLEN_HEIGHT : height);
    position.z = feet.z + forward * facing.z - left * facing.x;
  }
}
