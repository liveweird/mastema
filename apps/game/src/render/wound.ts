// Keeps the frame to the player's own head wound: it is told when a wound begins to narrow his sight
// and when it ends, and, meanwhile, how deep in the picture he stands. No engine here, so that tests
// run it in Node.
import type { Point } from '@mastema/sim';

import type { Switches } from '../debug/picture';
import type { Duel, Pose } from '../duel';
import type { CameraView } from './camera';
import type { Frame } from './frame';
import { hasLostSight } from './view/lost-sight';

/** How far a point lies from the camera, measured along the line it looks, in metres. */
export function depthOf({ eye, target }: CameraView, at: Point): number {
  const x = target.x - eye.x;
  const y = target.y - eye.y;
  const z = target.z - eye.z;
  return (
    ((at.x - eye.x) * x + (at.y - eye.y) * y + (at.z - eye.z) * z) /
    Math.sqrt(x * x + y * y + z * z)
  );
}

/**
 * Returns a function that brings the frame up to the fight, `part` of the way through its last tick.
 * Call it once the camera is where it belongs. It runs every frame.
 */
export function followWound(
  duel: Duel,
  player: number | undefined,
  frame: Pick<Frame, 'wounded' | 'focus'>,
  view: CameraView,
  isOn: Switches['isOn'],
): (part: number) => void {
  let told = false;
  const pose: Pose = { x: 0, y: 0, z: 0, facingX: 0, facingZ: 1 };
  const middle = { x: 0, y: 0, z: 0 };
  return (part) => {
    const who = player === undefined ? undefined : duel.sim.characters[player];
    const hurt = who !== undefined && isOn('blur') && hasLostSight(who);
    if (hurt !== told) {
      told = hurt;
      frame.wounded(hurt);
    }
    if (!hurt) return;
    duel.poseBetween(who.id, part, pose);
    middle.x = pose.x;
    middle.y = pose.y + who.stats.height / 2;
    middle.z = pose.z;
    frame.focus(depthOf(view, middle));
  };
}
