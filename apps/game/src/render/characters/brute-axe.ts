import type { Look } from '@mastema/contracts';
import * as pc from 'playcanvas';

// The two fists were sculpted closed on one shaft. Carry its midpoint with
// the animated hands, then solve the elbows to reach the two fixed grips.
export function bruteGrip(model: pc.Entity, look: Look, bone: (name: string) => pc.GraphNode) {
  const arms = ['r', 'l'].map((side, i) => ({
    sign: i ? 1 : -1,
    shoulder: bone('upperarm.' + side),
    elbow: bone('lowerarm.' + side),
    wrist: bone('wrist.' + side),
    hand: bone('hand.' + side),
    socket: bone('handslot.' + side),
    start: new pc.Vec3(),
    upper: 0,
    lower: 0,
    half: 0,
    pole: new pc.Vec3(i ? 1 : -1, -0.65, -0.38),
  }));
  const strikes = new Map(look.strikes.map((strike) => [strike.clip, strike]));
  const center = new pc.Vec3(),
    shaft = new pc.Vec3(),
    edge = new pc.Vec3(),
    normal = new pc.Vec3();
  const offset = new pc.Vec3(),
    animated = new pc.Vec3(),
    target = new pc.Vec3(),
    reach = new pc.Vec3();
  const bend = new pc.Vec3(),
    plane = new pc.Vec3(),
    along = new pc.Vec3(),
    across = new pc.Vec3();
  const basis = new pc.Mat4(),
    rotation = new pc.Quat(),
    grip = new pc.Quat(),
    parentTurn = new pc.Quat();
  const inverse = new pc.Mat4(),
    relative = new pc.Mat4();
  // Work inside the model. The startle effect stretches its ancestors
  // differently on each axis, so world-space distances would split the grip.
  const position = (node: pc.GraphNode, dest: pc.Vec3) =>
    inverse.transformPoint(node.getPosition(), dest).mulScalar(look.scale);
  const orient = (node: pc.GraphNode, turn: pc.Quat) => {
    if (!node.parent) return;
    relative.mul2(inverse, node.parent.getWorldTransform());
    node.setLocalRotation(parentTurn.setFromMat4(relative).invert().mul(turn));
  };
  const frame = (x: pc.Vec3, y: pc.Vec3, z: pc.Vec3) => {
    const d = basis.data;
    d[0] = x.x;
    d[1] = x.y;
    d[2] = x.z;
    d[4] = y.x;
    d[5] = y.y;
    d[6] = y.z;
    d[8] = z.x;
    d[9] = z.y;
    d[10] = z.z;
    return rotation.setFromMat4(basis);
  };
  const { smoothstep, lerp } = pc.math;
  return (clip: string, time: number) => {
    inverse.invert(model.getWorldTransform());
    animated.set(0, 0, 0);
    for (let i = 0; i < arms.length; i++) {
      const arm = arms[i];
      if (!arm) continue;
      position(arm.shoulder, arm.start);
      position(arm.elbow, offset);
      position(arm.hand, target);
      arm.upper = arm.start.distance(offset);
      arm.lower = offset.distance(target);
      arm.half =
        0.24 * look.scale * relative.mul2(inverse, arm.hand.getWorldTransform()).getScale(offset).x;
      animated.add(target);
    }
    animated.mulScalar(0.5);
    center.set(-0.04 + 0.48 * animated.x, 0.54 + 0.44 * animated.y, 0.73 + 0.22 * animated.z);
    shaft.set(0.9, 0.38, -0.18);
    edge.set(0, 1, 0);
    const strike = strikes.get(clip);
    if (strike) {
      // Match the tell, impact and follow-through to the original clip's markers.
      const wind = smoothstep(0, strike.drawn, time);
      const swing = smoothstep(strike.drawn, strike.contact, time);
      const follow = smoothstep(strike.contact, strike.through, time);
      const amount = wind * (1 - smoothstep(strike.through, strike.end, time));
      if (strike.skill === 'brute-slam') {
        offset.set(0.33 - 0.46 * swing, 1.66 - 0.9 * swing - 0.08 * follow, 0.57 + 0.2 * swing);
        reach.set(0.39 - 0.25 * swing, 0.9 - 1.17 * swing - 0.16 * follow, -0.14 + 1.1 * swing);
        edge.x = -0.8 * amount * (1 - swing);
      } else if (strike.skill === 'brute-sweep') {
        offset.set(
          0.47 - 0.53 * swing - 0.27 * follow,
          0.99 - 0.15 * swing,
          0.49 + 0.27 * swing - 0.1 * follow,
        );
        reach.set(0.97 - 0.92 * swing - 0.59 * follow, 0.27 - 0.34 * swing, -0.13 + 1.12 * swing);
        edge.x = 0.85 * amount * swing;
      } else if (strike.skill === 'brute-backhand') {
        offset.set(-0.46 + 0.33 * swing + 0.14 * follow, 0.91 - 0.12 * swing, 0.4 + 0.4 * swing);
        reach.set(0.33 + 0.06 * follow, 0.09 - 0.27 * swing, 0.94);
        edge.x = -0.6 * amount;
      } else {
        offset.set(animated.x, 1.55 + 0.28 * animated.y, 0.59);
        reach.set(1, 0.13, -0.08);
      }
      center.lerp(center, offset, amount);
      shaft.lerp(shaft, reach, amount);
    } else if (clip === look.clips.death.clip) {
      const fallen = smoothstep(0.15, 0.55, time);
      center.y = lerp(center.y, 0.62, fallen);
      center.z = lerp(center.z, 0.03, fallen);
      shaft.lerp(shaft, offset.set(1, -0.12, 0.15), fallen);
    }
    shaft.normalize();
    normal.cross(edge, shaft).normalize();
    edge.cross(shaft, normal);
    grip.copy(frame(edge, shaft, normal));

    // Project the whole haft into both arms' reach before bending either arm.
    for (let i = 0; i < 3; i++)
      for (let j = 0; j < arms.length; j++) {
        const arm = arms[j];
        if (!arm) continue;
        const { shoulder, elbow, hand, sign, half, upper: a, lower: b } = arm;
        target
          .copy(shaft)
          .mulScalar(sign * half)
          .add(center);
        reach.sub2(target, arm.start);
        const d = Math.max(0.0001, reach.length());
        if (i < 2) {
          if (d > (a + b) * 0.99) center.add(reach.mulScalar(((a + b) * 0.99) / d - 1));
          continue;
        }
        reach.mulScalar(1 / d);
        plane.cross(reach, arm.pole).normalize();
        bend.cross(plane, reach);
        const run = (a * a - b * b + d * d) / (2 * d);
        const rise = Math.sqrt(Math.max(0, a * a - run * run));
        along.copy(reach).mulScalar(run).add(bend.mulScalar(rise)).normalize();
        across.cross(along, plane);
        orient(shoulder, frame(across, along, plane));
        along.sub2(target, position(elbow, offset)).normalize();
        across.cross(along, plane);
        orient(elbow, frame(across, along, plane));
        arm.wrist.setLocalRotation(pc.Quat.IDENTITY);
        hand.setPosition(
          model.getWorldTransform().transformPoint(target.mulScalar(1 / look.scale), offset),
        );
        orient(hand, grip);
        arm.socket.setLocalPosition(0, 0, 0);
        arm.socket.setLocalRotation(pc.Quat.IDENTITY);
      }
  };
}
