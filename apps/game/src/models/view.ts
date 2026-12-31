// Where the camera of the model browser begins: by the height of the figure or the size of the
// thing, so that each takes about as much of the picture. No DOM, no engine.
import type { Camera } from '@mastema/contracts';
import type { Point } from '@mastema/sim';

import { spotOf } from '../input/aim';
import { CAMERA_FOV } from '../render/camera';
import type { Bounds } from './sizes';

/** The height of a body that the view of content is for, in metres. */
const MADE_FOR = 1.8;
/** It comes no nearer than for a body this high: a goblin is drawn taller than its body. */
const LEAST = 1.35;

/** The view for a figure so high: that of content, so much nearer to the floor under it or farther. */
export function openingView({ eye, target }: Camera['still'], height: number): Camera['still'] {
  const times = Math.max(height, LEAST) / MADE_FOR;
  const scaled = ({ x, y, z }: Point): Point => ({ x: x * times, y: y * times, z: z * times });
  return { eye: scaled(eye), target: scaled(target) };
}

/** The share of the picture's height, or width, that a thing takes, whichever it fills first. */
const TAKES = 0.6;
/** How steeply the camera looks down at what is flat, in degrees. */
const STEEPEST = 40;
/** The nearest and the farthest at which it is ever looked for, in metres, and how closely. */
const SOUGHT = { near: 0.05, far: 200, steps: 40 };

/** The share of the picture, across or down, that the box about these bounds takes. */
function takenBy(view: Camera['still'], { min, max }: Bounds, aspect: number): number {
  const spot = { u: 0, v: 0 };
  const taken = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
  for (const x of [min.x, max.x]) {
    for (const y of [min.y, max.y]) {
      for (const z of [min.z, max.z]) {
        // Behind the camera, which is then much too near.
        if (!spotOf(view, CAMERA_FOV, aspect, { x, y, z }, spot)) return Infinity;
        taken.left = Math.min(taken.left, spot.u);
        taken.right = Math.max(taken.right, spot.u);
        taken.top = Math.min(taken.top, spot.v);
        taken.bottom = Math.max(taken.bottom, spot.v);
      }
    }
  }
  return Math.max(taken.right - taken.left, taken.bottom - taken.top);
}

/**
 * The view of a thing with these bounds, in a picture so wide for its height: from the side that
 * `still` of content sees a figure from, at the middle of the thing, and more from above the
 * flatter it is.
 */
export function framingOf(still: Camera['still'], bounds: Bounds, aspect: number): Camera['still'] {
  const { min, max } = bounds;
  const target = { x: (min.x + max.x) / 2, y: (min.y + max.y) / 2, z: (min.z + max.z) / 2 };
  const [x, y, z] = [
    still.eye.x - still.target.x,
    still.eye.y - still.target.y,
    still.eye.z - still.target.z,
  ];
  const round = Math.atan2(x, z);
  const level = Math.atan2(y, Math.hypot(x, z));
  const stands = Math.min(1, (max.y - min.y) / Math.max(max.x - min.x, max.z - min.z));
  const steep = (STEEPEST * Math.PI) / 180;
  const down = steep + (level - steep) * stands;
  const from = (far: number): Camera['still'] => ({
    target,
    eye: {
      x: target.x + far * Math.cos(down) * Math.sin(round),
      y: target.y + far * Math.sin(down),
      z: target.z + far * Math.cos(down) * Math.cos(round),
    },
  });
  // The farther off, the less it takes: halve until it takes what it should.
  let near = SOUGHT.near;
  let far = SOUGHT.far;
  for (let step = 0; step < SOUGHT.steps; step++) {
    const middle = (near + far) / 2;
    if (takenBy(from(middle), bounds, aspect) > TAKES) near = middle;
    else far = middle;
  }
  return from(far);
}

/** How far the free camera goes about a thing that it first sees by this view. */
export function limitsOf(free: Camera['free'], { eye, target }: Camera['still']): Camera['free'] {
  const far = Math.hypot(eye.x - target.x, eye.y - target.y, eye.z - target.z);
  return {
    ...free,
    nearest: Math.min(free.nearest, far / 3),
    farthest: Math.max(free.farthest, far * 3),
    // What it looks at first may be high over the floor.
    rise: Math.max(free.rise, target.y + 1),
  };
}
