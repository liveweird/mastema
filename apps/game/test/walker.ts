// Walks the player of a run somewhere with commands alone, by the ways that the simulation's paths
// give: as keys would, never by moving him. A shut door that he comes to he opens with his hand.
import {
  type Box,
  type Command,
  doorOf,
  handleOf,
  type PathQuery,
  type Point,
  type Sim,
  step,
  type Waypoint,
} from '@mastema/sim';

/** So near to a waypoint, in metres, he is there: a little more than he walks in a tick. */
const THERE = 0.06;
/** The most ticks for one leg: more than the longest straight one of 120 m takes. */
const MOST_FOR_A_LEG = 3600;
/** So near to the handle of a door, in metres, he stands before it. His hand reaches further. */
const BEFORE_A_DOOR = 1;
/** The most ticks that he waits for a door to open: twice what the hand takes. */
const MOST_FOR_A_DOOR = 60;

export interface Walk {
  /** Whether he got there, within reach of the point and at its height. */
  readonly arrived: boolean;
  /** Each command that changed what he does, with the tick after which it was given. */
  readonly script: readonly { readonly at: number; readonly command: Command }[];
  /** The least height of his feet on the way, and the most. */
  readonly low: number;
  readonly high: number;
}

/** Walks character 0 to `to` and lets him stand there. `seen` is called after each tick. */
export function walkTo(sim: Sim, to: Point, seen: (sim: Sim) => void = () => undefined): Walk {
  const { paths, doors } = sim as Sim & {
    readonly paths: PathQuery;
    readonly doors: { readonly doorways: readonly Box[] } | null;
  };
  const doorways = doors?.doorways ?? [];
  const walker = sim.characters[0];
  if (!walker) throw new Error('Nobody is there to walk');
  const { position, stats } = walker;
  const script: { at: number; command: Command }[] = [];
  let [low, high] = [position.y, position.y];
  const away = (point: Point): number => Math.hypot(point.x - position.x, point.z - position.z);
  let last = '';
  const handle = { x: 0, y: 0, z: 0 };
  /** The shut door before which he stands, if there is one. */
  const shutDoor = (): number =>
    doorways.findIndex((doorway, door) => {
      if (!doorOf(sim, door)?.shut) return false;
      handleOf(doorway, position, 0, handle);
      return away(handle) < BEFORE_A_DOOR && Math.abs(doorway.centre.y - position.y) < 3;
    });
  const tick = (x: number, z: number): void => {
    const command: Command = { kind: 'move', character: 0, x, z, pace: 'walk' };
    // To a hundredth, so that a straight leg is told once.
    const told = `${x.toFixed(2)} ${z.toFixed(2)}`;
    if (told !== last) script.push({ at: sim.tick, command });
    const given = told === last ? [] : [command];
    last = told;
    step(sim, given);
    low = Math.min(low, position.y);
    high = Math.max(high, position.y);
    seen(sim);
  };

  /** Opens the door before him, standing. */
  const open = (door: number): void => {
    tick(0, 0);
    const commands: Command[] = [
      { kind: 'aim', character: 0, x: handle.x, z: handle.z },
      { kind: 'interact', character: 0 },
    ];
    for (const command of commands) script.push({ at: sim.tick, command });
    step(sim, commands);
    for (let i = 0; i < MOST_FOR_A_DOOR && doorOf(sim, door)?.shut; i++) tick(0, 0);
  };

  const way: Waypoint[] = [];
  const arrived = (): boolean => away(to) <= THERE && Math.abs(to.y - position.y) < 0.3;
  // A long way comes in parts: ask again from where the last one ended.
  for (let part = 0; part < 32 && !arrived(); part++) {
    const count = paths.route(stats.radius, position, to, way);
    if (count === 0) break;
    for (let i = 0; i < count; i++) {
      const next = way[i];
      if (!next) break;
      for (let spent = 0; away(next) > THERE && spent < MOST_FOR_A_LEG; spent++) {
        const door = shutDoor();
        if (door >= 0) open(door);
        const length = away(next);
        tick((next.x - position.x) / length, (next.z - position.z) / length);
      }
    }
  }
  tick(0, 0);
  return { arrived: arrived(), script, low, high };
}
