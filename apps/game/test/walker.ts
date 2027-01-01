// Walks the player of a run somewhere with commands alone, by the ways that the simulation's paths
// give: as keys would, never by moving him. A shut door that he comes to he opens with his hand, and
// quietly if he sneaks. Before one that burns he stands back and waits until it is gone.
import {
  type Box,
  burnableOf,
  type Command,
  doorOf,
  handleOf,
  type Pace,
  type PathQuery,
  type Point,
  type Sim,
  step,
  type Waypoint,
} from '@mastema/sim';

/** So near to a waypoint, in metres, he is there: a little more than he walks in a tick. */
const THERE = 0.06;
/**
 * So near to one that lies higher or lower than he stands. The paths hold for 5 cm: a centimetre
 * more can leave him at the foot of a stair's first tread, to walk on beneath the stair.
 */
const THERE_ON_ANOTHER_HEIGHT = 0.05;
/** The most ticks for one leg: more than the longest straight one of 120 m takes. */
const MOST_FOR_A_LEG = 3600;
/** So near to the handle of a door, in metres, he stands before it. His hand reaches further. */
const BEFORE_A_DOOR = 1;
/** So far from the middle of a door that burns he stands: out of its flames, in metres. */
const STANDS_BACK = 1.2;
/** The most ticks that he waits for a door to open: twice what the hand takes. */
const MOST_FOR_A_DOOR = 60;
/** As `MOST_FOR_A_DOOR`, for one who sneaks, whose hand takes longer over it. */
const MOST_FOR_A_QUIET_DOOR = 150;
/** How far the foot of a door on his own floor is above or below his feet at most, in metres. */
const ON_HIS_FLOOR = 1;

export interface Walk {
  /** Whether he got there, within reach of the point and at its height. */
  readonly arrived: boolean;
  /** Each command that changed what he does, with the tick after which it was given. */
  readonly script: readonly { readonly at: number; readonly command: Command }[];
  /** The least height of his feet on the way, and the most. */
  readonly low: number;
  readonly high: number;
}

/** The commands of a walk, tick for tick. It returns whether he got there. */
export type Walking = Generator<readonly Command[], boolean, void>;

/**
 * What takes character 0 to `to` and lets him stand there: the commands for each tick, only those
 * that change what he does. The caller steps with each before it asks for the next, and may leave the
 * walk off at any tick. Left out, he walks, and as the Warrior has always gone: a shut door a storey
 * above or below counts as one before him too, at which he presses in vain. One who is given a `pace`,
 * asked on every tick, takes only a door of his own floor for one: where he has no torch in his hand,
 * a press in vain takes the one at his feet.
 */
export function* walking(sim: Sim, to: Point, pace?: () => Pace): Walking {
  const { paths, doors } = sim as Sim & {
    readonly paths: PathQuery;
    readonly doors: { readonly doorways: readonly Box[] } | null;
  };
  const doorways = doors?.doorways ?? [];
  const walker = sim.characters[0];
  if (!walker) throw new Error('Nobody is there to walk');
  const { position, stats } = walker;
  const away = (point: Point): number => Math.hypot(point.x - position.x, point.z - position.z);
  const passed = (next: Point): boolean =>
    away(next) <= (next.y === position.y ? THERE : THERE_ON_ANOTHER_HEIGHT);
  let last = '';
  const handle = { x: 0, y: 0, z: 0 };
  /** The shut door before which he stands, if there is one. */
  const shutDoor = (): number =>
    doorways.findIndex((doorway, door) => {
      if (!doorOf(sim, door)?.shut) return false;
      handleOf(doorway, position, 0, handle);
      const { centre, size } = doorway;
      const near = pace
        ? Math.abs(centre.y - size.y / 2 - position.y) < ON_HIS_FLOOR
        : Math.abs(centre.y - position.y) < 3;
      return away(handle) < BEFORE_A_DOOR && near;
    });
  const tick = (x: number, z: number): readonly Command[] => {
    const command: Command = { kind: 'move', character: 0, x, z, pace: pace?.() ?? 'walk' };
    // To a hundredth, so that a straight leg is told once.
    const told = `${command.pace} ${x.toFixed(2)} ${z.toFixed(2)}`;
    const given = told === last ? [] : [command];
    last = told;
    return given;
  };

  /** Opens the door before him, standing. */
  function* open(door: number): Generator<readonly Command[], void, void> {
    const most = pace?.() === 'sneak' ? MOST_FOR_A_QUIET_DOOR : MOST_FOR_A_DOOR;
    yield tick(0, 0);
    yield [
      { kind: 'aim', character: 0, x: handle.x, z: handle.z },
      { kind: 'interact', character: 0 },
    ];
    for (let i = 0; i < most && doorOf(sim, door)?.shut; i++) yield tick(0, 0);
  }

  const burns = (door: number): boolean => {
    const thing = doorOf(sim, door)?.thing ?? -1;
    return thing >= 0 && burnableOf(sim, thing)?.stage === 'burning';
  };

  /** Stands back from a door that burns, and waits until it is gone. */
  function* waitBefore(door: number): Generator<readonly Command[], void, void> {
    const centre = doorways[door]?.centre ?? position;
    while (burns(door)) {
      const far = away(centre);
      const back = far < STANDS_BACK && far > 0 ? 1 / far : 0;
      yield tick((position.x - centre.x) * back, (position.z - centre.z) * back);
    }
  }

  const way: Waypoint[] = [];
  const arrived = (): boolean => away(to) <= THERE && Math.abs(to.y - position.y) < 0.3;
  // A long way comes in parts: ask again from where the last one ended.
  for (let part = 0; part < 32 && !arrived(); part++) {
    const count = paths.route(stats.radius, position, to, way);
    if (count === 0) break;
    for (let i = 0; i < count; i++) {
      const next = way[i];
      if (!next) break;
      for (let spent = 0; !passed(next) && spent < MOST_FOR_A_LEG; spent++) {
        const door = shutDoor();
        if (door >= 0) yield* burns(door) ? waitBefore(door) : open(door);
        const length = away(next);
        yield tick((next.x - position.x) / length, (next.z - position.z) / length);
      }
    }
  }
  yield tick(0, 0);
  return arrived();
}

/** Walks character 0 to `to` and lets him stand there. `seen` is called after each tick. */
export function walkTo(sim: Sim, to: Point, seen: (sim: Sim) => void = () => undefined): Walk {
  const position = sim.characters[0]?.position;
  if (!position) throw new Error('Nobody is there to walk');
  const script: { at: number; command: Command }[] = [];
  let [low, high] = [position.y, position.y];
  const way = walking(sim, to);
  let next = way.next();
  for (; !next.done; next = way.next()) {
    for (const command of next.value) script.push({ at: sim.tick, command });
    step(sim, next.value);
    low = Math.min(low, position.y);
    high = Math.max(high, position.y);
    seen(sim);
  }
  return { arrived: next.value, script, low, high };
}
