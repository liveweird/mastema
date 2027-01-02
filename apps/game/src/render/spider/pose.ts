// Where every bone of a spider is: its body from its place, its heading and the count of ticks, its
// legs from there and from where its feet are (gait.ts). A strike lies over both. No engine, so that
// tests run it in Node. Filling a pose allocates nothing.
import { type Gait, turnBetween } from './gait';
import { createLegJoints, type LegJoints, solveLeg } from './ik';
import { aboutY, along, createQuat, type Quat, tipped, turned } from './quat';
import { BODY, FANG, LEGS, PALP, type Vec, WAIST } from './shape';
import { createStrike, STRIKE, strikeAt } from './strike';

/** How high the tips of the legs are from the floor that they stand on, in metres. */
export const TIP = 0.012;

export interface Bone {
  readonly at: Vec;
  readonly turn: Quat;
}

export interface LegPose extends LegJoints {
  readonly hip: Vec;
  /** Where the tip is asked to be. */
  readonly foot: Vec;
  readonly bones: readonly [Bone, Bone, Bone];
  /** Whether it stands on the floor. */
  planted: boolean;
  /** Whether it is long enough to be where it is asked to be. */
  reached: boolean;
}

export interface SpiderPose {
  readonly body: Bone;
  readonly abdomen: Bone;
  /** How swollen the abdomen is, as a share: it breathes. */
  swell: number;
  readonly fangs: readonly [Bone, Bone];
  readonly palps: readonly [Bone, Bone];
  readonly legs: readonly LegPose[];
}

const vec = (): Vec => ({ x: 0, y: 0, z: 0 });
const bone = (): Bone => ({ at: vec(), turn: createQuat() });

export const createPose = (): SpiderPose => ({
  body: bone(),
  abdomen: bone(),
  swell: 0,
  fangs: [bone(), bone()],
  palps: [bone(), bone()],
  legs: LEGS.map((): LegPose => ({
    ...createLegJoints(),
    hip: vec(),
    foot: vec(),
    bones: [bone(), bone(), bone()],
    planted: true,
    reached: true,
  })),
});

/** The point that the body rears about, from the point under the spider. */
const HAUNCH: Readonly<Vec> = { x: 0, y: 0.31, z: -0.14 };
/** Where the front legs are held and where they come down, beside the way that the spider looks. */
const RAISED = [
  { x: 0.6, y: 1.3, z: 0.48 },
  { x: 0.98, y: 0.74, z: 0.44 },
] as const;
const LANDED = [
  { x: 0.24, y: TIP, z: 1.17 },
  { x: 0.76, y: TIP, z: 0.76 },
] as const;
/** How far the body goes in a lunge, in metres. */
export const LUNGE = 0.46;

const strike = createStrike();
const heading = createQuat();
const held = vec();
const down = vec();
const offset = vec();

/** Writes the point of the world that lies at `from`, seen from a spider at `x`, `z`. */
function fromSpider(x: number, z: number, from: Readonly<Vec>, out: Vec): Vec {
  turned(heading, from, out);
  out.x += x;
  out.z += z;
  return out;
}

const mix = (from: Readonly<Vec>, to: Readonly<Vec>, share: number, out: Vec): void => {
  out.x = from.x + (to.x - from.x) * share;
  out.y = from.y + (to.y - from.y) * share;
  out.z = from.z + (to.z - from.z) * share;
};

/** Writes the point of the body's own, and of the world, that lies at `local` from the body. */
function onBody(body: Bone, local: Readonly<Vec>, out: Vec): Vec {
  turned(body.turn, local, out);
  out.x += body.at.x;
  out.y += body.at.y;
  out.z += body.at.z;
  return out;
}

/**
 * Takes the foot of one of the front legs from where it stands, up, down before the spider and back,
 * by how far the strike is. `age` is the ticks since it began.
 */
function strikeFoot(
  leg: LegPose,
  side: 1 | -1,
  pair: 0 | 1,
  age: number,
  x: number,
  z: number,
): void {
  const raised = RAISED[pair];
  const landed = LANDED[pair];
  // The held legs stir, so that a threat does not freeze.
  const stir = pair === 0 ? 0.035 * Math.sin(age * 0.45 + side) : 0;
  offset.x = side * raised.x;
  offset.y = raised.y + stir;
  offset.z = raised.z;
  fromSpider(x, z, offset, held);
  if (age < STRIKE.held) {
    mix(leg.foot, held, strike.reared, leg.foot);
  } else {
    offset.x = side * landed.x;
    offset.y = landed.y;
    offset.z = landed.z;
    fromSpider(x, z, offset, down);
    mix(held, down, strike.landed, held);
    mix(held, leg.foot, strike.back, leg.foot);
    leg.foot.y += 0.09 * Math.sin(Math.PI * strike.back);
  }
  leg.planted = age >= STRIKE.landed && age <= STRIKE.bitten;
}

/**
 * Writes the pose of a spider `part` of the way from the tick before to tick `tick`. `struck` is the
 * tick at which a strike began, or `null`.
 */
export function poseSpider(
  gait: Gait,
  tick: number,
  part: number,
  struck: number | null,
  out: SpiderPose,
): SpiderPose {
  const time = tick - 1 + part;
  const age = struck === null ? -1 : time - struck;
  const striking = age >= 0 && age < STRIKE.over;
  strikeAt(age, strike);
  const { at, was } = gait;
  const x = was.x + (at.x - was.x) * part;
  const z = was.z + (at.z - was.z) * part;
  aboutY(was.heading + turnBetween(was.heading, at.heading) * part, heading);

  const speed = Math.min(1, gait.speed / 5);
  const breath = Math.sin((time / 150) * 2 * Math.PI);
  // A walker bobs twice in a round, and one that runs goes low with its nose down.
  const bob = gait.speed > 0 ? 0.012 * Math.sin(gait.phase * 4 * Math.PI) : 0.007 * breath;
  const pitch = strike.reared * 0.68 - strike.lunged * 0.2 - speed * 0.07;

  // The body, turned about its haunches.
  tipped(heading, 0, pitch, out.body.turn);
  offset.x = BODY.x - HAUNCH.x;
  offset.y = BODY.y - HAUNCH.y;
  offset.z = BODY.z - HAUNCH.z;
  turned(out.body.turn, offset, out.body.at);
  offset.x = HAUNCH.x;
  offset.y = HAUNCH.y + bob - speed * 0.035 + strike.reared * 0.06 - strike.lunged * 0.03;
  offset.z = HAUNCH.z + strike.lunged * LUNGE - strike.reared * 0.06;
  turned(heading, offset, offset);
  out.body.at.x += x + offset.x;
  out.body.at.y += offset.y;
  out.body.at.z += z + offset.z;

  onBody(out.body, WAIST, out.abdomen.at);
  // The abdomen stays low as the front goes up, or it would be pushed into the floor.
  tipped(out.body.turn, 0, -pitch * 0.72 + 0.025 * breath, out.abdomen.turn);
  out.swell = 0.03 * breath * (gait.speed > 0 ? 0.3 : 1);

  const drum = Math.sin((time / 37) * 2 * Math.PI);
  for (let i = 0; i < 2; i++) {
    const side = i === 0 ? 1 : -1;
    const fang = out.fangs[i === 0 ? 0 : 1];
    const palp = out.palps[i === 0 ? 0 : 1];
    offset.x = side * FANG.x;
    offset.y = FANG.y;
    offset.z = FANG.z;
    onBody(out.body, offset, fang.at);
    tipped(out.body.turn, side * 0.3 * strike.fangs, 0.75 * strike.fangs, fang.turn);
    offset.x = side * PALP.x;
    offset.y = PALP.y;
    offset.z = PALP.z;
    onBody(out.body, offset, palp.at);
    const stir = gait.speed > 0 ? 0 : 0.14 * Math.max(0, drum * side);
    tipped(out.body.turn, side * 0.2 * strike.reared, 0.9 * strike.reared + stir, palp.turn);
  }

  for (let i = 0; i < LEGS.length; i++) {
    const leg = out.legs[i];
    const shape = LEGS[i];
    const foot = gait.feet[i];
    if (!leg || !shape || !foot) continue;
    onBody(out.body, shape.hip, leg.hip);
    leg.foot.x = foot.px + (foot.x - foot.px) * part;
    leg.foot.y = TIP + foot.py + (foot.y - foot.py) * part;
    leg.foot.z = foot.pz + (foot.z - foot.pz) * part;
    // Between the tick on which it was set down and the one before, it still comes down.
    const down = foot.px === foot.x && foot.pz === foot.z && foot.py === 0;
    leg.planted = foot.air < 0 && (part >= 1 || down);
    let straighten = 0;
    if (striking && (shape.pair === 0 || shape.pair === 1)) {
      strikeFoot(leg, shape.side, shape.pair, age, x, z);
      straighten = strike.reared * (shape.pair === 0 ? 0.3 : 0.2);
    }
    // The way out to this side of the body.
    offset.x = shape.side;
    offset.y = 0;
    offset.z = 0;
    turned(heading, offset, offset);
    leg.reached = solveLeg(leg.hip, leg.foot, shape.lengths, offset.x, offset.z, straighten, leg);
    along(leg.hip, leg.knee, leg.up, leg.bones[0].turn);
    along(leg.knee, leg.ankle, leg.up, leg.bones[1].turn);
    along(leg.ankle, leg.tip, leg.up, leg.bones[2].turn);
    Object.assign(leg.bones[0].at, leg.hip);
    Object.assign(leg.bones[1].at, leg.knee);
    Object.assign(leg.bones[2].at, leg.ankle);
  }
  return out;
}
