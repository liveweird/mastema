import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

import * as pc from 'playcanvas';
import { expect, it } from 'vitest';

import { entry, LOOKS } from '../apps/game/src/content';
import { paintedLook } from '../apps/game/src/render/characters/painted-look';
import { clipsOf, createRig } from '../apps/game/src/render/characters/rig';
import { createIO } from '../tools/assets/gltf.mjs';
import { buildBones, type Vector } from './skeleton';

const assets = join(import.meta.dirname, '../tools/assets/local/runtime');
const file = join(assets, 'characters/orc-warrior.glb');
const look = paintedLook(entry(LOOKS, 'orc-warrior'), true);
const gripNodes = ['1H_Axe', 'Barbarian_Round_Shield'] as const;

it.skipIf(!existsSync(file))(
  'keeps the equipped Orc Warrior clear of the floor during movement, defense and combat',
  async () => {
    const [{ entity, tracks }, document] = await Promise.all([
      buildBones(look.id, assets),
      (await createIO()).read(file),
    ]);
    const root = document.getRoot();
    const skin = root.listSkins()[0];
    const inverse = skin?.getInverseBindMatrices();
    assert(skin && inverse, 'Expected Orc Warrior inverse bind matrices');
    const rig = createRig(entity, look, tracks);
    entity.setLocalScale(look.scale, look.scale, look.scale);
    const nodeOf = (name: string) => {
      const node = entity.findByName(name);
      assert(node, 'Missing Orc Warrior node ' + name);
      return node;
    };
    const joints = skin.listJoints().map((joint, i) => ({
      node: nodeOf(joint.getName()),
      inverseBind: new pc.Mat4().set(inverse.getElement(i, [])),
      posed: new pc.Mat4(),
    }));

    expect(new Set(tracks.keys())).toEqual(clipsOf(look));
    expect(joints).toHaveLength(41);
    const parts = root.listMeshes().flatMap((mesh) => mesh.listPrimitives());
    const count = parts.reduce((sum, p) => sum + (p.getIndices()?.getCount() ?? 0) / 3, 0);
    expect(count).toBeGreaterThan(0);
    expect(count).toBeLessThanOrEqual(10_000);
    for (const part of parts) {
      const material = part.getMaterial();
      assert(material);
      assert(
        material.getBaseColorTexture() &&
          material.getNormalTexture() &&
          material.getMetallicRoughnessTexture(),
      );
      expect(material.getOcclusionTexture()).toBe(material.getMetallicRoughnessTexture());
    }
    const work = new pc.Vec3();
    const partsOf = (name: string) => {
      const mesh = root
        .listNodes()
        .find((node) => node.getName() === name)
        ?.getMesh();
      assert(mesh, 'Missing Orc Warrior mesh ' + name);
      return mesh.listPrimitives();
    };
    const body = partsOf('Orc_Warrior').flatMap((primitive) => {
      const positions = primitive.getAttribute('POSITION');
      const indices = primitive.getAttribute('JOINTS_0');
      const weights = primitive.getAttribute('WEIGHTS_0');
      assert(positions && indices && weights, 'Missing body skinning attributes');
      return Array.from({ length: positions.getCount() }, (_, i) => {
        const bind = positions.getElement<Vector>(i, [0, 0, 0]);
        const position = new pc.Vec3(...bind);
        const shares = weights.getElement<number[]>(i, []);
        const total = shares.reduce((sum, value) => sum + value, 0);
        assert(
          Math.abs(total - 1) < 0.01,
          'Expected normalized skin weights for vertex ' + String(i),
        );
        const ids = indices.getElement<number[]>(i, []);
        const strongest = ids[shares.indexOf(Math.max(...shares))];
        assert(strongest !== undefined);
        const bone = joints[strongest]?.node.name;
        assert(bone, 'Missing primary body joint');
        const influences = ids.flatMap((id, k) => {
          const joint = joints[id];
          const weight = shares[k];
          assert(joint && weight !== undefined);
          return weight > 0 ? [{ weight: weight / total, matrix: joint.posed }] : [];
        });
        const result = new pc.Vec3();
        return {
          bone,
          point: () => {
            result.set(0, 0, 0);
            for (const { matrix, weight } of influences) {
              result.add(matrix.transformPoint(position, work).mulScalar(weight));
            }
            return result;
          },
        };
      });
    });
    const held = gripNodes.map((name, i) => {
      const side = i === 0 ? 'r' : 'l';
      const node = nodeOf(name);
      assert.equal(node.parent?.name, 'handslot.' + side, 'Wrong parent for ' + name);
      const hand = body.filter(({ bone }) => bone === 'hand.' + side);
      assert(hand.length, 'Missing vertices on the hand for ' + name);
      const points = partsOf(name).flatMap((primitive) => {
        const positions = primitive.getAttribute('POSITION');
        assert(positions, 'Missing position data for ' + name);
        assert(!primitive.getAttribute('JOINTS_0'), name + ' should move rigidly with its grip');
        return Array.from(
          { length: positions.getCount() },
          (_, j) => new pc.Vec3(...positions.getElement<Vector>(j, [0, 0, 0])),
        );
      });
      return {
        low() {
          const matrix = node.getWorldTransform();
          return points.reduce(
            (min, point) => Math.min(min, matrix.transformPoint(point, work).y),
            Infinity,
          );
        },
        gap() {
          const grip = node.getPosition();
          return hand.reduce(
            (min, vertex) => Math.min(min, vertex.point().distance(grip)),
            Infinity,
          );
        },
      };
    });

    const { sneak, left, right, walk, run, guard, death } = look.clips;
    function check(clip: string) {
      for (const { node, inverseBind, posed } of joints)
        posed.mul2(node.getWorldTransform(), inverseBind);
      let floor = Infinity;
      for (const v of body) floor = Math.min(floor, v.point().y);
      for (const item of held) {
        floor = Math.min(floor, item.low());
        expect(item.gap(), clip + ' lost grip').toBeLessThan(0.07);
      }
      expect(floor, clip + ' floor clearance').toBeGreaterThan(-0.003);
      if (clip === death.clip) {
        const back = body.filter(({ bone }) => bone === 'chest' || bone === 'spine');
        expect(Math.min(...back.map((v) => v.point().y))).toBeLessThan(0.025);
      }
      if (clip === look.clips.idle.clip) expect(floor).toBeLessThan(0.012);
    }
    for (const stride of [sneak, left, right, walk, run]) {
      const crouching = stride === sneak || stride === left || stride === right;
      for (const guarding of [false, true])
        for (let f = 0; f <= 12; f++) {
          const time = (stride.seconds * f) / 12;
          const clip = guarding ? guard.clip : stride.clip;
          rig.pose(
            { clip, time: guarding ? guard.to : time, legsWalk: guarding },
            { stride, time, twist: f % 2 ? 35 : -35 },
            crouching,
          );
          check(clip);
        }
    }
    for (const { clip, time } of [
      ...look.strikes.map(({ clip, contact }) => ({ clip, time: contact })),
      { clip: death.clip, time: death.to },
      { clip: look.clips.idle.clip, time: 0 },
    ]) {
      rig.pose({ clip, time, legsWalk: false }, { stride: null, time: 0, twist: 0 }, false);
      check(clip);
    }
  },
);
