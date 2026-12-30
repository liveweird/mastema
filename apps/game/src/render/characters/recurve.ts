import type { Look } from '@mastema/contracts';
import * as pc from 'playcanvas';

/** The shared ranged clip grips a crossbow. Turn the recurve upright for a bow shot,
 * then draw its two lengths of cord to the other hand until the projectile leaves. */
export function createRecurve(
  body: pc.Entity,
  look: Look,
  [topName, bottomName]: readonly [string, string],
  skills: readonly string[],
  holdClear?: (bow: pc.GraphNode, axis: pc.Vec3) => () => void,
) {
  const bow = body.findByName(look.shield?.node ?? '');
  const hand = bow?.parent;
  const fingers = body.findByName('handslot.r');
  const top = bow?.findByName(topName);
  const bottom = bow?.findByName(bottomName);
  if (!bow || !hand || !fingers || !top || !bottom) throw new Error(`Incomplete ${look.id} bow`);
  const shots = new Map(
    look.strikes
      .filter(({ skill }) => skills.includes(skill))
      .map((strike) => [strike.skill, strike]),
  );

  const grip = bow.getLocalRotation().clone();
  const axis = new pc.Vec3().sub2(top.getLocalPosition(), bottom.getLocalPosition()).normalize();
  const clearFloor = holdClear?.(bow, axis);
  const upright = new pc.Quat()
    .setFromAxisAngle(pc.Vec3.UP, 180)
    .mul(new pc.Quat().setFromDirections(axis, pc.Vec3.UP));
  // Each cord starts at its tip and ends one local unit along Y.
  const rest = top.getLocalTransform().transformPoint(pc.Vec3.UP);
  const target = new pc.Vec3();
  const direction = new pc.Vec3();
  const turn = new pc.Quat();
  const inverse = new pc.Mat4();
  const aim = new pc.Quat();
  const stretch = (cord: pc.GraphNode) => {
    direction.sub2(target, cord.getLocalPosition());
    cord.setLocalScale(1, direction.length(), 1);
    cord.setLocalRotation(turn.setFromDirections(pc.Vec3.UP, direction.normalize()));
  };
  let drawing = false;
  return (skill: string | null, time: number) => {
    const shot = skill && bow.parent === hand ? shots.get(skill) : undefined;
    if (shot) {
      const raise = Math.min(1, time / (shot.drawn * 0.8));
      const lower = Math.min(1, Math.max(0, (shot.end - time) / (shot.end - shot.through)));
      aim.copy(hand.getRotation()).invert().mul(body.getRotation()).mul(upright);
      bow.setLocalRotation(turn.slerp(grip, aim, raise * lower));
      clearFloor?.();
      const release = Math.max(0, Math.min(1, (shot.contact - time) / 0.035));
      inverse.invert(bow.getWorldTransform()).transformPoint(fingers.getPosition(), direction);
      target.lerp(rest, direction, raise * release);
      drawing = true;
    } else {
      if (bow.parent === hand && (drawing || clearFloor)) {
        bow.setLocalRotation(grip);
        clearFloor?.();
      }
      if (!drawing) return;
      target.copy(rest);
      drawing = false;
    }
    stretch(top);
    stretch(bottom);
  };
}
