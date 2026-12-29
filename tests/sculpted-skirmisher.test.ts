import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

import * as pc from 'playcanvas';
import { beforeAll, describe, expect, it } from 'vitest';

import { entry, LOOKS } from '../apps/game/src/content';
import { createRig } from '../apps/game/src/render/characters/rig';
import { createIO } from '../tools/assets/gltf.mjs';
import { buildBones, type Vector } from './skeleton';

const look = entry(LOOKS, 'goblin-skirmisher');
const standing = { stride: null, time: 0, twist: 0 };

async function loadSkirmisher(assets: string) {
  const file = join(assets, 'characters', `${look.model}.glb`);
  const [{ entity, tracks }, document] = await Promise.all([
    buildBones(look.model, assets),
    (await createIO()).read(file),
  ]);
  const assetNodes = new Map(
    document
      .getRoot()
      .listNodes()
      .map((node) => [node.getName(), node]),
  );
  const body = assetNodes.get('Skirmisher');
  const skin = body?.getSkin();
  const mesh = body?.getMesh();
  const inverse = skin?.getInverseBindMatrices();
  assert(skin && mesh && inverse, 'The skirmisher needs a skinned body and inverse bind matrices');

  const bone = (name: string) => {
    const node = entity.findByName(name);
    assert(node, `The skirmisher has no node '${name}'`);
    return node;
  };
  entity.setLocalScale(look.scale, look.scale, look.scale);
  const rig = createRig(entity, look, tracks, () => []);
  const joints = skin.listJoints().map((joint, i) => ({
    node: bone(joint.getName()),
    inverseBind: new pc.Mat4().set(inverse.getElement(i, [])),
    posed: new pc.Mat4(),
  }));
  const vertices = mesh.listPrimitives().flatMap((primitive) => {
    const positions = primitive.getAttribute('POSITION');
    const jointIndices = primitive.getAttribute('JOINTS_0');
    const weights = primitive.getAttribute('WEIGHTS_0');
    assert(positions && jointIndices && weights, 'Every skirmisher primitive needs skin weights');
    assert(
      positions.getCount() === jointIndices.getCount() &&
        positions.getCount() === weights.getCount(),
    );
    return Array.from({ length: positions.getCount() }, (_, i) => {
      const shares = weights.getElement<number[]>(i, []);
      const influences = jointIndices.getElement<number[]>(i, []).map((joint, k) => ({
        joint,
        weight: shares[k] ?? 0,
      }));
      return {
        rest: new pc.Vec3(...positions.getElement<Vector>(i, [0, 0, 0])),
        influences,
      };
    });
  });
  const updateJoints = () => {
    for (const { node, inverseBind, posed } of joints) {
      posed.mul2(node.getWorldTransform(), inverseBind);
    }
  };
  const posedVertex = ({ rest, influences }: (typeof vertices)[number]) => {
    const point = new pc.Vec3();
    const contribution = new pc.Vec3();
    for (const { joint, weight } of influences) {
      if (weight <= 0) continue;
      const matrix = joints[joint]?.posed;
      assert(matrix, 'A skin weight refers to a missing joint');
      point.add(matrix.transformPoint(rest, contribution).mulScalar(weight));
    }
    return point;
  };
  const region = (belongs: (name: string) => boolean) =>
    vertices.filter(({ influences }) =>
      influences.some(
        ({ joint, weight }) => weight > 0.5 && belongs(joints[joint]?.node.name ?? ''),
      ),
    );

  return { assetNodes, bone, joints, mesh, posedVertex, region, rig, updateJoints, vertices };
}

const root = join(import.meta.dirname, '..');
const local = join(root, 'tools/assets/local');
const runtime = join(local, 'runtime');
const folders = [join(root, 'assets')];
if (
  existsSync(join(local, `${look.model}.glb`)) &&
  existsSync(join(runtime, 'characters', `${look.model}.glb`))
) {
  folders.push(runtime);
}

describe.each(folders)('skirmisher in %s', (assets) => {
  let skirmisher: Awaited<ReturnType<typeof loadSkirmisher>>;
  beforeAll(async () => {
    skirmisher = await loadSkirmisher(assets);
  });

  it('draws the complete body with its own textures and normalized skin weights', () => {
    const { joints, mesh, vertices } = skirmisher;
    for (const primitive of mesh.listPrimitives()) {
      const material = primitive.getMaterial();
      expect(material?.getBaseColorTexture()?.getImage()).toBeTruthy();
      expect(material?.getNormalTexture()?.getImage()).toBeTruthy();
      expect(material?.getMetallicRoughnessTexture()?.getImage()).toBeTruthy();
    }
    let worstWeightError = 0;
    for (const { influences } of vertices) {
      if (
        influences.some(
          ({ joint, weight }) => !joints[joint] || !Number.isFinite(weight) || weight < 0,
        )
      ) {
        throw new Error('A vertex has an invalid skin influence');
      }
      const sum = influences.reduce((total, { weight }) => total + weight, 0);
      worstWeightError = Math.max(worstWeightError, Math.abs(1 - sum));
    }
    // The compressed GLB may round each weight to an 8-bit normalized value.
    expect(worstWeightError).toBeLessThanOrEqual(2 / 255);
  });

  it('deforms the head, hands and legs with the existing animations', () => {
    const { bone, posedVertex, region, rig, updateJoints } = skirmisher;
    const { idle, guard, run } = look.clips;
    const poses = [
      { clip: guard.clip, time: guard.to, gait: standing },
      ...[0.15, 0.65].map((phase) => {
        const time = phase * run.seconds;
        return { clip: run.clip, time, gait: { ...standing, stride: run, time } };
      }),
      ...look.strikes.map(({ clip, contact }) => ({ clip, time: contact, gait: standing })),
    ];
    const regions = [
      ['head', (name: string) => name === 'head'],
      ...['l', 'r'].flatMap((side): [string, (name: string) => boolean][] => [
        [`hand.${side}`, (name) => name === `hand.${side}` || name === `handslot.${side}`],
        [`leg.${side}`, (name) => name === `lowerleg.${side}` || name === `foot.${side}`],
      ]),
    ] as const;
    rig.pose({ clip: idle.clip, time: 0, legsWalk: false }, standing, false);
    updateJoints();
    const drawAtHips = (vertex: (typeof skirmisher.vertices)[number]) =>
      posedVertex(vertex).sub(bone('hips').getPosition());
    const rest = regions.map(([name, belongs]) => {
      const points = region(belongs);
      expect(points.length, name).toBeGreaterThan(0);
      const samples = points.filter(
        (_, i) => i % Math.max(1, Math.floor(points.length / 30)) === 0,
      );
      return { name, samples, initial: samples.map(drawAtHips), motion: 0 };
    });
    for (const { clip, time, gait } of poses) {
      rig.pose({ clip, time, legsWalk: false }, gait, false);
      updateJoints();
      for (const part of rest) {
        for (const [i, initial] of part.initial.entries()) {
          const vertex = part.samples[i];
          assert(vertex);
          part.motion = Math.max(part.motion, initial.distance(drawAtHips(vertex)));
        }
      }
    }
    for (const { name, motion } of rest) expect(motion, name).toBeGreaterThan(0.02);
  });

  it('holds the existing knife and buckler within reach of their hands during combat', () => {
    const { assetNodes, bone, posedVertex, region, rig, updateJoints } = skirmisher;
    const gear = [
      { item: look.weapon, side: 'r' },
      { item: look.shield, side: 'l' },
    ].map(({ item, side }) => {
      assert(item?.model === look.model, 'The gear should come from the skirmisher model');
      const held = bone(item.node);
      const mesh = assetNodes.get(item.node)?.getMesh();
      expect(mesh?.listPrimitives().length ?? 0, held.name).toBeGreaterThan(0);
      const socket = `handslot.${side}`;
      expect(held.parent?.name).toBe(socket);
      const hand = region((name) => name === `hand.${side}` || name === socket);
      return { held, hand };
    });
    const { idle, guard, parry } = look.clips;
    for (const { clip, time } of [
      { clip: idle.clip, time: 0 },
      { clip: guard.clip, time: guard.to },
      { clip: parry.clip, time: parry.to },
      ...look.strikes.flatMap(({ clip, drawn, contact, through, end }) =>
        [drawn, contact, through, end].map((time) => ({ clip, time })),
      ),
    ]) {
      rig.pose({ clip, time, legsWalk: false }, standing, false);
      updateJoints();
      for (const { held, hand } of gear) {
        const grip = held.getPosition();
        const gap = hand.reduce(
          (nearest, vertex) => Math.min(nearest, grip.distance(posedVertex(vertex))),
          Infinity,
        );
        // The mesh surface is outside the centre of the handle, even with a closed grip.
        expect(gap, `${held.name} at ${clip} ${String(time)}s`).toBeLessThan(0.05);
      }
    }
  });
});
