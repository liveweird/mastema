// Who is too far off to be noticed, so that the senses need not look (docs/milestones/m4.md,
// decision 5). Nobody sleeps: this leaves out only what would find nothing.
import type { SimCharacter } from '../characters';
import { soundCarries } from './hearing';

/**
 * Whether the observer can neither see nor hear the other on this tick, whatever it faces and
 * whatever stands between: he is farther than it sees at all, `sightFar`, and than his noise
 * carries. Both are asked as they are now, for an effect may let one see further.
 */
export function isBeyond(observer: SimCharacter, other: SimCharacter, sightFar: number): boolean {
  const x = other.position.x - observer.position.x;
  const y = other.position.y - observer.position.y;
  const z = other.position.z - observer.position.z;
  // The straight way, which no sight and no sound can shorten.
  const far = Math.sqrt(x * x + y * y + z * z);
  return far > sightFar && far > soundCarries(observer, other);
}
