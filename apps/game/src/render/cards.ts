// Many small cards that give off light, drawn as one: the flames and the specks. Each is placed by a
// few numbers in one buffer, which is written anew every frame. Cards add their light to what is
// behind them, so nothing has to be sorted, and they hide nothing.
import * as pc from 'playcanvas';

/** How many groups of four numbers place one card. */
export const GROUPS = 3;
/** How many numbers those are. */
export const NUMBERS = GROUPS * 4;

const SEMANTICS = [pc.SEMANTIC_ATTR12, pc.SEMANTIC_ATTR13, pc.SEMANTIC_ATTR14] as const;

/** What both shaders of a kind of card begin with. */
const VERTEX_HEAD = `
attribute corner: vec3f;
attribute first: vec4f;
attribute second: vec4f;
attribute third: vec4f;
uniform matrix_viewProjection: mat4x4f;
uniform view_position: vec3f;
`;
const FRAGMENT_HEAD = `
#include "gammaPS"
#include "tonemappingPS"
fn shown(light: vec3f) -> vec4f {
	return vec4f(gammaCorrectOutput(toneMap(light)), 0.0);
}
// The same for what burns. The alpha that it adds marks it (render/fire-mark.ts).
fn shownAsFire(light: vec3f) -> vec4f {
	return vec4f(shown(light).rgb, min(1.0, 20.0 * light.r));
}
`;

export interface Cards {
  /** `NUMBERS` for each card. Write them, then call `show`. */
  readonly numbers: Float32Array;
  /** Draws the first cards of the buffer, so many. */
  readonly show: (count: number) => void;
}

export interface CardShaders {
  readonly name: string;
  /**
   * The vertex shader in WGSL. It has `corner`, from -1 to 1 in x and y, the numbers of its card as
   * `first`, `second` and `third`, and the place of the eye as `uniform.view_position`.
   */
  readonly vertex: string;
  /** The fragment shader in WGSL. It returns `shown(light)`, or `shownAsFire(light)`. */
  readonly fragment: string;
}

function squareMesh(device: pc.GraphicsDevice): pc.Mesh {
  const mesh = new pc.Mesh(device);
  mesh.setPositions([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]);
  mesh.setIndices([0, 1, 2, 0, 2, 3]);
  mesh.update(pc.PRIMITIVE_TRIANGLES);
  return mesh;
}

/** Makes room for `most` cards of a kind. Nothing shows before the first `show`. */
export function createCards(
  app: pc.AppBase,
  { name, vertex, fragment }: CardShaders,
  most: number,
): Cards {
  const device = app.graphicsDevice;
  const material = new pc.ShaderMaterial({
    uniqueName: name,
    attributes: {
      corner: pc.SEMANTIC_POSITION,
      first: SEMANTICS[0],
      second: SEMANTICS[1],
      third: SEMANTICS[2],
    },
    vertexWGSL: VERTEX_HEAD + vertex,
    fragmentWGSL: FRAGMENT_HEAD + fragment,
  });
  material.blendType = pc.BLEND_ADDITIVE;
  material.depthWrite = false;
  material.cull = pc.CULLFACE_NONE;
  material.update();

  const format = new pc.VertexFormat(
    device,
    SEMANTICS.map((semantic) => ({ semantic, components: 4, type: pc.TYPE_FLOAT32 })),
  );
  // The buffer keeps this very array and sends it to the graphics card at each `unlock`.
  const numbers = new Float32Array(Math.max(1, most) * NUMBERS);
  const buffer = new pc.VertexBuffer(device, format, Math.max(1, most), {
    usage: pc.BUFFER_DYNAMIC,
    data: numbers,
  });

  const instance = new pc.MeshInstance(squareMesh(device), material);
  // Not culled as a whole: the bounds of one card say nothing of where the others are.
  instance.setInstancing(buffer);
  const entity = new pc.Entity(name);
  entity.addComponent('render', { meshInstances: [instance], castShadows: false });
  // Hidden by the mesh and not by the entity, which would go to the end of the drawing order when it
  // comes back: sums of light round differently in another order.
  instance.visible = false;
  app.root.addChild(entity);

  return {
    numbers,
    show: (count) => {
      instance.visible = count > 0;
      if (count === 0) return;
      instance.instancingCount = count;
      buffer.unlock();
    },
  };
}
