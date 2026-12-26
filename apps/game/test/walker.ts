// Walks the player of a run somewhere with commands alone, by the ways that the simulation's paths
// give: as keys would, never by moving him.
import {
  type Command,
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
  const { paths } = sim as Sim & { readonly paths: PathQuery };
  const walker = sim.characters[0];
  if (!walker) throw new Error('Nobody is there to walk');
  const { position, stats } = walker;
  const script: { at: number; command: Command }[] = [];
  let [low, high] = [position.y, position.y];
  const away = (point: Point): number => Math.hypot(point.x - position.x, point.z - position.z);
  let last = '';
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
        const length = away(next);
        tick((next.x - position.x) / length, (next.z - position.z) / length);
      }
    }
  }
  tick(0, 0);
  return { arrived: arrived(), script, low, high };
}
