// The skeleton of a model, held as one clip has it at one time. Nothing plays here: every pose is
// asked for.
import type { Look } from '@mastema/contracts';
import * as pc from 'playcanvas';

import type { Shown } from './clips';
import type { Gait } from './gait';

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

  const thigh = nod(-CROUCH.knees);
  const shin = nod(2 * CROUCH.knees);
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

  const crouch = (): void => {
    for (let i = 0; i < legsOf.length; i++) {
      const side = legsOf[i];
      if (!side) continue;
      side.upper.setLocalRotation(turned.copy(side.upper.getLocalRotation()).mul(thigh));
      side.lower.setLocalRotation(turned.copy(side.lower.getLocalRotation()).mul(shin));
      side.foot.setLocalRotation(turned.copy(side.foot.getLocalRotation()).mul(thigh));
    }
    // He bows the way his chest faces, whichever way his hips are turned.
    readPelvis();
    back.copy(bow).mul(pelvis).mul(spine.getLocalRotation());
    setBack(back);
    head.setLocalRotation(turned.copy(lookUp).mul(head.getLocalRotation()));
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
  const lieDown = (floor: number): void => {
    hips.getRotation().transformVector(pc.Vec3.UP, up);
    const lying = pc.math.clamp((LYING.from - up.y) / (LYING.from - LYING.whole), 0, 1);
    if (lying === 0) return;
    const { x, y, z } = hips.getLocalPosition();
    const rests = look.rests / look.scale - root.getLocalPosition().y;
    hips.setLocalPosition(x, pc.math.lerp(y, rests, lying), z);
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
      if (clip === look.clips.death.clip) lieDown(footing());
    },
  };
}
