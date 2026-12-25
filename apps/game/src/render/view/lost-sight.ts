// Whether a character sees less far or less wide than it was made to: a head wound, or whatever
// else narrows its sight. What the picture shows of that goes by this. No engine here.
import type { SimCharacter } from '@mastema/sim';

/** The dead see nothing, and have lost nothing to show. */
export function hasLostSight({ base, stats, dead }: SimCharacter): boolean {
  const now = stats.sight;
  const was = base.sight;
  return (
    !dead &&
    (now.cone < was.cone || now.lit < was.lit || now.dark < was.dark || now.around < was.around)
  );
}
