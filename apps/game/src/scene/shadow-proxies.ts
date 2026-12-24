// What casts the shadows of a room: a hidden copy of each box that a model draws. The simulation
// counts light by the boxes, so the shadows of the picture are those of the simulation.
import type { Box, Point } from '@mastema/sim';
import * as pc from 'playcanvas';

import type { SolidBox } from '../world/pieces';

/** Clear of the engine's own layers. */
const PROXIES = 100;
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
 * inside, such as a round barrel in its square box.
 */
export function proxyGeometry(
  size: Point,
  filled: boolean,
): { positions: number[]; indices: number[] } {
  const positions = CORNERS.flatMap(([x, y, z]) => [x * size.x, y * size.y, z * size.z]);
  const indices = [...TRIANGLES];
  if (filled) {
    const inside = (length: number): number => length - 2 * CORE_DEPTH;
    positions.push(
      ...CORNERS.flatMap(([x, y, z]) => [
        x * inside(size.x),
        y * inside(size.y),
        z * inside(size.z),
      ]),
    );
    indices.push(...TRIANGLES.map((corner) => corner + CORNERS.length).reverse());
  }
  return { positions, indices };
}

/**
 * Adds a proxy for each box that is not drawn as stone, for those cast their own shadows, and the
 * layers of all that only casts. Call it before the first light is made.
 */
export function addShadowProxies(app: pc.AppBase, boxes: readonly SolidBox[]): void {
  for (const [id, name] of [
    [PROXIES, 'Shadow proxies'],
    [FIGURES, 'Shadows of characters'],
    [CARRIERS, 'Shadows of those who carry a light'],
  ] as const) {
    app.scene.layers.push(new pc.Layer({ id, name }));
  }
  const material = new pc.StandardMaterial();
  material.cull = pc.CULLFACE_FRONT;
  material.update();
  for (const { stone, centre, size, filled = false } of boxes) {
    if (stone !== 'none') continue;
    const { positions, indices } = proxyGeometry(size, filled);
    const mesh = new pc.Mesh(app.graphicsDevice);
    mesh.setPositions(positions);
    mesh.setIndices(indices);
    mesh.update(pc.PRIMITIVE_TRIANGLES);
    const entity = new pc.Entity('shadow proxy');
    entity.addComponent('render', {
      meshInstances: [new pc.MeshInstance(mesh, material)],
      castShadows: true,
      layers: [PROXIES],
    });
    entity.setLocalPosition(centre.x, centre.y, centre.z);
    app.root.addChild(entity);
  }
}

/** The bounds of everything in the room that its lights take shadows from now, without characters. */
export function castingBoxes({ root, scene }: pc.AppBase): Box[] {
  const layers = new Set(root.findComponents('light').flatMap((light) => light.layers));
  return [...layers]
    .filter((id) => id !== FIGURES && id !== CARRIERS)
    .flatMap((id) => scene.layers.getLayerById(id)?.shadowCasters ?? [])
    .filter(({ castShadows, visible }) => castShadows && visible)
    .map(({ aabb: { center, halfExtents } }) => ({
      centre: { x: center.x, y: center.y, z: center.z },
      size: { x: halfExtents.x * 2, y: halfExtents.y * 2, z: halfExtents.z * 2 },
    }));
}
