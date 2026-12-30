// Draws the threat marks: a small sign over an enemy, all in one draw call. They are laid over the
// finished picture, so that no fog, grading or bloom of a room changes them and they light nothing.
// Their size is a share of the picture's height, whatever the distance. The two differ in shape: a
// hook for doubt and a blade for the hunt.
import * as pc from 'playcanvas';

import type { Duel, Pose } from '../../duel';
import type { Under } from '../flat';
import { ABOVE_THE_HEAD, type PlayerView } from './index';
import type { ThreatMark } from './threat';

/** The height of a mark as a share of the picture's, and the least that it is, in pixels. */
const SIZE = { share: 0.032, least: 13 } as const;
/** How far it hangs above the place of an enemy's bar, as a share of the picture's height. */
const GAP = 0.016;
/** The numbers that place one: the point over the head and the sign, and how strong. */
const NUMBERS = 8;

const VERTEX = `
attribute corner: vec3f;
attribute first: vec4f;
attribute second: vec4f;
uniform matrix_viewProjection: mat4x4f;
uniform uPicture: vec2f;
varying spot: vec2f;
varying @interpolate(flat) shape: vec3f;

@vertex
fn vertexMain(input: VertexInput) -> VertexOutput {
	var output: VertexOutput;
	// first: the point over the head, and the sign. second: the strength.
	let tall: f32 = max(${SIZE.share.toFixed(4)} * uniform.uPicture.y, ${SIZE.least.toFixed(1)});
	// In heights of the mark, from its foot: it is 1 high, and the rim lies around that.
	let spot: vec2f = vec2f(corner.x * 0.5, 0.5 + corner.y * 0.65);
	let off: vec2f = spot * tall + vec2f(0.0, ${GAP.toFixed(4)} * uniform.uPicture.y);
	var clip: vec4f = uniform.matrix_viewProjection * vec4f(first.xyz, 1.0);
	clip = vec4f(clip.xy + off * 2.0 / uniform.uPicture * clip.w, clip.zw);
	output.position = clip;
	output.spot = spot;
	output.shape = vec3f(first.w, second.x, tall);
	return output;
}
`;

// Distances in heights of the mark. The colours are the screen's own: nothing tones them.
const FRAGMENT = `
varying spot: vec2f;
varying @interpolate(flat) shape: vec3f;

/** How far from a line from a to b whose half width goes from one to the other. */
fn stroke(at: vec2f, a: vec2f, b: vec2f, atA: f32, atB: f32) -> f32 {
	let along: vec2f = b - a;
	let part: f32 = clamp(dot(at - a, along) / dot(along, along), 0.0, 1.0);
	return length(at - a - along * part) - mix(atA, atB, part);
}

fn hook(at: vec2f) -> f32 {
	var points = array<vec2f, 8>(
		vec2f(-0.22, 0.74), vec2f(-0.14, 0.90), vec2f(0.04, 0.96), vec2f(0.21, 0.88),
		vec2f(0.24, 0.73), vec2f(0.13, 0.61), vec2f(0.01, 0.52), vec2f(0.0, 0.36),
	);
	var near: f32 = 1.0;
	for (var i: i32 = 0; i < 7; i++) {
		near = min(near, stroke(at, points[i], points[i + 1], 0.058, 0.058));
	}
	return near;
}

@fragment
fn fragmentMain(input: FragmentInput) -> FragmentOutput {
	var output: FragmentOutput;
	let dot_: f32 = length(spot - vec2f(0.0, 0.09)) - 0.095;
	var body: f32;
	var ink: vec3f;
	if (shape.x < 0.5) {
		body = hook(spot);
		ink = vec3f(0.89, 0.85, 0.72);
	} else {
		body = stroke(spot, vec2f(0.0, 0.87), vec2f(0.0, 0.36), 0.14, 0.055);
		ink = vec3f(0.98, 0.42, 0.18);
	}
	let away: f32 = min(body, dot_) * shape.z;
	// A dark rim, by which it stands off a lit wall.
	let rim: f32 = max(0.08 * shape.z, 1.5);
	let fill: f32 = saturate(0.5 - away);
	let edge: f32 = saturate(0.5 - (away - rim)) * 0.85;
	let colour: vec3f = mix(vec3f(0.04, 0.025, 0.02), ink, fill);
	output.color = vec4f(colour, max(fill, edge) * shape.y);
	return output;
}
`;

function material(app: Under): pc.ShaderMaterial {
  const made = new pc.ShaderMaterial({
    uniqueName: 'threat-marks',
    attributes: {
      corner: pc.SEMANTIC_POSITION,
      first: pc.SEMANTIC_ATTR12,
      second: pc.SEMANTIC_ATTR13,
    },
    vertexWGSL: VERTEX,
    fragmentWGSL: FRAGMENT,
  });
  made.blendType = pc.BLEND_NORMAL;
  made.depthTest = false;
  made.depthWrite = false;
  made.cull = pc.CULLFACE_NONE;
  // The resolution waits for the next page, so it is said once.
  made.setParameter('uPicture', [app.graphicsDevice.width, app.graphicsDevice.height]);
  made.update();
  return made;
}

/** The marks of so many at the most, as one mesh drawn once for each that shows. */
function createBatch(app: Under, most: number) {
  const device = app.graphicsDevice;
  const mesh = new pc.Mesh(device);
  mesh.setPositions([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]);
  mesh.setIndices([0, 1, 2, 0, 2, 3]);
  mesh.update(pc.PRIMITIVE_TRIANGLES);
  const format = new pc.VertexFormat(
    device,
    [pc.SEMANTIC_ATTR12, pc.SEMANTIC_ATTR13].map((semantic) => ({
      semantic,
      components: 4,
      type: pc.TYPE_FLOAT32,
    })),
  );
  // The buffer keeps this very array and sends it to the graphics card at each `unlock`.
  const numbers = new Float32Array(most * NUMBERS);
  const buffer = new pc.VertexBuffer(device, format, most, {
    usage: pc.BUFFER_DYNAMIC,
    data: numbers,
  });
  const instance = new pc.MeshInstance(mesh, material(app));
  instance.setInstancing(buffer);
  const entity = new pc.Entity('threat-marks');
  // The layer of the interface is drawn after the frame has made its picture.
  const layers = [pc.LAYERID_UI];
  entity.addComponent('render', { meshInstances: [instance], layers, castShadows: false });
  instance.visible = false;
  app.root.addChild(entity);
  return {
    numbers,
    show: (count: number) => {
      instance.visible = count > 0;
      if (count === 0) return;
      instance.instancingCount = count;
      buffer.unlock();
    },
  };
}

/** The hunt last, so that where two cross it lies over the doubt. */
const ORDER = ['doubt', 'hunt'] as const;

/** Returns what brings the marks up to the fight, `part` of the way through its last tick. */
export function buildThreatMarks(
  app: Under,
  duel: Duel,
  view: PlayerView,
  isOn: () => boolean,
): (part: number) => void {
  const { length } = duel.sim.characters;
  // A room that nobody is in has nothing to draw, and a buffer of nothing cannot be made.
  if (length === 0) return () => undefined;
  const { numbers, show } = createBatch(app, length);
  const mark: ThreatMark = { sign: 'doubt', strength: 0 };
  const pose: Pose = { x: 0, y: 0, z: 0, facingX: 0, facingZ: 1 };

  /** Writes the marks of one sign after those that there are. Returns how many there are then. */
  const write = (sign: ThreatMark['sign'], count: number, part: number): number => {
    let next = count;
    for (let id = 0; id < length; id++) {
      const stats = duel.sim.characters[id]?.stats;
      if (!stats || !view.threats.mark(id, part, mark) || mark.sign !== sign) continue;
      view.poseOf(id, part, pose);
      const at = next * NUMBERS;
      numbers[at] = pose.x;
      numbers[at + 1] = pose.y + stats.height + ABOVE_THE_HEAD;
      numbers[at + 2] = pose.z;
      numbers[at + 3] = sign === 'hunt' ? 1 : 0;
      numbers[at + 4] = mark.strength;
      next += 1;
    }
    return next;
  };

  return (part) => {
    let count = 0;
    if (isOn()) for (const sign of ORDER) count = write(sign, count, part);
    show(count);
  };
}
