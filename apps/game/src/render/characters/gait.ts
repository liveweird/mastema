// How a character's legs go: which clip, and how far through it. The clip follows the distance that
// the simulation moved the body, so that a foot on the floor does not slide. No engine here, so that
// tests run it in Node.
import type { Look, Stride } from '@mastema/contracts';
import { TICKS_PER_SECOND } from '@mastema/sim';

import type { Duel } from '../../duel';
import { STILL } from '../../feel/motion';
import { changePace } from './skirmisher-gait';

export interface Gait {
  /** The clip of the legs, or `null` for one who stands. */
  stride: Stride | null;
  /** The time in that clip, in seconds. */
  time: number;
  /** How far the legs turn in the hips from the way the clip goes, in degrees towards the left. */
  twist: number;
}

/** A way to go: a clip, gone through forwards or backwards. */
interface Way {
  readonly stride: Stride;
  readonly direction: 1 | -1;
}

/** A way is kept until another fits better by this many degrees, so that it does not flicker. */
const LOYALTY = 8;
/** Going backwards through a clip has to fit better by this much: straight sideways, both fit. */
const FORWARDS = 4;

/** The turn from one angle to another, in degrees, the short way round. */
function turn(from: number, to: number): number {
  const by = (to - from) % 360;
  if (by > 180) return by - 360;
  return by <= -180 ? by + 360 : by;
}

/** Where a way leads, in degrees from straight ahead towards the left. */
const leads = ({ stride, direction }: Way): number =>
  direction === 1 ? stride.towards : stride.towards + 180;

/** The ways to go of one look, by how fast it goes. */
function waysOf({ clips: { sneak, walk, run, left, right } }: Look) {
  const both = (stride: Stride): Way[] => [
    { stride, direction: 1 },
    { stride, direction: -1 },
  ];
  const sideways = [...both(left), ...both(right)];
  return {
    slow: [...both(sneak), ...sideways],
    usual: [...both(walk), ...sideways],
    // Nothing but the clip for a run goes as far in a step, and it goes ahead alone.
    fast: [
      { stride: run, direction: 1 as const },
      { stride: walk, direction: -1 as const },
      ...sideways,
    ],
  };
}

interface Trace {
  x: number;
  z: number;
  way: Way | null;
  twist: number;
  /** How many rounds of its clip it has gone, before the last tick and after it. */
  before: number;
  after: number;
}

/**
 * Follows every character of the fight. Returns a function that says how the legs of one go, `part`
 * of the way through the last tick. It gives the same object, filled again, on every call. The legs
 * of one that is not `live` stay as they were.
 */
export function createGaits(
  duel: Duel,
  looks: readonly Look[],
  live: (id: number) => boolean,
): (id: number, part: number) => Gait {
  const ways = looks.map(waysOf);
  const start = (): Trace[] =>
    duel.sim.characters.map(({ position: { x, z } }) => ({
      x,
      z,
      way: null,
      twist: 0,
      before: 0,
      after: 0,
    }));
  let traces = start();

  const follow = (id: number): void => {
    const trace = traces[id];
    const character = duel.sim.characters[id];
    const look = looks[id];
    const all = ways[id];
    if (!trace || !character || !look || !all) return;
    const { position, facing, stats } = character;
    const dx = position.x - trace.x;
    const dz = position.z - trace.z;
    trace.x = position.x;
    trace.z = position.z;
    if (!live(id)) return;
    const moved = Math.hypot(dx, dz);
    if (moved < STILL) {
      trace.way = null;
      trace.before = trace.after = 0;
      return;
    }
    const speed = moved * TICKS_PER_SECOND;
    const { sneak, walk, run } = stats.speed;
    let open = all.usual;
    if (speed < (sneak + walk) / 2) open = all.slow;
    else if (speed > (walk + run) / 2) open = all.fast;

    // Turned into the body's own view, which faces +z with its left at +x.
    const left = dx * facing.z - dz * facing.x;
    const ahead = dx * facing.x + dz * facing.z;
    const towards = (Math.atan2(left, ahead) * 180) / Math.PI;
    let best: Way | null = null;
    let least = Infinity;
    for (let i = 0; i < open.length; i++) {
      const way = open[i];
      if (!way) continue;
      let off = Math.abs(turn(leads(way), towards));
      if (way === trace.way) off -= LOYALTY;
      if (way.direction === -1) off += FORWARDS;
      if (off >= least) continue;
      least = off;
      best = way;
    }
    const previous = trace.way;
    trace.way = best;
    if (!best) return;
    if (
      look.model === 'goblin-skirmisher' &&
      previous &&
      previous.stride !== best.stride &&
      previous.direction === best.direction
    ) {
      trace.after = changePace(look.clips, previous.stride, best.stride, trace.after);
    }
    trace.twist = turn(leads(best), towards);
    trace.before = trace.after;
    trace.after += (best.direction * moved) / (best.stride.metres * look.scale);
  };

  duel.listen({
    ticked: () => {
      for (let id = 0; id < traces.length; id++) follow(id);
    },
    restarted: () => {
      traces = start();
    },
  });

  const gait: Gait = { stride: null, time: 0, twist: 0 };
  return (id, part) => {
    const trace = traces[id];
    gait.stride = trace?.way?.stride ?? null;
    if (!trace || !gait.stride) return gait;
    const rounds = trace.before + (trace.after - trace.before) * part;
    gait.time = (rounds - Math.floor(rounds)) * gait.stride.seconds;
    gait.twist = trace.twist;
    return gait;
  };
}
