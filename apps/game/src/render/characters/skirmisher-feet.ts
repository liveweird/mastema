import type { Look, Stride, Strike } from '@mastema/contracts';
import * as pc from 'playcanvas';

import { midstance } from './skirmisher-gait';

interface Leg {
  upper: pc.GraphNode;
  lower: pc.GraphNode;
  foot: pc.GraphNode;
  toes: pc.GraphNode;
}

// What the skirmisher can stand on, in the bind pose: the points of each sole that come lowest as
// the foot tilts, from the heel to the claws. The sculpt's two feet are not alike
// (tools/assets/goblin-v2). tests/skirmisher-feet.test.ts holds them to its mesh.
const CLEARANCE = 0.001;
const SOLES = {
  l: [
    [0.1403, 0.0287, -0.083],
    [0.1884, 0.0261, -0.0738],
    [0.1177, 0.0242, -0.052],
    [0.21, 0.0204, -0.0466],
    [0.1285, 0.0141, -0.025],
    [0.2217, 0.0141, -0.0121],
    [0.2606, 0.0142, 0.0877],
    [0.1092, 0.0147, 0.1487],
    [0.1081, 0.015, 0.1655],
    [0.2813, 0.0147, 0.1569],
    [0.1232, 0.0143, 0.206],
    [0.2187, 0.0168, 0.203],
    [0.2552, 0.0213, 0.1896],
    [0.1647, 0.0287, -0.085],
    [0.1808, 0.0211, 0.2138],
    [0.2801, 0.0172, 0.1371],
    [0.1092, 0.0221, 0.189],
    [0.2602, 0.023, 0.0658],
    // Under the ball, where the toes bend.
    [0.1585, 0.0141, 0.1213],
    [0.21, 0.0141, 0.1213],
  ],
  r: [
    [-0.1473, 0.0277, -0.0704],
    [-0.1982, 0.0232, -0.0535],
    [-0.1166, 0.0185, -0.0366],
    [-0.2065, 0.0142, -0.027],
    [-0.1313, 0.0141, -0.0216],
    [-0.2113, 0.0141, -0.0008],
    [-0.2359, 0.0141, 0.1112],
    [-0.0919, 0.0158, 0.1624],
    [-0.094, 0.0148, 0.1806],
    [-0.2613, 0.0157, 0.1721],
    [-0.1038, 0.0157, 0.2197],
    [-0.1165, 0.0145, 0.2172],
    [-0.1939, 0.0158, 0.2143],
    [-0.2301, 0.0149, 0.1947],
    [-0.1239, 0.0289, -0.0575],
    [-0.1728, 0.0279, -0.0697],
    [-0.1537, 0.0172, 0.2206],
    [-0.2323, 0.0142, 0.078],
    [-0.15, 0.0141, 0.1213],
    [-0.2, 0.0141, 0.1213],
  ],
} as const;

/** Bind before the look changes the length and scale of the bones. */
export function skirmisherFeet(
  model: pc.Entity,
  hips: pc.GraphNode,
  legs: Leg[],
  { clips, strikes }: Look,
) {
  const dodges = new Set(Object.values(clips.dodge).map(({ clip }) => clip));
  const strides = new Map(
    [clips.sneak, clips.walk, clips.run, clips.left, clips.right].map((s) => [s.clip, s]),
  );
  const attacks = new Map(strikes.map((strike) => [strike.clip, strike]));
  const braced = new Set(
    [clips.guard, clips.parry, clips.jarred, clips.flinch, clips.reel].map((part) => part.clip),
  );
  const local = (node: pc.GraphNode) =>
    new pc.Mat4().invert(node.getWorldTransform()).mul(model.getWorldTransform());
  const feet = legs.map(({ upper, lower, foot, toes }) => {
    const ankle = local(foot);
    const ball = local(toes);
    const side = foot.name.endsWith('.l') ? 1 : -1;
    const points = SOLES[side > 0 ? 'l' : 'r'].map(([x, y, z]) => {
      const point = new pc.Vec3(x, y, z);
      return {
        foot: ankle.transformPoint(point),
        toes: ball.transformPoint(point),
        // Same linear transfer from the ankle to the toe joint as the skin.
        share: pc.math.clamp((z - 0.065) / 0.088, 0, 1),
      };
    });
    return {
      upper,
      lower,
      foot,
      toes,
      points,
      side,
      hip: new pc.Vec3(),
      soleUp: ankle.transformVector(pc.Vec3.UP).normalize(),
      toeUp: ball.transformVector(pc.Vec3.UP).normalize(),
      flatFoot: new pc.Quat().setFromMat4(ankle).invert(),
      flatToes: toes.getLocalRotation().clone(),
      target: new pc.Vec3(),
      rotation: new pc.Quat(),
      height: 0,
    };
  });

  type Foot = (typeof feet)[number];
  const moved = new pc.Vec3();
  const turn = new pc.Quat();
  const flat = new pc.Quat();
  const direction = new pc.Vec3();
  const pole = new pc.Vec3();
  const knee = new pc.Vec3();
  const from = new pc.Vec3();
  const to = new pc.Vec3();
  const inverse = new pc.Mat4();
  const ankle = new pc.Mat4();
  const ball = new pc.Mat4();
  const thigh = new pc.Quat();
  const shin = new pc.Quat();
  const curl = new pc.Quat();

  // Let the heel rise and the toes curl as the foot leaves the floor.
  const level = (rotation: pc.Quat, normal: pc.Vec3, free: number): void => {
    rotation.transformVector(normal, moved);
    flat.setFromDirections(moved, pc.Vec3.UP).mul(rotation);
    rotation.slerp(flat, rotation, free);
  };

  const measure = (leg: Foot): void => {
    const { foot, toes, points, target, rotation } = leg;
    const scale = foot.getLocalScale();
    ankle.setTRS(target, rotation, scale);
    ball.mul2(ankle, toes.getLocalTransform());
    leg.height = Infinity;
    for (let j = 0; j < points.length; j++) {
      const point = points[j];
      if (!point) continue;
      const y = ankle.transformPoint(point.foot, moved).y;
      const end = ball.transformPoint(point.toes, moved).y;
      leg.height = Math.min(leg.height, pc.math.lerp(y, end, point.share));
    }
  };

  // Hold the claw tips as well as the ankle. A planted foot must not swivel
  // with the hips. Release both joints together into the original swing.
  const plant = (leg: Foot, yaw: number, weight: number): void => {
    flat.setFromAxisAngle(pc.Vec3.UP, yaw).mul(leg.flatFoot);
    leg.rotation.slerp(leg.rotation, flat, weight);
    leg.toes.setLocalRotation(curl.slerp(leg.toes.getLocalRotation(), leg.flatToes, weight));
  };

  // Running_B has a longer support phase than Running_A and the strafes.
  // Phase follows distance (gait.ts), including when a clip runs backwards.
  const travel = (leg: Foot, stride: Stride, time: number, twist: number): void => {
    // A moving stab slows to Walking_A without the crouch. Only one foot
    // leaves the ground at a time, even while the weapon makes contact.
    if (stride === clips.sneak) {
      const phase = step(leg, time, twist);
      const swing = pc.math.smoothstep(0.5, 1, phase);
      const lift = 4 * swing * (1 - swing);
      plant(leg, twist, 1 - lift * 0.6);
      measure(leg);
      leg.target.y += CLEARANCE - leg.height + 0.11 * lift;
      return;
    }
    const middle = midstance(clips, stride) + (leg.side < 0 ? 0.5 : 0);
    const phase = time / stride.seconds - middle;
    const offset = phase - Math.round(phase);
    const span = clips.sneak.metres / (4 * stride.metres);
    const weight = 1 - pc.math.smoothstep(span, span + 0.075, Math.abs(offset));
    const yaw = stride.towards + twist;
    const { target } = leg;
    moved.set(leg.side * 0.171, target.y, -0.08 - stride.metres * offset);
    turn.setFromAxisAngle(pc.Vec3.UP, yaw).transformVector(moved, to);
    target.lerp(target, to, weight);
    plant(leg, yaw, weight);
    measure(leg);
    // Both feet can leave the floor. Retain the clearance of the swinging
    // foot as the pose eases away from the contact interval.
    const lift = (1 - weight) * Math.max(0.04, leg.height);
    target.y += CLEARANCE - leg.height + lift;
  };

  const stance = ({ side, target }: Foot): void => {
    target.x = side * 0.415;
    target.z = side > 0 ? -0.04 : -0.01;
  };

  const strikeAt = (leg: Foot, strike: Strike | undefined, time: number): void => {
    const { side, target } = leg;
    plant(leg, side > 0 ? 20 : -12, 1);
    stance(leg);
    let lift = 0;
    if (strike?.skill === 'goblin-stab' && side < 0) {
      // Step into the knife on the right, with the left foot braced.
      const { drawn, contact, through, end } = strike;
      const advance =
        pc.math.smoothstep(drawn * 0.7, contact, time) - pc.math.smoothstep(through, end, time);
      target.z += 0.22 * advance;
      lift = 0.2 * advance * (1 - advance);
    } else if (strike?.skill === 'goblin-lunge') {
      // The simulation carries the whole figure during the active ticks.
      const { drawn, contact, through } = strike;
      const rise = pc.math.smoothstep(drawn, contact, time);
      const land = pc.math.smoothstep(through, through + (side < 0 ? 0.09 : 0.24), time);
      const air = rise - land;
      target.z -= side * 0.22 * air;
      lift = (side > 0 ? 0.16 : 0.09) * air;
      leg.rotation.mul(turn.setFromAxisAngle(pc.Vec3.RIGHT, (side > 0 ? 30 : -8) * air));
    }
    measure(leg);
    target.y += CLEARANCE - leg.height + lift;
  };

  // Aim the thigh and shin at the triangle's two sides, keeping their twist.
  const aim = (rotation: pc.Quat, offset: pc.Vec3, axis: pc.Vec3): void => {
    rotation.transformVector(offset, from).normalize();
    rotation.mul2(turn.setFromDirections(from, axis.normalize()), rotation);
  };

  const reach = ({ upper, lower, foot, target, hip, rotation }: Foot, pelvis: pc.Quat): void => {
    const a = lower.getLocalPosition().length();
    const b = foot.getLocalPosition().length();
    direction.sub2(target, hip);
    const distance = Math.max(1e-6, direction.length());
    direction.normalize();
    thigh.mul2(pelvis, upper.getLocalRotation());
    thigh.transformVector(pc.Vec3.RIGHT, moved);
    pole.cross(direction, moved).normalize();
    // The cosine rule locates the knee along the hip-to-ankle line and
    // the pole above gives the direction it bends away from that line.
    const along = (a * a + distance * distance - b * b) / (2 * distance);
    const ahead = Math.sqrt(Math.max(0, a * a - along * along));
    knee.copy(direction).mulScalar(along).add(pole.mulScalar(ahead));
    to.sub2(target, hip).sub(knee);
    aim(thigh, lower.getLocalPosition(), knee);
    shin.mul2(thigh, lower.getLocalRotation());
    aim(shin, foot.getLocalPosition(), to);
    upper.setLocalRotation(turn.copy(pelvis).invert().mul(thigh));
    lower.setLocalRotation(turn.copy(thigh).invert().mul(shin));
    foot.setLocalRotation(turn.copy(shin).invert().mul(rotation));
  };

  // The throw winds up over the left foot. Step onto the right before
  // releasing the left for the kick back. Marks are relative to the figure.
  const throwing = ({ side, target }: Foot, time: number, lift: number): void => {
    if (side < 0) {
      const step = pc.math.smoothstep(0.51, 0.65, time);
      target.x = -0.24;
      target.z = pc.math.lerp(-0.25, 0.13, step);
      target.y += 0.18 * step * (1 - step);
    } else {
      const release = pc.math.smoothstep(0.65, 0.76, time);
      target.x = pc.math.lerp(0.24, target.x, release);
      target.z = pc.math.lerp(-0.05, target.z, release);
      target.y += lift * release;
    }
  };

  // The left foot lands just before the loop wraps. While planted it moves
  // back exactly as far as the simulation advances. Swing it forward between plants.
  const step = ({ side, target }: Foot, time: number, twist: number): number => {
    const middle = midstance(clips, clips.sneak);
    const phase = (time / clips.sneak.seconds + (side > 0 ? 0.25 : 0.75) - middle) % 1;
    const progress = 0.25 - phase + pc.math.smoothstep(0.5, 1, phase);
    moved.set(side * 0.171, target.y, clips.sneak.metres * progress - 0.08);
    turn.setFromAxisAngle(pc.Vec3.UP, twist).transformVector(moved, target);
    return phase;
  };

  // A wide step can exceed the reach of the leg. Give at the hips before
  // solving either knee, so neither foot is pulled off its mark.
  const excess = ({ lower, foot, target, hip }: Foot): number => {
    const length = lower.getLocalPosition().length() + foot.getLocalPosition().length();
    const across = (target.x - hip.x) ** 2 + (target.z - hip.z) ** 2;
    const down = Math.sqrt(Math.max(0, length * length - across));
    return hip.y - target.y - down;
  };

  const read = ({ upper, foot, hip, target, rotation }: Foot): void => {
    inverse.transformPoint(upper.getPosition(), hip);
    inverse.transformPoint(foot.getPosition(), target);
    rotation.setFromMat4(ankle.mul2(inverse, foot.getWorldTransform()));
  };

  // In a crouch the lower foot sets the floor for the other foot.
  const settle = (leg: Foot): void => {
    const { rotation, target, toes } = leg;
    level(rotation, leg.soleUp, pc.math.smoothstep(0.165, 0.47, target.y));
    curl.mul2(rotation, toes.getLocalRotation());
    level(curl, leg.toeUp, pc.math.smoothstep(0.18, 0.5, target.y));
    toes.setLocalRotation(turn.copy(rotation).invert().mul(curl));
  };

  return (pelvis: pc.Quat, crouch: boolean, clip: string, time: number, twist: number): void => {
    const dodge = !crouch && dodges.has(clip);
    const throws = clip === clips.throw.clip;
    const stride = crouch ? undefined : strides.get(clip);
    const strike = attacks.get(clip);
    const combat = stride || strike || (!crouch && braced.has(clip));
    if (!combat && !dodge && !throws && !crouch && clip !== clips.idle.clip) return;

    // All distances here are in model space, even during the startle stretch.
    inverse.invert(model.getWorldTransform());
    let lowest = Infinity;
    let lowHip = Infinity;
    let rise = 0;
    for (let i = 0; i < feet.length; i++) {
      const leg = feet[i];
      if (!leg) continue;
      read(leg);
      if (combat) {
        if (stride) travel(leg, stride, time, twist);
        else strikeAt(leg, strike, time);
        rise = Math.min(rise, -excess(leg));
      } else {
        if (!dodge) settle(leg);
        measure(leg);
        lowest = Math.min(lowest, leg.height);
        lowHip = Math.min(lowHip, leg.hip.y);
      }
    }
    const { x, y, z } = hips.getLocalPosition();
    if (dodge) {
      // Keep the roll onto the claws and any lift already in the dodge.
      hips.setLocalPosition(x, y + Math.max(0, CLEARANCE - lowest), z);
      return;
    }
    if (!combat) {
      // Leave room under the trailing knee even in the lowest sideways step.
      const drop = crouch ? Math.min(0.16, lowHip - lowest - 0.55) : throws ? 0.055 : 0;
      rise = CLEARANCE - lowest - drop;
    }
    hips.setLocalPosition(x, y + rise, z);
    for (let i = 0; i < feet.length; i++) {
      const leg = feet[i];
      if (!leg) continue;
      leg.hip.y += rise;
      if (!combat) {
        leg.target.y += CLEARANCE - leg.height;
        const lift = leg.height - lowest;
        if (throws) throwing(leg, time, lift);
        else if (clip === clips.idle.clip) stance(leg);
        else {
          // A crouched step skims the floor. Ignore the small sway at contact.
          leg.target.y += Math.max(0, lift - 0.016) * 0.36;
          if (clip === clips.sneak.clip) step(leg, time, twist);
        }
      }
      reach(leg, pelvis);
    }
  };
}
