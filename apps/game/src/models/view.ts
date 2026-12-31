// Where the camera of the model browser begins: by the height of the figure, so that each takes about
// as much of the picture. No DOM, no engine.
import type { Camera } from '@mastema/contracts';
import type { Point } from '@mastema/sim';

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
