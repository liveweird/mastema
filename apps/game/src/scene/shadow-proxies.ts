// What casts the shadows of a room: a hidden copy of each box that a model draws, those of one area
// in one mesh. The simulation counts light by the boxes, so the shadows of the picture are those of
// the simulation.
import type { RoomArea } from '@mastema/contracts';
import { type Box, createAreaAt, type Point } from '@mastema/sim';
import * as pc from 'playcanvas';

import type { SolidBox } from '../world/pieces';

/** The layer of the proxies of the boxes, clear of the engine's own layers. */
export const PROXIES = 100;
/** What casts the shadows of the characters, and of those among them who carry a light. */
export const FIGURES = 101;
export const CARRIERS = 102;

/** The layers that a light shines on. The camera sees only the first: the others cast shadows. */
export const LIT_LAYERS = [pc.LAYERID_WORLD, PROXIES, FIGURES, CARRIERS];
/** Those of a light that is carried: its carrier would black out half of the room. */
export const CARRIED_LAYERS = LIT_LAYERS.filter((layer) => layer !== CARRIERS);

/**
 * How deep the core of a box lies, in metres: deeper than the joints between its stones. What
 * `filled` means in the schema of a piece.
 */
export const CORE_DEPTH = 0.15;

/**
 * The side of a square, in metres, by which boxes in no area go into one mesh: two cells of a
 * template.
 */
const SQUARE = 8;

/** By each mesh of several boxes: the corner at which each of them begins. */
const STARTS = new WeakMap<pc.Mesh, readonly number[]>();

/** The corners of a unit box, and its faces as triangles that look outwards. */
const CORNERS = [-0.5, 0.5].flatMap((x) =>
  [-0.5, 0.5].flatMap((y) => [-0.5, 0.5].map((z) => [x, y, z] as const)),
);
const TRIANGLES = [
  [0, 1, 3, 0, 3, 2],
  [4, 6, 7, 4, 7, 5],
  [0, 4, 5, 0, 5, 1],
  [2, 3, 7, 2, 7, 6],
  [0, 2, 6, 0, 6, 4],
  [1, 5, 7, 1, 7, 3],
].flat();

/**
 * The proxy of a box of this size, about its middle. It casts by the faces that look away from the
 * light. So the box itself casts from its far side: the stone that is drawn lies up to 5 cm behind
 * the near side, which would speckle it with shadow. That alone would let light run through the box
 * to the joints on its far side. So a box that its model fills has a core, whose faces look inwards
 * and which therefore casts from its near side. In any other box a core would blacken what is drawn
 * inside, such as a round barrel in its square box. `inset` is how deep the core lies along each
 * axis, for what is too thin for a core `CORE_DEPTH` inside it.
 */
export function proxyGeometry(
  size: Point,
  filled: boolean,
  inset: Point = { x: CORE_DEPTH, y: CORE_DEPTH, z: CORE_DEPTH },
): { positions: number[]; indices: number[] } {
  const positions = CORNERS.flatMap(([x, y, z]) => [x * size.x, y * size.y, z * size.z]);
  const indices = [...TRIANGLES];
  if (filled) {
    positions.push(
      ...CORNERS.flatMap(([x, y, z]) => [
        x * (size.x - 2 * inset.x),
        y * (size.y - 2 * inset.y),
        z * (size.z - 2 * inset.z),
      ]),
    );
    indices.push(...TRIANGLES.map((corner) => corner + CORNERS.length).reverse());
  }
  return { positions, indices };
}

/** What a proxy is drawn with into the shadows: by its faces that look away from the light. */
export function proxyMaterial(): pc.StandardMaterial {
  const material = new pc.StandardMaterial();
  material.cull = pc.CULLFACE_FRONT;
  material.update();
  return material;
}

type ProxyBox = Pick<SolidBox, 'centre' | 'size' | 'filled'>;

/**
 * The proxies of several boxes as one, about the origin of the world. Each corner is
 * `fround(fround(corner) + fround(centre))`: the proxy of a box alone holds the one and stands at
 * the other, and the graphics card adds the two and rounds once. Any other order of rounding moves a
 * shadow by a bit. `starts` are the corners at which the boxes begin.
 */
export function mergedGeometry(boxes: readonly ProxyBox[]): {
  positions: Float32Array;
  indices: number[];
  starts: number[];
} {
  const positions: number[] = [];
  const indices: number[] = [];
  const starts: number[] = [];
  for (const { centre, size, filled = false } of boxes) {
    const one = proxyGeometry(size, filled);
    const first = positions.length / 3;
    starts.push(first);
    const middle = [centre.x, centre.y, centre.z].map(Math.fround);
    positions.push(
      ...one.positions.map((corner, i) => Math.fround(Math.fround(corner) + (middle[i % 3] ?? 0))),
    );
    indices.push(...one.indices.map((corner) => first + corner));
  }
  return { positions: new Float32Array(positions), indices, starts };
}

/** What casts by these triangles from the layer of the proxies, not yet in the scene. */
function createCaster(
  device: pc.GraphicsDevice,
  material: pc.Material,
  name: string,
  { positions, indices }: { positions: number[] | Float32Array; indices: number[] },
): { entity: pc.Entity; mesh: pc.Mesh } {
  const mesh = new pc.Mesh(device);
  mesh.setPositions(positions);
  mesh.setIndices(indices);
  mesh.update(pc.PRIMITIVE_TRIANGLES);
  const entity = new pc.Entity(name);
  entity.addComponent('render', {
    meshInstances: [new pc.MeshInstance(mesh, material)],
    castShadows: true,
    layers: [PROXIES],
  });
  return { entity, mesh };
}

/**
 * A new proxy of this box, not yet in the scene. It casts for as long as it is enabled, once
 * `addShadowProxies` has made its layer. `inset` is as of `proxyGeometry`.
 */
export function createProxy(
  device: pc.GraphicsDevice,
  material: pc.Material,
  { centre, size, filled = false }: ProxyBox,
  inset?: Point,
): pc.Entity {
  const geometry = proxyGeometry(size, filled, inset);
  const { entity } = createCaster(device, material, 'shadow proxy', geometry);
  entity.setLocalPosition(centre.x, centre.y, centre.z);
  return entity;
}

/** The proxies of these boxes as one mesh, not yet in the scene. */
function createShadowMesh(
  device: pc.GraphicsDevice,
  material: pc.Material,
  boxes: readonly ProxyBox[],
): pc.Entity {
  const merged = mergedGeometry(boxes);
  const { entity, mesh } = createCaster(device, material, 'shadow mesh', merged);
  STARTS.set(mesh, merged.starts);
  return entity;
}

/** The boxes that go into one mesh: those of one area, and of those in no area, of one square. */
function groupsOf(boxes: readonly SolidBox[], areas: readonly RoomArea[]): SolidBox[][] {
  const areaAt = createAreaAt(areas);
  const groups = new Map<string, SolidBox[]>();
  for (const box of boxes) {
    const { x, z } = box.centre;
    const area = areaAt(box.centre);
    const key =
      area >= 0 ? String(area) : [x, z].map((along) => Math.floor(along / SQUARE)).join(',');
    const group = groups.get(key);
    if (group) group.push(box);
    else groups.set(key, [box]);
  }
  return [...groups.values()];
}

/**
 * Adds the layers of all that only casts, and the proxies of the boxes that are not drawn as stone,
 * for those cast their own shadows. Call it before the first light is made. They cast from one mesh
 * for each area, or for each square. Returns the switch `merged`: with it off, each box casts by
 * itself, and those proxies are made when it is first turned off. Each set hangs from one entity, so
 * that the one that is off costs a frame nothing.
 */
export function addShadowProxies(
  app: pc.AppBase,
  boxes: readonly SolidBox[],
  areas: readonly RoomArea[],
): (merged: boolean) => void {
  for (const [id, name] of [
    [PROXIES, 'Shadow proxies'],
    [FIGURES, 'Shadows of characters'],
    [CARRIERS, 'Shadows of those who carry a light'],
  ] as const) {
    app.scene.layers.push(new pc.Layer({ id, name }));
  }
  const device = app.graphicsDevice;
  const material = proxyMaterial();
  const hidden = boxes.filter(({ stone }) => stone === 'none');
  const setOf = (proxies: readonly pc.Entity[]): pc.Entity => {
    const set = new pc.Entity('shadow proxies');
    for (const proxy of proxies) set.addChild(proxy);
    app.root.addChild(set);
    return set;
  };
  const together = setOf(
    groupsOf(hidden, areas).map((group) => createShadowMesh(device, material, group)),
  );
  let apart: pc.Entity | undefined;
  return (merged) => {
    if (!merged) apart ??= setOf(hidden.map((box) => createProxy(device, material, box)));
    together.enabled = merged;
    if (apart) apart.enabled = !merged;
  };
}

/** The box that holds the corners of `positions` from `first` to before `end`. */
function boundsOfCorners(positions: readonly number[], first: number, end: number): Box {
  const low = [Infinity, Infinity, Infinity];
  const high = [-Infinity, -Infinity, -Infinity];
  for (let i = first * 3; i < end * 3; i++) {
    const value = positions[i] ?? NaN;
    low[i % 3] = Math.min(low[i % 3] ?? value, value);
    high[i % 3] = Math.max(high[i % 3] ?? value, value);
  }
  const [x = 0, y = 0, z = 0] = low;
  const [right = 0, top = 0, front = 0] = high;
  return {
    centre: { x: (x + right) / 2, y: (y + top) / 2, z: (z + front) / 2 },
    size: { x: right - x, y: top - y, z: front - z },
  };
}

/** The boxes that a mesh casts for: its own bounds, or those of each box that it holds. */
function boxesCastBy({ mesh, aabb: { center, halfExtents } }: pc.MeshInstance): Box[] {
  const starts = mesh && STARTS.get(mesh);
  if (!starts) {
    return [
      {
        centre: { x: center.x, y: center.y, z: center.z },
        size: { x: halfExtents.x * 2, y: halfExtents.y * 2, z: halfExtents.z * 2 },
      },
    ];
  }
  const positions: number[] = [];
  const corners = mesh.getPositions(positions);
  return starts.map((first, i) => boundsOfCorners(positions, first, starts[i + 1] ?? corners));
}

/** The boxes of everything in the room that its lights take shadows from now, without characters. */
export function castingBoxes({ root, scene }: pc.AppBase): Box[] {
  const layers = new Set(root.findComponents('light').flatMap((light) => light.layers));
  return [...layers]
    .filter((id) => id !== FIGURES && id !== CARRIERS)
    .flatMap((id) => scene.layers.getLayerById(id)?.shadowCasters ?? [])
    .filter(({ castShadows, visible }) => castShadows && visible)
    .flatMap(boxesCastBy);
}
