// The skeleton of a model, held as one clip has it at one time. Nothing plays here: every pose is
// asked for.
import type { Look } from '@mastema/contracts';
import * as pc from 'playcanvas';

import { archerDraw } from './archer-bow';
import { bruteGrip } from './brute-axe';
import type { Shown } from './clips';
import type { Gait } from './gait';
import { skirmisherFeet } from './skirmisher-feet';

/** The bones that a walk moves, on both sides. The root and the hips carry everything. */
const LEGS = ['upperleg', 'lowerleg', 'foot', 'toes'].flatMap((bone) => [`${bone}.l`, `${bone}.r`]);
const WALKING: ReadonlySet<string> = new Set(['root', 'hips', ...LEGS]);

/**
 * How far the hips may sway from the middle of the body, in metres. A clip travels by itself, but the
 * simulation alone moves a body, and another strikes at where it is drawn.
 */
const SWAY = 0.05;

/** How upright the hips of a falling body are when it begins to lie, and when it does. */
const LYING = { from: 0.85, whole: 0.5 };

/** How far a sneaking body bends its knees and its back, in degrees. */
const CROUCH = { knees: 42, back: 26 };

/** How far a whole start throws the head up and straightens the back, in degrees. */
const STARTLED = { head: 40, back: 14 };

type Path = Parameters<pc.AnimBinder['resolve']>[0];

/** Binds a clip to the bones, all of them or some. No clip changes the size of a bone. */
class BoneBinder extends pc.AnimBinder {
  readonly #bones: pc.DefaultAnimBinder;
  readonly #only: ReadonlySet<string> | null;

  constructor(model: pc.Entity, only: ReadonlySet<string> | null) {
    super();
    this.#bones = new pc.DefaultAnimBinder(model);
    this.#only = only;
  }

  #leavesOut({ propertyPath, entityPath }: Path): boolean {
    const bone = entityPath.at(-1);
    return (
      propertyPath.includes('localScale') ||
      (this.#only !== null && bone !== undefined && !this.#only.has(bone))
    );
  }

  override resolve(path: Path): pc.AnimTarget | null {
    return this.#leavesOut(path) ? null : (this.#bones.resolve(path) as pc.AnimTarget | null);
  }

  override unresolve(path: Path): void {
    if (!this.#leavesOut(path)) this.#bones.unresolve(path);
  }

  override update(deltaTime: number): void {
    this.#bones.update(deltaTime);
  }
}

/** One clip on one skeleton. */
class Poser {
  readonly #clip: pc.AnimClip;
  readonly #evaluator: pc.AnimEvaluator;

  constructor(track: pc.AnimTrack, binder: BoneBinder) {
    this.#clip = new pc.AnimClip(track, 0, 1, false, false);
    this.#evaluator = new pc.AnimEvaluator(binder);
    this.#evaluator.addClip(this.#clip);
  }

  poseAt(seconds: number): void {
    this.#clip.time = seconds;
    this.#evaluator.update(0);
  }
}

/** The names of every clip that a look can ask for. */
export function clipsOf({ clips: { dodge, ...clips }, strikes }: Look): Set<string> {
  const recoveries = strikes.flatMap(({ recovery }) => recovery ?? []);
  // One who never drinks has no clip for it.
  const own = Object.values(clips).filter((part) => part !== null);
  const all = [...own, ...Object.values(dodge), ...strikes, ...recoveries];
  return new Set(all.map((e) => e.clip));
}

const SIDES = ['l', 'r'] as const;

// Support points in the unscaled bind pose. The original clips know the toe joints
// but not the extra reach of the sculpted heels, toe caps and bent shins.
function paintedBoots(
  model: pc.Entity,
  hips: pc.GraphNode,
  bone: (name: string) => pc.GraphNode,
  kind: 'warrior' | 'rogue' | 'hunter' | 'goblin-archer' | 'orc-warrior' | 'orc-brute',
) {
  const support = (name: string, x: number, y: number, z: number) => {
    const node = bone(name);
    const local = new pc.Mat4().invert(node.getWorldTransform()).mul(model.getWorldTransform());
    return { node, point: local.transformPoint(new pc.Vec3(x, y, z)) };
  };
  function supports() {
    // The Brute is bound in its two-handed guard. These are bone-local offsets.
    if (kind === 'orc-brute')
      return [
        { node: bone('lowerleg.r'), point: new pc.Vec3(-0.11391, -0.04823, -0.15004) },
        { node: bone('lowerleg.r'), point: new pc.Vec3(-0.059, 0.00836, -0.13828) },
        { node: bone('toes.r'), point: new pc.Vec3(-0.10177, 0.19008, -0.00419) },
        { node: bone('toes.r'), point: new pc.Vec3(-0.16056, 0.14501, -0.01217) },
        { node: bone('foot.l'), point: new pc.Vec3(-0.00564, 0.02505, 0.17152) },
        { node: bone('foot.r'), point: new pc.Vec3(0.05031, 0.03821, 0.15974) },
        { node: bone('toes.l'), point: new pc.Vec3(0.02162, 0.20275, -0.0037) },
        { node: bone('toes.r'), point: new pc.Vec3(-0.0629, 0.17244, -0.01214) },
        { node: bone('toes.l'), point: new pc.Vec3(-0.00486, 0.20431, -0.00196) },
        { node: bone('toes.r'), point: new pc.Vec3(-0.05034, 0.19197, -0.00368) },
        { node: bone('toes.l'), point: new pc.Vec3(0.06076, 0.19054, -0.00433) },
        { node: bone('toes.l'), point: new pc.Vec3(0.1134, 0.14837, -0.01176) },
        { node: bone('foot.l'), point: new pc.Vec3(-0.08199, 0.09025, 0.10887) },
        { node: bone('foot.l'), point: new pc.Vec3(-0.03543, 0.1766, 0.01318) },
        { node: bone('toes.r'), point: new pc.Vec3(-0.06786, 0.00343, -0.01621) },
        { node: bone('lowerleg.l'), point: new pc.Vec3(0.05238, 0.12486, -0.16253) },
        { node: bone('lowerleg.l'), point: new pc.Vec3(0.069, 0.10436, -0.15015) },
        { node: bone('foot.r'), point: new pc.Vec3(0.0392, 0.14303, 0.05411) },
        { node: bone('foot.r'), point: new pc.Vec3(-0.09275, 0.11961, 0.07899) },
        { node: bone('toes.r'), point: new pc.Vec3(0.04022, 0.04004, -0.01462) },
        { node: bone('foot.l'), point: new pc.Vec3(-0.02919, 0.14788, 0.04805) },
        { node: bone('foot.l'), point: new pc.Vec3(-0.01632, 0.11062, 0.08771) },
      ];
    if (kind === 'orc-warrior')
      return [
        support('foot.l', 0.16874, 0.00543, -0.15801),
        support('foot.r', -0.20221, 0.00572, -0.13336),
        support('toes.r', -0.106, 0.08562, 0.26193),
        support('toes.r', -0.06662, 0.07307, 0.22128),
        support('lowerleg.l', 0.22977, 0.19935, 0.13463),
        support('lowerleg.r', -0.08292, 0.22529, 0.06692),
      ];
    if (kind === 'goblin-archer')
      return [
        support('toes.r', -0.11468, 0.03514, 0.26268),
        support('toes.r', -0.16404, 0.03252, 0.26998),
        support('toes.r', -0.21578, 0.03469, 0.25822),
        support('toes.l', 0.21104, 0.04175, 0.269),
        support('foot.l', 0.23034, 0.02463, 0.09409),
        support('toes.l', 0.09062, 0.03336, 0.24277),
        support('toes.l', 0.1522, 0.03573, 0.26124),
        support('toes.r', -0.2598, 0.03042, 0.12144),
        support('toes.l', 0.26626, 0.03556, 0.13848),
        support('foot.l', 0.17496, 0.03339, -0.10629),
        support('foot.r', -0.17233, 0.02891, -0.07696),
        support('foot.l', 0.12796, 0.03203, -0.08561),
      ];
    if (kind === 'hunter')
      return [
        support('foot.r', -0.15614, -0.00965, -0.11719),
        support('foot.l', 0.17098, -0.01037, -0.11047),
        support('toes.r', -0.11721, 0.03154, 0.19027),
        support('lowerleg.r', -0.16633, 0.14654, 0.0419),
        support('lowerleg.l', 0.1698, 0.15742, 0.05619),
        support('foot.r', -0.11318, -0.01509, -0.07218),
        support('foot.l', 0.22018, -0.01653, 0.00048),
        support('foot.l', 0.13104, -0.01453, -0.08929),
        support('foot.l', 0.24176, -0.00201, 0.08159),
      ];
    if (kind === 'rogue')
      return [
        support('lowerleg.r', -0.1737, 0.1664, 0.061),
        support('lowerleg.l', 0.1847, 0.1639, 0.0633),
        support('foot.r', -0.172, -0.0152, -0.1173),
        support('foot.l', 0.1504, -0.0046, -0.1169),
        support('toes.r', -0.1314, 0.0372, 0.1857),
      ];
    return [
      support('lowerleg.r', -0.182, 0.192, 0.048),
      support('foot.l', 0.219, -0.021, -0.093),
      support('foot.r', -0.201, -0.021, -0.101),
      support('foot.r', -0.16, -0.021, -0.078),
      support('toes.l', 0.268, -0.017, 0.16),
      support('toes.l', 0.177, -0.017, 0.111),
      support('toes.r', -0.135, -0.018, 0.099),
      support('toes.r', -0.193, -0.019, 0.107),
    ];
  }
  const soles = supports();
  // Allow for the blended toe caps reaching past the rigid toe samples at speed.
  const clearance = kind === 'orc-brute' ? 0.002 : 0;
  const moved = new pc.Vec3();
  return (sneaking: boolean) => {
    // When crouching the greave leans past the heel by a few millimetres.
    const floor = model.getPosition().y + (sneaking ? 0.006 : clearance);
    let low = floor;
    for (let i = 0; i < soles.length; i++) {
      const sample = soles[i];
      if (sample) {
        low = Math.min(low, sample.node.getWorldTransform().transformPoint(sample.point, moved).y);
      }
    }
    if (low < floor) {
      const { x, y, z } = hips.getLocalPosition();
      const size = model.getWorldTransform().getScale(moved).y;
      hips.setLocalPosition(x, y + (floor - low) / size, z);
    }
  };
}

export interface Rig {
  /** Holds the skeleton as it is shown. It runs every frame and allocates nothing. */
  readonly pose: (shown: Shown, gait: Gait, sneaking: boolean, start?: number) => void;
}

export function createRig(
  model: pc.Entity,
  look: Look,
  tracks: ReadonlyMap<string, pc.AnimTrack>,
): Rig {
  const bone = (name: string): pc.GraphNode => {
    const found = model.findByName(name);
    if (!found) throw new Error(`The model of '${look.id}' has no bone '${name}'`);
    return found;
  };
  const posers = (names: Iterable<string>, only: ReadonlySet<string> | null) => {
    const binder = new BoneBinder(model, only);
    return new Map(
      Array.from(names, (name) => {
        const track = tracks.get(name);
        if (!track) throw new Error(`The model of '${look.id}' has no clip '${name}'`);
        return [name, new Poser(track, binder)] as const;
      }),
    );
  };
  const { sneak, walk, run, left, right } = look.clips;
  const whole = posers(clipsOf(look), null);
  const legs = posers(
    [sneak, walk, run, left, right].map(({ clip }) => clip),
    WALKING,
  );

  const root = bone('root');
  const hips = bone('hips');
  const spine = bone('spine');
  const breast = bone('chest');
  const head = bone('head');
  const nod = (degrees: number) => new pc.Quat().setFromAxisAngle(pc.Vec3.RIGHT, degrees);
  const legsOf = SIDES.map((side) => ({
    upper: bone(`upperleg.${side}`),
    lower: bone(`lowerleg.${side}`),
    foot: bone(`foot.${side}`),
    toes: bone(`toes.${side}`),
  }));
  const plant =
    look.model === 'goblin-skirmisher' ? skirmisherFeet(model, hips, legsOf, look) : null;
  const draw =
    look.id === 'goblin-archer' && model.findByName('Archer_Hood')
      ? archerDraw(model, look, bone)
      : null;
  const grip =
    look.id === 'orc-brute' && model.findByName('Orc_Brute') ? bruteGrip(model, look, bone) : null;
  const paintedOrc = look.id === 'orc-warrior' && !!model.findByName('Orc_Warrior');
  const crouchedArms = paintedOrc
    ? SIDES.map((side) => ({
        shoulder: bone('upperarm.' + side),
        elbow: bone('lowerarm.' + side),
        hand: bone('handslot.' + side),
        guard: (side === 'l'
          ? new pc.Vec3(0.18, 0.16, 1)
          : new pc.Vec3(-0.38, -0.22, 1)
        ).normalize(),
      }))
    : [];
  const clearBoots =
    (look.id === 'orc-brute' && grip) ||
    (look.id === 'orc-warrior' && paintedOrc) ||
    (look.id === 'warrior' && model.findByName('Warrior')) ||
    (look.id === 'rogue' && model.findByName('Rogue_Hood')) ||
    (look.id === 'hunter' && model.findByName('Hunter_Capelet')) ||
    (look.id === 'goblin-archer' && model.findByName('Archer_Hood'))
      ? paintedBoots(model, hips, bone, look.id)
      : null;
  const build = look.bones.map(({ bone: name, scale: size, length, lean }) => {
    if (WALKING.has(name) && lean !== 0) throw new Error(`'${name}' walks, so it cannot lean`);
    const node = bone(name);
    node.setLocalScale(size, size, size);
    return { node, offset: node.getLocalPosition().clone().mulScalar(length), length, lean };
  });
  const moved = build.filter(({ length }) => length !== 1);
  const bowed = build
    .filter(({ lean }) => lean !== 0)
    .map(({ node, lean }) => ({ node, lean: nod(lean) }));

  // The long split leather skirt needs room behind the legs when he squats.
  const knees = grip ? 21 : paintedOrc ? 29 : CROUCH.knees;
  const thigh = nod(-knees);
  const shin = nod(2 * knees);
  const bow = nod(CROUCH.back);
  const lookUp = nod(-CROUCH.back);
  const jolt = new pc.Quat();

  const sway = SWAY / look.scale;
  /** How the hips, the spine and the chest lie, seen from the figure. */
  const pelvis = new pc.Quat();
  const back = new pc.Quat();
  const chest = new pc.Quat();
  const upright = new pc.Quat();
  const turned = new pc.Quat();
  const scale = new pc.Vec3();
  const up = new pc.Vec3();
  const reach = new pc.Vec3();
  const side = new pc.Vec3();

  const readPelvis = (): void => {
    pelvis.copy(root.getLocalRotation()).mul(hips.getLocalRotation());
  };
  /** Turns the spine to lie so, seen from the figure. */
  const setBack = (rotation: pc.Quat): void => {
    spine.setLocalRotation(turned.copy(pelvis).invert().mul(rotation));
  };

  /** Lets the legs walk and leaves the chest as it was. The two joints between share the turn. */
  const walkBelow = (stride: Poser, time: number): void => {
    readPelvis();
    chest.copy(pelvis).mul(spine.getLocalRotation()).mul(breast.getLocalRotation());
    stride.poseAt(time);
    readPelvis();
    back.slerp(pelvis, chest, 0.5);
    setBack(back);
    breast.setLocalRotation(turned.copy(back).invert().mul(chest));
  };

  /** Turns the legs in the hips, towards the left. The hips lean, and the turn stays upright. */
  const twistLegs = (degrees: number): void => {
    readPelvis();
    turned.setFromAxisAngle(pc.Vec3.UP, degrees).mul(pelvis);
    upright.copy(pelvis).invert().mul(turned);
    for (let i = 0; i < legsOf.length; i++) {
      const upper = legsOf[i]?.upper;
      upper?.setLocalRotation(turned.copy(upright).mul(upper.getLocalRotation()));
    }
  };

  /** How high the lower foot is, in metres of the picture. */
  const footing = (): number => {
    let lowest = Infinity;
    for (let i = 0; i < legsOf.length; i++) {
      lowest = Math.min(lowest, legsOf[i]?.toes.getPosition().y ?? Infinity);
    }
    return lowest;
  };

  /** Bends the back of a body as it is built, before the legs walk, so that they leave it so. */
  const bend = (): void => {
    for (let i = 0; i < bowed.length; i++) {
      const joint = bowed[i];
      if (!joint) continue;
      joint.node.setLocalRotation(turned.copy(joint.node.getLocalRotation()).mul(joint.lean));
    }
  };

  /** Gives the limbs the length that they are built with. */
  const stretch = (): void => {
    for (let i = 0; i < moved.length; i++) {
      const limb = moved[i];
      if (limb) limb.node.setLocalPosition(limb.offset);
    }
  };

  const bendKnees = (): void => {
    for (let i = 0; i < legsOf.length; i++) {
      const side = legsOf[i];
      if (!side) continue;
      side.upper.setLocalRotation(turned.copy(side.upper.getLocalRotation()).mul(thigh));
      side.lower.setLocalRotation(turned.copy(side.lower.getLocalRotation()).mul(shin));
      side.foot.setLocalRotation(turned.copy(side.foot.getLocalRotation()).mul(thigh));
    }
  };

  const crouch = (): void => {
    if (!plant) bendKnees();
    // He bows the way his chest faces, whichever way his hips are turned.
    readPelvis();
    back.copy(bow).mul(pelvis).mul(spine.getLocalRotation());
    setBack(back);
    head.setLocalRotation(turned.copy(lookUp).mul(head.getLocalRotation()));
    // Carry the long axe and shield clear of the floor on low sideways steps.
    for (let i = 0; i < crouchedArms.length; i++) {
      const arm = crouchedArms[i];
      if (!arm) continue;
      reach.sub2(arm.hand.getPosition(), arm.elbow.getPosition()).normalize();
      model.getRotation().transformVector(arm.guard, side);
      turned.setFromDirections(reach, side);
      arm.elbow.setRotation(turned.mul(arm.elbow.getRotation()));
    }
  };

  /** Throws the head up and draws the back straight, as one who has caught sight of something. */
  const perk = (start: number): void => {
    readPelvis();
    jolt.setFromAxisAngle(pc.Vec3.RIGHT, -STARTLED.back * start);
    back.copy(jolt).mul(pelvis).mul(spine.getLocalRotation());
    setBack(back);
    jolt.setFromAxisAngle(pc.Vec3.RIGHT, -STARTLED.head * start);
    head.setLocalRotation(turned.copy(jolt).mul(head.getLocalRotation()));
  };

  /** Moves the hips up or down until the lower foot is this high: longer legs lift them. */
  const standAt = (floor: number): void => {
    const { x, y, z } = hips.getLocalPosition();
    const size = model.getWorldTransform().getScale(scale).y;
    hips.setLocalPosition(x, y - (footing() - floor) / size, z);
  };

  /** Lays a body that has fallen on its back, with its feet still at this height. */
  const lieDown = (floor: number, time: number): void => {
    hips.getRotation().transformVector(pc.Vec3.UP, up);
    const lying = pc.math.clamp((LYING.from - up.y) / (LYING.from - LYING.whole), 0, 1);
    if (lying === 0) return;
    const { x, y, z } = hips.getLocalPosition();
    const rests = look.rests / look.scale - root.getLocalPosition().y;
    hips.setLocalPosition(x, pc.math.lerp(y, rests, lying), z);
    if (paintedOrc || grip) {
      // The deep chest rolls back between the spread arms as the heels land.
      const settle = lying * lying * (3 - 2 * lying);
      model.getRotation().transformVector(pc.Vec3.RIGHT, side);
      turned.setFromAxisAngle(side, -22 * settle);
      hips.setRotation(turned.mul(hips.getRotation()));
      model.getRotation().transformVector(pc.Vec3.BACK, side);
      const afterImpact = pc.math.smoothstep(0.42, 0.56, time);
      for (let i = 0; i < crouchedArms.length; i++) {
        const arm = crouchedArms[i];
        if (!arm) continue;
        turned.setFromAxisAngle(
          side,
          (i === 0 ? 16 - 9 * afterImpact : -12 + 4 * afterImpact) * settle,
        );
        arm.shoulder.setRotation(turned.mul(arm.shoulder.getRotation()));
      }
      floor += 0.08 * settle;
    }
    for (let i = 0; i < legsOf.length; i++) {
      const leg = legsOf[i];
      if (!leg) continue;
      const from = leg.upper.getPosition();
      const drop = floor - from.y;
      reach.sub2(leg.toes.getPosition(), from);
      const long = reach.length();
      const rise = Math.asin(pc.math.clamp(drop / long, -1, 1)) - Math.asin(reach.y / long);
      side.cross(reach, pc.Vec3.UP).normalize();
      turned.setFromAxisAngle(side, rise * pc.math.RAD_TO_DEG);
      leg.upper.setRotation(turned.mul(leg.upper.getRotation()));
    }
  };

  /** Keeps the body where the simulation has it. */
  const stayInPlace = (): void => {
    root.setLocalPosition(0, root.getLocalPosition().y, 0);
    const { x, y, z } = hips.getLocalPosition();
    const off = Math.sqrt(x * x + z * z);
    if (off > sway) hips.setLocalPosition((x * sway) / off, y, (z * sway) / off);
  };

  return {
    pose: ({ clip, time, legsWalk }, { stride, time: strideTime, twist }, sneaking, start = 0) => {
      whole.get(clip)?.poseAt(time);
      bend();
      if (stride) {
        const below = legsWalk ? legs.get(stride.clip) : undefined;
        if (below) walkBelow(below, strideTime);
        if (below || clip === stride.clip) twistLegs(twist);
      }
      stayInPlace();
      const floor = footing();
      stretch();
      if (sneaking) crouch();
      if (start > 0) perk(start);
      standAt(floor);
      if (clip === look.clips.death.clip) lieDown(footing(), time);
      else if (plant) {
        readPelvis();
        const walking = stride && legsWalk;
        plant(pelvis, sneaking, walking ? stride.clip : clip, walking ? strideTime : time, twist);
      } else clearBoots?.(sneaking);
      draw?.(clip, time);
      grip?.(clip, time);
    },
  };
}
