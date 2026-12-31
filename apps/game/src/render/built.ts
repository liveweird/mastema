// Every shader and pipeline that the picture can need is built before a run begins, so that the first
// blow or the first wound stalls no frame. The engine's `precompile` walks the scene without drawing
// it and with the camera's culling off. It is asked once for each state of the picture, with all that
// is switched off switched on. No app of the engine here, so that tests run it in Node.
import type { Point, SimLight } from '@mastema/sim';
import * as pc from 'playcanvas';

/** Puts the picture into a state. Returns how to take it out again. */
export type State = () => () => void;

/** What the build asks of the app. */
export interface Compiler {
  readonly root: pc.GraphNode;
  /** Builds what the scene as it is would need, and draws nothing. */
  readonly precompile: () => Promise<unknown>;
}

/**
 * Switches on every entity that is off and every mesh that is not drawn, but for lights and cameras.
 * Returns what puts each back as it was.
 */
function switchAllOn(root: pc.GraphNode): () => void {
  const nodes: pc.GraphNode[] = [];
  const meshes: pc.MeshInstance[] = [];
  const visit = (node: pc.GraphNode): void => {
    const entity = node instanceof pc.Entity ? node : undefined;
    if (!node.enabled) {
      if (entity?.light || entity?.camera) return;
      // From the root down, so that this is the node's own flag and not that of one above it.
      node.enabled = true;
      nodes.push(node);
    }
    for (const mesh of entity?.render?.meshInstances ?? []) {
      if (mesh.visible) continue;
      mesh.visible = true;
      meshes.push(mesh);
    }
    node.children.forEach(visit);
  };
  visit(root);
  return () => {
    for (const mesh of meshes) mesh.visible = false;
    // From the leaves up, so that each is still under one that is on.
    for (const node of nodes.toReversed()) node.enabled = false;
  };
}

/**
 * Builds what `states` need, one after another, and then what the picture needs as it is. `draw`
 * brings the picture up to the fight, so to the state that was entered: the last draw of all leaves
 * it as if there had been no build. Nothing else may draw or update while this runs. `told` hears
 * after each what share of them is built.
 */
export async function buildAll(
  app: Compiler,
  states: readonly State[],
  draw: () => void,
  told: (share: number) => void = () => undefined,
): Promise<void> {
  const asItIs: State = () => () => undefined;
  const all = [...states, asItIs];
  for (const [built, state] of all.entries()) {
    const leave = state();
    draw();
    const restore = switchAllOn(app.root);
    await app.precompile();
    restore();
    leave();
    told((built + 1) / all.length);
  }
}

/** Where everyone stands for a pass, and the light that casts their shadows there. */
export interface Place {
  readonly at: Point;
  /** Its place among the lights, or `null` where none casts. */
  readonly light: number | null;
}

/** How far from its light, the way it shines, everyone stands, in metres. */
const FROM_LIGHT = 1.5;

/**
 * A place for each shape of light that casts: the engine draws a shadow in a ball of light with
 * another shader than in a cone. It is at the first that casts, is lit and stands still, and at a
 * carried one only where there is no other, for that leaves out the shadow of its carrier. Where no
 * light casts, it is `otherwise`.
 */
export function placesOf(lights: readonly SimLight[], otherwise: Point): Place[] {
  const found = new Map<string, number>();
  for (const carried of [false, true]) {
    for (let index = 0; index < lights.length; index++) {
      const light = lights[index];
      if (!light?.lit || !light.source.castsShadows) continue;
      if ((light.carriedBy !== null) !== carried) continue;
      const { kind } = light.source.shape;
      if (!found.has(kind)) found.set(kind, index);
    }
  }
  const places = [...found.values()].flatMap((index) => {
    const light = lights[index];
    if (!light) return [];
    const { x, y, z } = light.position;
    const axis = light.cone?.axis ?? { x: 0, y: -1, z: 0 };
    const at = {
      x: x + axis.x * FROM_LIGHT,
      y: y + axis.y * FROM_LIGHT,
      z: z + axis.z * FROM_LIGHT,
    };
    return [{ at, light: index }];
  });
  return places.length > 0 ? places : [{ at: otherwise, light: null }];
}

/** A part of the picture that has a state to be built in. */
interface Warm<T extends unknown[] = []> {
  readonly warm: (...args: T) => () => void;
}

/**
 * All of the picture that looks otherwise once something happens. What swaps a material at an event,
 * or first shows with it, has its line here.
 */
export interface Buildable {
  /** How much of each thing of the room is drawn, whatever hides or cuts it. */
  readonly fade: Warm<[share: number]>;
  readonly lights: {
    /** What is at every light as it looks while it burns, or while it is out. */
    readonly warmSurfaces: (lit: boolean) => () => void;
    /** Has this light cast, whether or not the budget of shadows gives it one. */
    readonly warmCast: (index: number) => () => void;
  };
  /** Everyone stands at a place, seen or not. */
  readonly figures: Warm<[at: Point]>;
  /** Every figure is lit up by a blow. */
  readonly flash: Warm;
  /** The blur of a wounded head. */
  readonly frame: Warm;
  /** The camera looks at a place: the engine draws no shadow of a light that is out of its sight. */
  readonly camera: Warm<[at: Point]>;
}

/** So near to all of a thing that the dither leaves out no dot of it, and yet its twin is drawn. */
const ALL_BUT = 0.999;

/** All of these at once. */
export const together =
  (...states: readonly State[]): State =>
  () => {
    const leaves = states.map((state) => state());
    return () => {
      for (const leave of leaves.toReversed()) leave();
    };
  };

/** The states that the build goes through, before the picture as it is. */
export function statesOf(
  { fade, lights, figures, flash, frame, camera }: Buildable,
  places: readonly Place[],
): State[] {
  const twins: State = () => fade.warm(ALL_BUT);
  const whole: State = () => fade.warm(1);
  const burning: State = () => lights.warmSurfaces(true);
  const out: State = () => lights.warmSurfaces(false);
  const atEach = places.flatMap(({ at, light }) => {
    const there = together(
      whole,
      () => camera.warm(at),
      () => figures.warm(at),
      ...(light === null ? [] : [() => lights.warmCast(light)]),
    );
    return [together(there, burning), together(there, out, flash.warm)];
  });
  const states = [together(twins, burning), together(twins, out), ...atEach];
  // Where neither occlusion nor fog asks for the depth pass before the picture, it comes with the
  // blur of a wound. It has shaders of its own, and the picture then draws with others as well. So
  // each state is built without the blur and with it, and the picture as it is with it.
  return [...states, ...states.map((state) => together(state, frame.warm)), frame.warm];
}
