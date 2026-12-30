import type { Look } from '@mastema/contracts';
import * as pc from 'playcanvas';

import { ARCHER_CORDS } from './painted-look';
import { createRecurve } from './recurve';

/** Rolls the fitted bow toward level when the low hand would put its wood into the floor. */
function clearBow(body: pc.Entity, bow: pc.GraphNode, axis: pc.Vec3): () => void {
  const normal = new pc.Vec3().cross(axis, pc.Vec3.BACK).normalize();
  const localUp = new pc.Vec3();
  const worldNormal = new pc.Vec3();
  const worldScale = new pc.Vec3();
  const inverse = new pc.Quat();
  const level = new pc.Quat();
  const trial = new pc.Quat();
  const turn = new pc.Quat();
  // The fitted mesh extends a little beyond the two nocks. These bounds are in bow units,
  // along its limbs, along the depth of the curve and across its plane, respectively.
  const extent = (projection: number, min: number, max: number): number =>
    projection * (projection >= 0 ? min : max);
  const lowest = (rotation: pc.Quat): number => {
    inverse.copy(rotation).invert().transformVector(pc.Vec3.UP, localUp);
    return (
      extent(localUp.dot(axis), -0.82, 0.8) +
      extent(localUp.z, -0.115, 0.135) +
      extent(localUp.dot(normal), -0.035, 0.1)
    );
  };
  return () => {
    const grip = bow.getPosition().y - body.getPosition().y;
    const size = bow.getWorldTransform().getScale(worldScale).y;
    const room = (grip - 0.012) / size;
    turn.copy(bow.getRotation());
    if (lowest(turn) >= -room) return;

    // Keep the side of the bow facing away from the floor when possible. If that still cannot clear
    // the floor, flatten with the narrower side down instead.
    turn.transformVector(normal, worldNormal);
    const up = worldNormal.y >= 0 || room < 0.1 ? pc.Vec3.UP : pc.Vec3.DOWN;
    level.setFromDirections(worldNormal, up).mul(turn);
    let low = 0;
    let high = 1;
    for (let i = 0; i < 7; i++) {
      const share = (low + high) / 2;
      if (lowest(trial.slerp(turn, level, share)) >= -room) high = share;
      else low = share;
    }
    bow.setRotation(trial.slerp(turn, level, high));
  };
}

export function createArcherBow(body: pc.Entity, look: Look) {
  return createRecurve(body, look, ARCHER_CORDS, ['goblin-shot'], (bow, axis) =>
    clearBow(body, bow, axis),
  );
}

/** The shared crossbow shot sits at the waist on this hunched rig. Keep the clip's
 * wrist turns, but raise both arms to draw along the line of fire. */
export function archerDraw(model: pc.Entity, look: Look, bone: (name: string) => pc.GraphNode) {
  const shot = look.strikes.find(({ skill }) => skill === 'goblin-shot');
  if (!shot) throw new Error('Missing goblin shot');
  const current = new pc.Vec3();
  const target = new pc.Vec3();
  const turn = new pc.Quat();
  const lift = new pc.Quat();
  const aim = (from: string, to: string, x: number, y: number, z: number) => {
    const joint = bone(from);
    const end = bone(to);
    const direction = new pc.Vec3(x, y, z).normalize();
    return (share: number) => {
      current.sub2(end.getPosition(), joint.getPosition()).normalize();
      model.getRotation().transformVector(direction, target);
      turn.setFromDirections(current, target);
      lift.slerp(pc.Quat.IDENTITY, turn, share);
      joint.setRotation(lift.mul(joint.getRotation()));
    };
  };
  const bowArm = aim('upperarm.l', 'lowerarm.l', 0.26, 0.21, 1);
  const bowHand = aim('lowerarm.l', 'handslot.l', -0.37, 0.1, 1);
  const drawArm = aim('upperarm.r', 'lowerarm.r', -0.61, -0.02, 0.87);
  const drawHand = aim('lowerarm.r', 'handslot.r', 1, 0.05, 0.9);
  return (clip: string, time: number) => {
    if (clip !== shot.clip) return;
    const t = pc.math.clamp(
      Math.min(time / shot.drawn, (shot.end - time) / (shot.end - shot.through)),
      0,
      1,
    );
    const share = t * t * (3 - 2 * t);
    bowArm(share);
    bowHand(share);
    drawArm(share);
    drawHand(share);
  };
}
