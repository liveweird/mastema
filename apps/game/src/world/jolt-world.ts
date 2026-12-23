// What the simulation asks of the world, answered by Jolt Physics (ADR 0004).
// No PlayCanvas here, so that tests run it in Node.
import type { Box, IWorldQuery, Point } from '@mastema/sim';
import initJolt from 'jolt-physics';

export type JoltApi = Awaited<ReturnType<typeof initJolt>>;

/** The world as Jolt knows it. It answers who can see what; `world.ts` adds the rest. */
export interface JoltWorld extends Pick<IWorldQuery, 'lineOfSight'> {
  /**
   * Gives the world's memory back, for Jolt frees nothing by itself. Jolt has 128 MB and each
   * world takes about 10 MB of it, so destroy one before building the next. A second call does
   * nothing, and a destroyed world answers no more questions.
   */
  destroy(): void;
}

/**
 * How far each face is pulled in, in metres. Jolt counts a touch as a hit, so without this a line
 * that ends on the floor or runs along a wall would be blocked. `FakeWorld` lets those pass.
 */
const SKIN = 0.001;
/** The world is never stepped, so the buffers for a step are as good as empty. */
const STEP_BUFFER = 16;
/** How far Jolt rounds a box's edges when it collides shapes. Rays ignore it. */
const CONVEX_RADIUS = 0.05;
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
  const bodies = boxes.map(({ centre, size }) => {
    const x = half(size.x);
    const y = half(size.y);
    const z = half(size.z);
    halfExtent.Set(x, y, z);
    position.Set(centre.x, centre.y, centre.z);
    const shape = new jolt.BoxShape(halfExtent, Math.min(CONVEX_RADIUS, x, y, z));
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
  let destroyed = false;

  return {
    lineOfSight(from: Point, to: Point): boolean {
      // Its memory may belong to another world by now, which would answer without an error.
      if (destroyed) throw new Error('This Jolt world has been destroyed');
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

    destroy(): void {
      if (destroyed) return;
      destroyed = true;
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
        physics,
      ]) {
        jolt.destroy(owned);
      }
    },
  };
}
