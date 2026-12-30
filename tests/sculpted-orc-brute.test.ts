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
const file = join(assets, 'characters/orc-brute.glb');
const look = paintedLook(entry(LOOKS, 'orc-brute'), true);

it.skipIf(!existsSync(file))(
  'keeps the Orc Brute on the floor and both fists on the greataxe across clip changes',
  async () => {
    const [{ entity, tracks }, document] = await Promise.all([
      buildBones(look.id, assets),
      (await createIO()).read(file),
    ]);
    const rig = createRig(entity, look, tracks);
    entity.setLocalScale(look.scale, look.scale, look.scale);
    entity.setPosition(3, 0.6, -2);
    entity.setEulerAngles(0, 115, 0);

    expect(new Set(tracks.keys())).toEqual(clipsOf(look));
    expect(tracks.size).toBe(23);
    const root = document.getRoot();
    const bone = (name: string) => {
      const joint = entity.findByName(name);
      assert(joint, 'Missing Orc Brute node ' + name);
      return joint;
    };
    const skin = root.listSkins()[0];
    const inverseBind = skin?.getInverseBindMatrices();
    assert(skin && inverseBind, 'Missing Orc Brute skin');
    const joints = skin.listJoints().map((joint, i) => ({
      bone: bone(joint.getName()),
      bind: new pc.Mat4().set(inverseBind.getElement(i, [])),
      posed: new pc.Mat4(),
    }));
    expect(joints).toHaveLength(41);

    const parts = (name: string) => {
      const mesh = root
        .listNodes()
        .find((node) => node.getName() === name)
        ?.getMesh();
      assert(mesh, 'Missing Orc Brute mesh ' + name);
      return mesh.listPrimitives();
    };
    const body = parts('Orc_Brute').flatMap((part) => {
      const points = part.getAttribute('POSITION');
      const indices = part.getAttribute('JOINTS_0');
      const weights = part.getAttribute('WEIGHTS_0');
      assert(points && indices && weights, 'Missing skinning attributes');
      return Array.from({ length: points.getCount() }, (_, i) => {
        const point = new pc.Vec3(...points.getElement<Vector>(i, [0, 0, 0]));
        const shares = weights.getElement<number[]>(i, []);
        const total = shares.reduce((sum, share) => sum + share, 0);
        assert(Math.abs(total - 1) < 0.01, 'Invalid skin weights');
        const ids = indices.getElement<number[]>(i, []);
        const influences = shares.flatMap((weight, j) => {
          const matrix = joints[ids[j] ?? -1]?.posed;
          assert(matrix, 'Invalid joint index');
          return weight > 0 ? [{ weight: weight / total, matrix }] : [];
        });
        return { point, influences };
      });
    });
    const axe = bone('2H_Axe');
    expect(axe.parent?.name).toBe('handslot.r');
    const axePoints = parts(axe.name).flatMap((part) => {
      const points = part.getAttribute('POSITION');
      assert(points, 'Missing greataxe vertices');
      assert(!part.getAttribute('JOINTS_0'), 'The axe should move rigidly with its grip');
      return Array.from(
        { length: points.getCount() },
        (_, i) => new pc.Vec3(...points.getElement<Vector>(i, [0, 0, 0])),
      );
    });
    const grips = [
      { side: 'r', local: new pc.Vec3(0, 0, 0) },
      { side: 'l', local: new pc.Vec3(0, 0.48, 0) },
    ];
    const work = new pc.Vec3();

    function check(clip: string, time: number) {
      const at = `${clip} at ${String(time)}s`;
      const axeMatrix = axe.getWorldTransform();
      for (const { side, local } of grips) {
        const grip = axeMatrix.transformPoint(local, work);
        expect(
          grip.distance(bone('hand.' + side).getPosition()),
          at + ' hand.' + side,
        ).toBeLessThan(0.002);
        expect(
          grip.distance(bone('handslot.' + side).getPosition()),
          at + ' handslot.' + side,
        ).toBeLessThan(0.002);
      }

      for (const { bone, bind, posed } of joints) posed.mul2(bone.getWorldTransform(), bind);
      let lowest = Infinity;
      for (const { point, influences } of body) {
        let height = 0;
        for (const { matrix, weight } of influences) {
          height += matrix.transformPoint(point, work).y * weight;
        }
        lowest = Math.min(lowest, height);
      }
      for (const point of axePoints)
        lowest = Math.min(lowest, axeMatrix.transformPoint(point, work).y);
      const clearance = lowest - entity.getPosition().y;
      expect(clearance, at + ' floor clearance').toBeGreaterThan(-0.003);
      if (clip === look.clips.idle.clip)
        expect(clearance, at + ' idle foot contact').toBeLessThan(0.012);
    }

    const standing = { stride: null, time: 0, twist: 0 };
    const pose = (clip: string, time: number) => {
      rig.pose({ clip, time, legsWalk: false }, standing, false);
      check(clip, time);
    };
    const { idle, guard, sneak, run, death } = look.clips;
    pose(idle.clip, 0);
    const idleTransforms = joints.map(({ bone }) => bone.getWorldTransform().clone());
    entity.setLocalScale(0.95 * look.scale, 1.13 * look.scale, 0.95 * look.scale);
    rig.pose({ clip: idle.clip, time: 0, legsWalk: false }, standing, false, 1);
    check(idle.clip, 0);
    entity.setLocalScale(look.scale, look.scale, look.scale);
    pose(run.clip, run.seconds / 3);
    rig.pose(
      { clip: guard.clip, time: guard.to, legsWalk: true },
      { stride: sneak, time: sneak.seconds / 2, twist: 35 },
      true,
    );
    check(guard.clip, guard.to);
    for (const { clip, drawn, contact, through } of look.strikes) {
      for (const time of [drawn, contact, through]) pose(clip, time);
    }
    pose(death.clip, death.to);
    pose(idle.clip, 0);
    for (const [i, { bone }] of joints.entries()) {
      const before = idleTransforms[i];
      assert(before);
      const after = bone.getWorldTransform().data;
      const error = before.data.reduce(
        (worst, value, j) => Math.max(worst, Math.abs(value - (after[j] ?? NaN))),
        0,
      );
      expect(error, 'Repeated idle pose for ' + bone.name).toBeLessThan(0.0001);
    }
  },
);
