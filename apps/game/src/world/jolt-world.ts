// What the simulation asks of the world, answered by Jolt Physics (ADR 0004).
// No PlayCanvas here, so that tests run it in Node.
import type { Body, Box, IWorldQuery, Point, STEP, SweepHit } from '@mastema/sim';
import initJolt from 'jolt-physics';

export type JoltApi = Awaited<ReturnType<typeof initJolt>>;

export interface JoltWorld extends IWorldQuery {
  /**
   * Gives the world's memory back, for Jolt frees nothing by itself. Jolt has 128 MB and each
   * world takes about 10 MB of it, so destroy one before building the next. A second call does
   * nothing, and a destroyed world answers no more questions.
   */
  destroy(): void;
}

/**
 * How far each face is pulled in, in metres. Jolt counts a touch as a hit, so without this a line
 * that ends on the floor or runs along a wall would be blocked, and a body against a wall could not
 * leave it. `FakeWorld` lets those pass.
 */
const SKIN = 0.001;
/** The world is never stepped, so the buffers for a step are as good as empty. */
const STEP_BUFFER = 16;
/**
 * How far Jolt rounds the rim of a swept cylinder. Without some rounding the normal of a contact can
 * be far off. The boxes are sharp, so that seen from above a corner is where it is.
 */
const CONVEX_RADIUS = 0.05;
/**
 * How close Jolt comes to a contact before it calls it one, in metres. At its own 0.1 mm the normal
 * of a contact was now and then more than 3 degrees off.
 */
const COLLISION_TOLERANCE = 0.00001;
/**
 * How far a sweep holds a body short of what stops it, in metres, square to the surface. A body that
 * Jolt left in touch with a box could not leave it, for Jolt counts a touch as a hit.
 */
const CLEARANCE = 0.0002;
/** The most that this takes off a move, for one that meets a surface almost side on. */
const MOST_TAKEN_OFF = 0.01;
/**
 * `STEP`, again. `scripts/physics-probe.mjs` runs this file in plain Node, which cannot follow the
 * imports of `@mastema/sim`, so only types come from there. This one must equal `STEP`.
 */
const FOOT: typeof STEP = 0.3;
/** Everything stands still, so there is one layer. */
const LAYER = 0;

let loading: Promise<JoltApi> | undefined;

/** The one instance of Jolt. Loading compiles its WebAssembly. */
export function loadJolt(): Promise<JoltApi> {
  loading ??= initJolt();
  return loading;
}

function createPhysics(jolt: JoltApi, maxBodies: number) {
  const layers = new jolt.BroadPhaseLayerInterfaceTable(1, 1);
  const broadPhaseLayer = new jolt.BroadPhaseLayer(0);
  layers.MapObjectToBroadPhaseLayer(LAYER, broadPhaseLayer);
  jolt.destroy(broadPhaseLayer);
  const pairs = new jolt.ObjectLayerPairFilterTable(1);

  const settings = new jolt.JoltSettings();
  settings.mMaxBodies = maxBodies;
  settings.mMaxBodyPairs = STEP_BUFFER;
  settings.mMaxContactConstraints = STEP_BUFFER;
  // The interface owns these three from here, and frees them with itself.
  settings.mBroadPhaseLayerInterface = layers;
  settings.mObjectLayerPairFilter = pairs;
  settings.mObjectVsBroadPhaseLayerFilter = new jolt.ObjectVsBroadPhaseLayerFilterTable(
    layers,
    1,
    pairs,
    1,
  );
  const physics = new jolt.JoltInterface(settings);
  jolt.destroy(settings);
  return physics;
}

/**
 * The shortest level way out of a box, for a body whose middle is at `x`, `z`: straight out from a
 * face, or from a corner. Jolt answers this itself unless its shortest way is up or down.
 */
function wayOut({ centre, size }: Box, x: number, z: number, hit: SweepHit): void {
  const fromX = x - centre.x;
  const fromZ = z - centre.z;
  // How far the middle is beyond each pair of faces: less than 0 between them.
  const beyondX = Math.abs(fromX) - size.x / 2;
  const beyondZ = Math.abs(fromZ) - size.z / 2;
  let outX = Math.max(beyondX, 0);
  let outZ = Math.max(beyondZ, 0);
  // Over the footprint, the nearest face.
  if (outX === 0 && outZ === 0) {
    outX = beyondX >= beyondZ ? 1 : 0;
    outZ = 1 - outX;
  }
  const length = Math.sqrt(outX * outX + outZ * outZ);
  // Half way between two faces, the one with the lower coordinate, as `FakeWorld` chooses.
  hit.normalX = ((fromX > 0 ? 1 : -1) * outX) / length;
  hit.normalZ = ((fromZ > 0 ? 1 : -1) * outZ) / length;
}

/** A world of static boxes. */
export async function createJoltWorld(boxes: readonly Box[]): Promise<JoltWorld> {
  const jolt = await loadJolt();
  const physics = createPhysics(jolt, Math.max(1, boxes.length));
  const system = physics.GetPhysicsSystem();
  const bodyInterface = system.GetBodyInterface();

  const position = new jolt.RVec3();
  const rotation = new jolt.Quat(0, 0, 0, 1);
  const halfExtent = new jolt.Vec3();
  const half = (length: number) => Math.max(0, length / 2 - SKIN);
  /** Which box each of Jolt's bodies stands for. */
  const boxOf = new Map<number, Box>();
  const bodies = boxes.map((box) => {
    const { centre, size } = box;
    const x = half(size.x);
    const y = half(size.y);
    const z = half(size.z);
    halfExtent.Set(x, y, z);
    position.Set(centre.x, centre.y, centre.z);
    const shape = new jolt.BoxShape(halfExtent, 0);
    const settings = new jolt.BodyCreationSettings(
      shape,
      position,
      rotation,
      jolt.EMotionType_Static,
      LAYER,
    );
    const body = bodyInterface.CreateBody(settings);
    jolt.destroy(settings);
    bodyInterface.AddBody(body.GetID(), jolt.EActivation_DontActivate);
    boxOf.set(body.GetID().GetIndexAndSequenceNumber(), box);
    return body;
  });
  jolt.destroy(position);
  jolt.destroy(rotation);
  jolt.destroy(halfExtent);
  system.OptimizeBroadPhase();

  // One set of these for the life of the world, so that a ray allocates nothing.
  const ray = new jolt.RRayCast();
  const raySettings = new jolt.RayCastSettings();
  const collector = new jolt.CastRayAnyHitCollisionCollector();
  const broadPhaseFilter = new jolt.BroadPhaseLayerFilter();
  const objectFilter = new jolt.ObjectLayerFilter();
  const bodyFilter = new jolt.BodyFilter();
  const shapeFilter = new jolt.ShapeFilter();
  const query = system.GetNarrowPhaseQuery();

  // And these for a sweep.
  const sweepSettings = new jolt.ShapeCastSettings();
  // Shrinks the shapes by their rounding and casts them that far apart, for a true normal.
  sweepSettings.mUseShrunkenShapeAndConvexRadius = true;
  sweepSettings.mCollisionTolerance = COLLISION_TOLERANCE;
  // By default Jolt passes over what a body moves away from, even when the body is inside it.
  sweepSettings.mBackFaceModeConvex = jolt.EBackFaceMode_CollideWithBackFaces;
  // Without it, a body that starts inside a box gets the way out of anywhere in the overlap.
  sweepSettings.mReturnDeepestPoint = true;
  const sweepCollector = new jolt.CastShapeClosestHitCollisionCollector();
  const unscaled = new jolt.Vec3(1, 1, 1);
  const centreAt = new jolt.RVec3();
  const movement = new jolt.Vec3();
  type Cylinder = InstanceType<JoltApi['CylinderShape']>;
  /** A cylinder for each size of body, by radius and then height. */
  const cylinders = new Map<number, Map<number, Cylinder>>();

  function cylinderFor({ radius, height }: Body): Cylinder {
    let byHeight = cylinders.get(radius);
    if (!byHeight) cylinders.set(radius, (byHeight = new Map<number, Cylinder>()));
    let shape = byHeight.get(height);
    if (!shape) {
      // From the foot up to the head.
      const half = (height - FOOT) / 2;
      shape = new jolt.CylinderShape(half, radius, Math.min(CONVEX_RADIUS, radius, half));
      shape.AddRef();
      byHeight.set(height, shape);
    }
    return shape;
  }

  let destroyed = false;

  function stillThere(): void {
    // Its memory may belong to another world by now, which would answer without an error.
    if (destroyed) throw new Error('This Jolt world has been destroyed');
  }

  return {
    lineOfSight(from: Point, to: Point): boolean {
      stillThere();
      ray.mOrigin.Set(from.x, from.y, from.z);
      ray.mDirection.Set(to.x - from.x, to.y - from.y, to.z - from.z);
      collector.Reset();
      query.CastRay(
        ray,
        raySettings,
        collector,
        broadPhaseFilter,
        objectFilter,
        bodyFilter,
        shapeFilter,
      );
      return !collector.HadHit();
    },

    sweep(body: Body, from: Point, to: Point, hit: SweepHit): boolean {
      stillThere();
      const x = to.x - from.x;
      const z = to.z - from.z;
      centreAt.Set(from.x, from.y + (FOOT + body.height) / 2, from.z);
      movement.Set(x, 0, z);
      // Made anew each time: Jolt works out where the shape is when the cast is made, and gives no
      // way to tell it again. A cast moved afterwards finds nothing where it now is.
      const cast = new jolt.RShapeCast(
        cylinderFor(body),
        unscaled,
        jolt.RMat44.prototype.sTranslation(centreAt),
        movement,
      );
      sweepCollector.Reset();
      query.CastShape(
        cast,
        sweepSettings,
        // The point Jolt gives its contact points from. Those are not read here.
        centreAt,
        sweepCollector,
        broadPhaseFilter,
        objectFilter,
        bodyFilter,
        shapeFilter,
      );
      jolt.destroy(cast);
      if (!sweepCollector.HadHit()) return false;

      const found = sweepCollector.mHit;
      const axis = found.mPenetrationAxis;
      // Minus the axis points out of the box and towards the body.
      const outX = -axis.GetX();
      const outY = -axis.GetY();
      const outZ = -axis.GetZ();
      const level = Math.sqrt(outX * outX + outZ * outZ);
      let fraction = found.mFraction;
      if (level > Math.abs(outY)) {
        hit.normalX = outX / level;
        hit.normalZ = outZ / level;
      } else {
        // Up or down, as out of a low box, or over the rim: ask the box for the level way.
        const box = boxOf.get(found.mBodyID2.GetIndexAndSequenceNumber());
        if (!box) throw new Error('Jolt met a body that this world did not make');
        wayOut(box, from.x + x * fraction, from.z + z * fraction, hit);
      }
      if (fraction > 0) {
        const length = Math.sqrt(x * x + z * z);
        // The cosine of the angle at which the move meets the surface.
        const into = -(x * hit.normalX + z * hit.normalZ) / length;
        const takenOff = CLEARANCE / Math.max(into, CLEARANCE / MOST_TAKEN_OFF);
        fraction = Math.max(0, fraction - takenOff / length);
      }
      hit.fraction = fraction;
      return true;
    },

    destroy(): void {
      if (destroyed) return;
      destroyed = true;
      for (const byHeight of cylinders.values()) {
        for (const shape of byHeight.values()) shape.Release();
      }
      for (const body of bodies) {
        const id = body.GetID();
        bodyInterface.RemoveBody(id);
        bodyInterface.DestroyBody(id);
      }
      for (const owned of [
        ray,
        raySettings,
        collector,
        broadPhaseFilter,
        objectFilter,
        bodyFilter,
        shapeFilter,
        sweepSettings,
        sweepCollector,
        unscaled,
        centreAt,
        movement,
        physics,
      ]) {
        jolt.destroy(owned);
      }
    },
  };
}
