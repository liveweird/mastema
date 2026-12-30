// Reads the model of a character in Node: where a point of it is at any time of a clip, and which
// colours of the palette it uses.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { AnimationSampler, Node } from '@gltf-transform/core';
import * as pc from 'playcanvas';

import { createIO } from '../tools/assets/gltf.mjs';

export type Vector = [number, number, number];
/** How much of a corner of a mesh goes with one bone, and where it lies from that bone. */
export interface Share {
  readonly bone: string;
  readonly point: Vector;
  readonly share: number;
}
type Turn = [number, number, number, number];

const turned = ([x, y, z, w]: Turn, [a, b, c]: Vector): Vector => {
  const [s, t, u] = [2 * (y * c - z * b), 2 * (z * a - x * c), 2 * (x * b - y * a)];
  return [a + w * s + y * u - z * t, b + w * t + z * s - x * u, c + w * u + x * t - y * s];
};

/** The value of a curve at a time. The engine draws straight lines between the keys too. */
function valueAt(sampler: AnimationSampler, time: number): number[] {
  const times = sampler.getInput()?.getArray() ?? [];
  const values = sampler.getOutput();
  if (!values) throw new Error('A curve has no values');
  let i = 0;
  while (i < times.length - 1 && (times[i + 1] ?? 0) <= time) i++;
  const from = values.getElement<number[]>(i, []);
  const start = times[i] ?? 0;
  const end = times[i + 1] ?? start;
  if (end <= start || time <= start) return from;
  const to = values.getElement<number[]>(i + 1, []);
  // A turn has two ways to be written. The short way round is meant.
  const sign =
    to.length === 4 && from.reduce((sum, x, j) => sum + x * (to[j] ?? 0), 0) < 0 ? -1 : 1;
  const share = (time - start) / (end - start);
  const mixed = from.map((x, j) => x + (sign * (to[j] ?? 0) - x) * share);
  const length = to.length === 4 ? Math.hypot(...mixed) : 1;
  return mixed.map((x) => x / length);
}

/** Where the models are that the game loads, and those that only sculpts were fitted to. */
const FOLDERS = ['../assets', '../tools/assets/stock'].map((at) => join(import.meta.dirname, at));

async function readRoot(model: string, assets?: string) {
  const files = (assets ? [assets] : FOLDERS).map((at) => join(at, 'characters', `${model}.glb`));
  const file = files.find((each) => existsSync(each));
  if (!file) throw new Error(`There is no ${files.join(' or ')}`);
  return (await (await createIO()).readBinary(new Uint8Array(readFileSync(file)))).getRoot();
}

const PROPERTIES = {
  translation: 'localPosition',
  rotation: 'localRotation',
  scale: 'localScale',
} as const;

/** The bones and clips of a model as the engine builds them, with nothing to draw. */
export async function buildBones(model: string, assets?: string) {
  const root = await readRoot(model, assets);
  const paths = new Map<Node, string[]>();
  // An entity without an app: these bones are never drawn.
  const app = Object.create(pc.AppBase.prototype) as pc.AppBase;
  const build = (node: Node, above: readonly string[]): pc.Entity => {
    const entity = new pc.Entity(node.getName(), app);
    entity.setLocalPosition(...node.getTranslation());
    entity.setLocalRotation(...node.getRotation());
    entity.setLocalScale(...node.getScale());
    const path = [...above, node.getName()];
    paths.set(node, path);
    for (const child of node.listChildren()) entity.addChild(build(child, path));
    return entity;
  };
  const entity = new pc.Entity(model, app);
  for (const node of root.listScenes()[0]?.listChildren() ?? []) entity.addChild(build(node, []));

  const tracks = new Map(
    root.listAnimations().map((animation) => {
      const inputs: pc.AnimData[] = [];
      const outputs: pc.AnimData[] = [];
      const curves = animation.listChannels().map((channel, i) => {
        const [node, sampler, path] = [
          channel.getTargetNode(),
          channel.getSampler(),
          channel.getTargetPath(),
        ];
        const values = sampler?.getOutput();
        const [count, size] = [values?.getCount() ?? 0, values?.getElementSize() ?? 0];
        if (!node || !path || path === 'weights') throw new Error('A curve moves no bone');
        inputs.push(new pc.AnimData(1, new Float32Array(sampler?.getInput()?.getArray() ?? [])));
        const points = Array.from(
          { length: count },
          (_, at) => values?.getElement<number[]>(at, []) ?? [],
        );
        // PlayCanvas's GLB loader puts consecutive rotations on the same hemisphere
        // before linear interpolation. Otherwise a step can flip through half a turn.
        if (path === 'rotation') {
          for (let k = 1; k < points.length; k++) {
            const from = points[k - 1];
            const to = points[k];
            if (from && to && from.reduce((dot, v, j) => dot + v * (to[j] ?? 0), 0) < 0) {
              points[k] = to.map((v) => -v);
            }
          }
        }
        outputs.push(new pc.AnimData(size, new Float32Array(points.flat())));
        const target = {
          entityPath: paths.get(node) ?? [],
          component: 'graph',
          propertyPath: [PROPERTIES[path]],
        };
        // The engine's types say text where its own loader gives a path.
        return new pc.AnimCurve([target], i, i, pc.INTERPOLATION_LINEAR);
      });
      const name = animation.getName();
      const seconds = Math.max(...inputs.map(({ data }) => (data as Float32Array).at(-1) ?? 0));
      return [name, new pc.AnimTrack(name, seconds, inputs, outputs, curves)] as const;
    }),
  );
  return { entity, tracks };
}

export async function readSkeleton(model: string) {
  const root = await readRoot(model);
  const nodes = new Map(root.listNodes().map((node) => [node.getName(), node]));
  const parents = new Map<Node, Node>();
  for (const node of nodes.values()) {
    for (const child of node.listChildren()) parents.set(child, node);
  }
  const clips = new Map(
    root.listAnimations().map((animation) => [animation.getName(), animation.listChannels()]),
  );

  const channelsOf = (clip: string) => {
    const found = clips.get(clip);
    if (!found) throw new Error(`${model}.glb has no clip '${clip}'`);
    return found;
  };
  const nodeOf = (name: string): Node => {
    const found = nodes.get(name);
    if (!found) throw new Error(`${model}.glb has no node '${name}'`);
    return found;
  };
  const curve = (clip: string, node: Node, path: string, time: number): number[] | null => {
    const channel = channelsOf(clip).find(
      (each) => each.getTargetNode() === node && each.getTargetPath() === path,
    );
    const sampler = channel?.getSampler();
    return sampler ? valueAt(sampler, time) : null;
  };

  return {
    /** How many bones carry the skin. */
    bones: root.listSkins()[0]?.listJoints().length ?? 0,
    nodeOf,
    /** Where a point of a node is at a time of a clip, in the units of the file. */
    at(clip: string, time: number, name: string, point: Vector = [0, 0, 0]): Vector {
      let out = point;
      for (let node: Node | undefined = nodeOf(name); node; node = parents.get(node)) {
        const move = (curve(clip, node, 'translation', time) ?? node.getTranslation()) as Vector;
        const turn = (curve(clip, node, 'rotation', time) ?? node.getRotation()) as Turn;
        const [x, y, z] = node.getScale();
        const [a, b, c] = turned(turn, [out[0] * x, out[1] * y, out[2] * z]);
        out = [a + move[0], b + move[1], c + move[2]];
      }
      return out;
    },
    clips: [...clips.keys()],
    /** How long a clip is, in seconds. */
    seconds(clip: string): number {
      const samplers = channelsOf(clip).map((channel) => channel.getSampler());
      return Math.max(...samplers.map((each) => each?.getInput()?.getMax([])[0] ?? 0));
    },
    /** The furthest that a clip changes the size of any bone from 1. */
    resizes(clip: string): number {
      const sizes = channelsOf(clip)
        .filter((channel) => channel.getTargetPath() === 'scale')
        .flatMap((channel) => Array.from(channel.getSampler()?.getOutput()?.getArray() ?? []));
      return Math.max(0, ...sizes.map((size) => Math.abs(size - 1)));
    },
    /**
     * Every point of every skinned mesh that is shown, in the space of the bone that moves it most.
     */
    skinned(shown: (node: Node) => boolean): { readonly bone: string; readonly point: Vector }[] {
      return Array.from(nodes.values()).flatMap((node) => {
        const [skin, mesh] = [node.getSkin(), node.getMesh()];
        if (!skin || !mesh || !shown(node)) return [];
        const bones = skin.listJoints().map((joint) => joint.getName());
        const binds = skin.getInverseBindMatrices();
        return mesh.listPrimitives().flatMap((primitive) => {
          const [points, joints, weights] = ['POSITION', 'JOINTS_0', 'WEIGHTS_0'].map((name) =>
            primitive.getAttribute(name),
          );
          return Array.from({ length: points?.getCount() ?? 0 }, (_, i) => {
            const shares = weights?.getElement<number[]>(i, []) ?? [];
            const most =
              joints?.getElement<number[]>(i, [])[shares.indexOf(Math.max(...shares))] ?? 0;
            const at = new pc.Vec3(...(points?.getElement<Vector>(i, [0, 0, 0]) ?? [0, 0, 0]));
            const bind = new pc.Mat4().set(binds?.getElement(most, []) ?? []);
            const { x, y, z } = bind.transformPoint(at);
            return { bone: bones[most] ?? '', point: [x, y, z] as Vector };
          });
        });
      });
    },
    /**
     * The triangles of every mesh that is shown, as the three corners of each. A corner of a skinned
     * mesh goes with several bones, each by its share: the point is in the space of that bone. A
     * corner of any other mesh goes with its own node.
     */
    corners(shown: (node: Node) => boolean): (readonly Share[])[] {
      return Array.from(nodes.values()).flatMap((node) => {
        const [skin, mesh] = [node.getSkin(), node.getMesh()];
        if (!mesh || !shown(node)) return [];
        const bones = skin?.listJoints().map((joint) => joint.getName()) ?? [];
        const binds = skin?.getInverseBindMatrices();
        return mesh.listPrimitives().flatMap((primitive) => {
          const [points, joints, weights] = ['POSITION', 'JOINTS_0', 'WEIGHTS_0'].map((name) =>
            primitive.getAttribute(name),
          );
          const corner = (i: number): readonly Share[] => {
            const point = points?.getElement<Vector>(i, [0, 0, 0]) ?? [0, 0, 0];
            if (!skin) return [{ bone: node.getName(), point, share: 1 }];
            const of = joints?.getElement<number[]>(i, []) ?? [];
            return (weights?.getElement<number[]>(i, []) ?? []).flatMap((share, j) => {
              if (share <= 0) return [];
              const bone = of[j] ?? 0;
              const bind = new pc.Mat4().set(binds?.getElement(bone, []) ?? []);
              const { x, y, z } = bind.transformPoint(new pc.Vec3(...point));
              return [{ bone: bones[bone] ?? '', point: [x, y, z], share }];
            });
          };
          const order = primitive.getIndices()?.getArray();
          const count = order?.length ?? points?.getCount() ?? 0;
          return Array.from({ length: count }, (_, i) => corner(order?.[i] ?? i));
        });
      });
    },
    /** Every point of the mesh of a node, in its own space. */
    points(name: string): Vector[] {
      return (nodeOf(name).getMesh()?.listPrimitives() ?? []).flatMap((primitive) => {
        const points = primitive.getAttribute('POSITION');
        return Array.from(
          { length: points?.getCount() ?? 0 },
          (_, i): Vector => points?.getElement<Vector>(i, [0, 0, 0]) ?? [0, 0, 0],
        );
      });
    },
    /** The fields of the palette that the meshes shown use, as `column,row`. */
    fields(shown: (node: Node) => boolean): Set<string> {
      const used = new Set<string>();
      for (const node of nodes.values()) {
        if (!node.getMesh() || !shown(node)) continue;
        for (const primitive of node.getMesh()?.listPrimitives() ?? []) {
          // What has textures of its own takes nothing from the palette.
          if (primitive.getMaterial()?.getMetallicRoughnessTexture()) continue;
          const points = primitive.getAttribute('TEXCOORD_0');
          for (let i = 0; i < (points?.getCount() ?? 0); i++) {
            const [u = 0, v = 0] = points?.getElement(i, []) ?? [];
            used.add(`${String(Math.floor(u * 8))},${String(Math.floor(v * 4))}`);
          }
        }
      }
      return used;
    },
  };
}

export type Skeleton = Awaited<ReturnType<typeof readSkeleton>>;
