// The skeleton of a model, held as one clip has it at one time. Nothing plays here: every pose is
// asked for.
import type { Look } from '@mastema/contracts';
import * as pc from 'playcanvas';

import type { Shown } from './clips';
import type { Gait } from './gait';
import { skinOf } from './rings';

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

/**
 * How one who is wholly tired holds himself, in degrees. His back and chest are bowed. His face looks
 * `nod` further down than the clip has it, and no further than `face`: the camera looks down at about
 * 42, and a face that hangs more than that is not seen. His arms are let down towards the floor, the
 * point of what is in his right hand droops from where the clip holds it, and his body sags. A left
 * hand with a shield or a bow is held up: what it holds is wide, and would go into the floor, so it
 * lies as the clip has it and comes no lower than it stood.
 * With each breath that comes and goes on top: back, chest and face move a little either way, his
 * elbows go out, and his body and then his shoulders rise and fall. Sag and rise are metres of the
 * file's model.
 */
const SPENT = {
  back: 22,
  chest: 8,
  nod: 36,
  face: 37,
  arm: 30,
  droop: 25,
  /** The droop is all gone where the weapon would be this far too low with it: metres of the file. */
  eased: 0.2,
  sag: 0.02,
  heave: { back: 3, chest: 4, face: 4, body: 0.035, shoulders: 0.065, elbows: 8 },
};

/** How tired a body is to be held. Its owner keeps one and fills it for each frame. */
export interface Winded {
  /** From 0 to 1: 0 is as ever. */
  spent: number;
  /** How full its lungs are, from -1 to 1. */
  breath: number;
  /** Behind a raised guard, whose arms and what they hold stay where they are. */
  guard: boolean;
}

/** How much is left of a bend that would leave a thing so much too low: all of it, down to none. */
const share = (short: number, slack: number): number => pc.math.clamp(1 - short / slack, 0, 1);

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
  /**
   * Holds the skeleton as it is shown. `start` is how far it starts, from 0 to 1, and `winded` how
   * tired it is. It runs every frame and allocates nothing.
   */
  readonly pose: (
    shown: Shown,
    gait: Gait,
    sneaking: boolean,
    start?: number,
    winded?: Readonly<Winded>,
  ) => void;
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

  const arms = SIDES.map((side) => ({
    upper: bone(`upperarm.${side}`),
    hand: bone(`hand.${side}`),
    /** Towards this side of the body. */
    out: side === 'l' ? 1 : -1,
    /** Whether it holds something wide, which the stoop leaves where it was. */
    holds: side === 'l' && (!!look.shield || look.attached.some((on) => on.bone === 'handslot.l')),
    /** Where it was before the back bowed. */
    at: new pc.Vec3(),
    lay: new pc.Quat(),
    /** How high its hand was before the stoop. */
    low: 0,
  }));

  /**
   * The points of what is in his right hand, as they lie from the bone that holds it: each once, from
   * the shapes that it is drawn from. A weapon that is drawn from the mesh of a file has none here,
   * and no enemy has one.
   */
  const weaponPoints = (): Float32Array => {
    const points = new Map<string, pc.Vec3>();
    const take = (shapes: Look['attached'][number]['shapes'], placed: pc.Mat4): void => {
      const { positions } = skinOf(shapes, look.palette);
      for (let i = 0; i < positions.length; i += 3) {
        const at = new pc.Vec3(positions[i], positions[i + 1], positions[i + 2]);
        placed.transformPoint(at, at);
        points.set(at.toString(), at);
      }
    };
    const node = model.findByName(look.weapon.node);
    if (node?.parent === grip) {
      const size = node.getLocalScale();
      const placed = new pc.Mat4().setTRS(node.getLocalPosition(), node.getLocalRotation(), size);
      take(look.weapon.shapes, placed);
    }
    for (const { bone: on, shapes } of look.attached) {
      if (on === 'handslot.r') take(shapes, new pc.Mat4());
    }
    return new Float32Array([...points.values()].flatMap(({ x, y, z }) => [x, y, z]));
  };
  const grip = bone('handslot.r');
  const points = weaponPoints();
  const weaponArm = arms.find(({ out }) => out < 0);
  /** How the clip had the thing in his right hand lie. */
  const gripped = new pc.Quat();
  /** How the arm that holds it hangs when it is let down all the way. */
  const hung = new pc.Quat();
  const along = new pc.Vec3();
  /** The lowest that the weapon may come to: as low as without the stoop, or the floor. */
  let clear = 0;

  /** How high the lowest point of his weapon is, in the picture. */
  const lowest = (): number => {
    const m = grip.getWorldTransform().data;
    const x = m[1] ?? 0;
    const y = m[5] ?? 0;
    const z = m[9] ?? 0;
    let low = Infinity;
    for (let i = 0; i < points.length; i += 3) {
      const up = x * (points[i] ?? 0) + y * (points[i + 1] ?? 0) + z * (points[i + 2] ?? 0);
      low = Math.min(low, up);
    }
    return low + (m[13] ?? 0);
  };

  /** Turns a bone about an axis of the picture, by degrees. */
  const swing = (node: pc.GraphNode, axis: pc.Vec3, degrees: number): void => {
    jolt.setFromAxisAngle(axis, degrees);
    node.setRotation(turned.copy(jolt).mul(node.getRotation()));
  };

  /**
   * Turns the weapon from how the clip has it, point down by so many degrees, about the line from his
   * right to his left. It returns how much of it is then lower than it may be.
   */
  const tilted = (by: number): number => {
    grip.setRotation(gripped);
    swing(grip, model.getWorldTransform().getX(along).normalize(), by);
    return clear - lowest();
  };

  /**
   * Droops the point of the weapon by `want` degrees, or by as much of that as keeps it out of the
   * floor. Where none does, its arm is let down less, back to how the clip has it, and where that
   * does not do either, its shoulder is lifted. All of it moves smoothly with the arm, so nothing
   * jumps from tick to tick.
   */
  const droop = ({ spent, breath }: Readonly<Winded>): void => {
    if (!weaponArm || points.length === 0) return;
    const { upper, lay } = weaponArm;
    const { heave, eased } = SPENT;
    const size = model.getWorldTransform().getScale(scale).y;
    // What would be too low is reckoned as with the lungs empty, where all is lowest, so that the
    // arm does not pump with each breath.
    const risen = (heave.body + heave.shoulders) * (breath + 1) * spent * size;
    const slack = eased * size;
    // The more would be too low, the less there is of what would take it there.
    const by = SPENT.droop * spent * share(tilted(SPENT.droop * spent) + risen, slack);
    const short = tilted(by) + risen;
    if (short <= 0) return;
    hung.copy(upper.getRotation());
    upper.setRotation(turned.slerp(lay, hung, share(short, slack)));
    lift(upper, Math.max(0, tilted(by)));
  };

  /** Lets one arm down towards the floor, its elbow out with each breath in. */
  const hang = ({ upper, hand, out }: (typeof arms)[number], spent: number, breath: number) => {
    reach.sub2(hand.getPosition(), upper.getPosition()).normalize();
    // The way from where the arm points to straight down. One that hangs straight stays.
    side.cross(reach, pc.Vec3.DOWN);
    const off = Math.acos(pc.math.clamp(-reach.y, -1, 1)) * pc.math.RAD_TO_DEG;
    if (side.lengthSq() > 1e-6) swing(upper, side.normalize(), Math.min(off, SPENT.arm * spent));
    // Forwards is where the body faces, and about it an arm goes out to its side.
    model.getWorldTransform().getZ(along).normalize();
    swing(upper, along, out * SPENT.heave.elbows * breath * spent);
  };

  const ahead = new pc.Vec3();

  /** How far down the face looks, in degrees. It leaves the way it looks in `ahead`. */
  const faceDown = (): number => {
    head.getRotation().transformVector(pc.Vec3.BACK, ahead);
    return Math.asin(pc.math.clamp(-ahead.y, -1, 1)) * pc.math.RAD_TO_DEG;
  };

  /** Raises or lowers the face until it looks this far down, however the back is bowed. */
  const hangHead = (degrees: number): void => {
    const by = degrees - faceDown();
    side.cross(ahead, pc.Vec3.DOWN);
    if (side.lengthSq() > 1e-6) swing(head, side.normalize(), by);
  };

  /** Bows the back and the chest of one who is out of breath. */
  const stoop = (spent: number, breath: number): void => {
    const { heave } = SPENT;
    readPelvis();
    jolt.setFromAxisAngle(pc.Vec3.RIGHT, (SPENT.back - heave.back * breath) * spent);
    back.copy(jolt).mul(pelvis).mul(spine.getLocalRotation());
    setBack(back);
    jolt.setFromAxisAngle(pc.Vec3.RIGHT, (SPENT.chest - heave.chest * breath) * spent);
    breast.setLocalRotation(turned.copy(jolt).mul(breast.getLocalRotation()));
  };

  /** Lifts a bone by so many metres of the picture. */
  const lift = (node: pc.GraphNode, by: number): void => {
    const { x, y, z } = node.getPosition();
    node.setPosition(x, y + by, z);
  };

  /** Stoops as one who is out of breath, and heaves with each. */
  const pant = ({ spent, breath, guard }: Readonly<Winded>): void => {
    const { heave } = SPENT;
    const fresh = faceDown();
    const hung = Math.max(fresh, Math.min(SPENT.face, fresh + SPENT.nod));
    gripped.copy(grip.getRotation());
    const size = model.getWorldTransform().getScale(scale).y;
    for (const arm of arms) {
      arm.at.copy(arm.upper.getPosition());
      arm.lay.copy(arm.upper.getRotation());
      arm.low = arm.hand.getPosition().y;
    }
    stoop(spent, breath);
    hangHead(fresh + (hung - fresh - heave.face * breath) * spent);
    if (guard) {
      // The back took the shoulders with it: the arms go back to where the guard had them.
      for (const arm of arms) {
        arm.upper.setPosition(arm.at);
        arm.upper.setRotation(arm.lay);
      }
      return;
    }
    lift(spine, (heave.body * breath - SPENT.sag) * spent * size);
    for (const arm of arms) {
      lift(arm.upper, heave.shoulders * breath * spent * size);
      if (!arm.holds) {
        hang(arm, spent, breath);
        continue;
      }
      // The bow of the back would tip what is wide into the floor: that arm lies as it lay, and
      // its hand comes no lower than it stood.
      arm.upper.setRotation(arm.lay);
      lift(arm.upper, Math.max(0, arm.low - arm.hand.getPosition().y));
    }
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
    pose: (
      { clip, time, legsWalk },
      { stride, time: strideTime, twist },
      sneaking,
      start = 0,
      winded,
    ) => {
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
      // Every clip sets every bone anew, so nothing of this stays once it has its breath back.
      const tired = winded && winded.spent > 0 ? winded : null;
      if (tired && !tired.guard) {
        // Before the stoop, and as it would stand: the legs are not moved by it.
        const hips = footing() - floor;
        const origin = model.getPosition().y;
        clear = Math.min(origin, lowest() - hips);
      }
      if (tired) pant(tired);
      standAt(floor);
      if (tired && !tired.guard) {
        droop(tired);
      }
      if (clip === look.clips.death.clip) lieDown(footing());
    },
  };
}
