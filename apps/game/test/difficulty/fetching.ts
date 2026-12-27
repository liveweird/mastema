// The Hunter picks up his arrows and bolts after a fight, as a player would: those that he has seen
// lie or has loosed himself, near where he fought or shot, and for which his quiver has room. He
// walks there and puts his hand to each. A round has its time, and what he does not get in it he
// leaves for good, so that he is never stuck.
import {
  type Arrow,
  arrowsIn,
  arrowsOf,
  type Pace,
  type Point,
  seesPlace,
  type Sim,
  TICKS_PER_SECOND,
} from '@mastema/sim';

import { comeBy, type Doing, putHandTo } from '../whole-way';
import { far, surroundingsOf } from './scripted';

/** How near to a place where he fought an arrow lies that he goes back for, in metres. */
const NEAR = 12;
/** So near to it he stops, in metres. His hand reaches further. */
const AT_AN_ARROW = 1;
/** How far before the wall that one sticks in he stands, in metres. */
const BEFORE_A_WALL = 0.6;
/** The longest that one round takes. */
const FOR_A_ROUND = 45 * TICKS_PER_SECOND;
/** How often he looks for arrows, and notes where he fights, in ticks. */
const LOOKS = 10;

export interface Fetching {
  /** A round of picking up, if there is something for it. */
  readonly detour: () => Doing | null;
  readonly seen: (sim: Sim, hunters: readonly number[]) => void;
}

const atRest = ({ state }: Arrow): boolean => state === 'stuck' || state === 'lying';

export function createFetching(sim: Sim, pace?: () => Pace): Fetching {
  const [he] = sim.characters;
  if (!he) throw new Error('Nobody is there to pick up');
  const { position, stats } = he;
  const known = new Set<Arrow>();
  const given = new Set<Arrow>();
  const fought: Point[] = [];

  const hasRoom = ({ ammunition }: Arrow): boolean =>
    stats.supplies.ammunition.some(
      ({ kind, most }) => kind === ammunition && arrowsOf(sim, 0, kind) < most,
    );
  const isWanted = (arrow: Arrow): boolean =>
    atRest(arrow) &&
    !given.has(arrow) &&
    hasRoom(arrow) &&
    fought.some((spot) => far(spot, arrow.position) <= NEAR);
  /** The nearest first. */
  const wanted = (): Arrow[] =>
    [...known]
      .filter(isWanted)
      .sort((a, b) => far(position, a.position) - far(position, b.position));

  /** Where to stand for one: on it, or before the wall that it sticks in. */
  const standFor = ({ state, position: at, way }: Arrow): Point => {
    if (state !== 'stuck') return at;
    const before = { x: at.x - way.x * BEFORE_A_WALL, y: at.y, z: at.z - way.z * BEFORE_A_WALL };
    const floor = surroundingsOf(sim).world.ground(stats.radius / 2, before);
    return { ...before, y: floor > -Infinity ? floor : position.y };
  };

  function* round(): Doing {
    const until = sim.tick + FOR_A_ROUND;
    for (let [next] = wanted(); next; [next] = wanted()) {
      const arrow = next;
      for (const commands of comeBy(sim, standFor(arrow), AT_AN_ARROW, pace)) {
        if (sim.tick >= until) break;
        yield commands;
      }
      for (const commands of putHandTo(sim, arrow.position, () => !atRest(arrow))) {
        if (sim.tick >= until) break;
        yield commands;
      }
      if (atRest(arrow)) given.add(arrow);
      if (sim.tick >= until) for (const left of wanted()) given.add(left);
    }
  }

  return {
    detour: () => (wanted().length > 0 ? round() : null),
    seen: (now, hunters) => {
      const arrows = arrowsIn(now);
      for (const event of now.events) {
        // Where his blow or his arrow met one is where he fought.
        if (event.kind === 'hit' && event.by === 0) fought.push({ ...event.at });
        if (event.kind !== 'loosed' || event.character !== 0) continue;
        // He watches it fly, and knows where it came down.
        const arrow = arrows[event.arrow];
        if (arrow) known.add(arrow);
        fought.push({ ...position });
      }
      if (now.tick % LOOKS !== 0) return;
      if (hunters.length > 0) fought.push({ ...position });
      for (const arrow of arrows) {
        if (!known.has(arrow) && atRest(arrow) && seesPlace(now, 0, arrow.position)) {
          known.add(arrow);
        }
      }
    },
  };
}
