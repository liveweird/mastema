// What is drawn or cast together: what lies in one area of a room, and what lies in no area by squares
// of the floor, so that the engine can still leave out what is outside the picture.
import type { RoomArea } from '@mastema/contracts';
import { createAreaAt, type Point } from '@mastema/sim';

/** The side of such a square, in metres: two cells of a template. */
const SQUARE = 8;

/** Says which area or square a point of the floor lies in, by a name of its own. */
export function createPlaceName(areas: readonly RoomArea[]): (point: Point) => string {
  const areaAt = createAreaAt(areas);
  return (point) => {
    const area = areaAt(point);
    if (area >= 0) return String(area);
    return `${String(Math.floor(point.x / SQUARE))},${String(Math.floor(point.z / SQUARE))}`;
  };
}
