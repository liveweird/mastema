// A thing that leaves the hand for a place on the body: the shield of one whose shield hand holds a
// torch, and what a figure takes up for one skill alone.
import type { Slung } from '@mastema/contracts';
import type * as pc from 'playcanvas';

/**
 * Returns a function that hangs what `held` is on `back`, or puts it in the hand again where the
 * file had it. It moves the thing only when that changes, so it may be asked on every frame.
 */
export function createSling(
  held: pc.GraphNode,
  back: pc.GraphNode,
  { at, turn }: Slung,
  sheathed?: pc.GraphNode | null,
): (slung: boolean) => void {
  const hand = held.parent;
  if (!hand) throw new Error(`No hand holds '${held.name}'`);
  const position = held.getLocalPosition().clone();
  const rotation = held.getLocalRotation().clone();
  if (sheathed) sheathed.enabled = false;
  let hangs = false;
  return (slung) => {
    if (slung === hangs) return;
    hangs = slung;
    if (sheathed) {
      sheathed.enabled = slung;
      held.enabled = !slung;
    }
    held.reparent(slung ? back : hand);
    if (slung) {
      held.setLocalPosition(at.x, at.y, at.z);
      held.setLocalEulerAngles(turn.x, turn.y, turn.z);
    } else {
      held.setLocalPosition(position);
      held.setLocalRotation(rotation);
    }
  };
}
