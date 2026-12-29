import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

import * as pc from 'playcanvas';
import { beforeAll, describe, expect, it } from 'vitest';

import { CHARACTERS, entry, LOOKS } from '../apps/game/src/content';
import { createArms } from '../apps/game/src/render/characters/arms';
import { paintedLook } from '../apps/game/src/render/characters/painted-look';
import { clipsOf, createRig } from '../apps/game/src/render/characters/rig';
import { createSling } from '../apps/game/src/render/characters/sling';
import { createIO } from '../tools/assets/gltf.mjs';
import { buildBones, type Vector } from './skeleton';

const assets = join(import.meta.dirname, '../tools/assets/local/runtime');
const file = join(assets, 'characters/rogue.glb');
const look = paintedLook(entry(LOOKS, 'rogue'), true);

async function loadRogue() {
  const [{ entity, tracks }, document] = await Promise.all([
    buildBones('rogue', assets),
    (await createIO()).read(file),
  ]);
  const root = document.getRoot();
  const nodes = new Map(root.listNodes().map((node) => [node.getName(), node]));
  const bone = (name: string) => {
    const node = entity.findByName(name);
    assert(node, 'Expected a Rogue node named ' + name);
    return node;
  };
  entity.setLocalScale(look.scale, look.scale, look.scale);
  const rig = createRig(entity, look, tracks);
  const skins = new Map(
    root.listSkins().map((skin) => {
      const inverse = skin.getInverseBindMatrices();
      assert(inverse, 'Expected Rogue inverse bind matrices');
      const joints = skin.listJoints().map((joint, i) => ({
        node: bone(joint.getName()),
        inverse: new pc.Mat4().set(inverse.getElement(i, [])),
        posed: new pc.Mat4(),
      }));
      return [skin, joints] as const;
    }),
  );
  const surface = (name: string) => {
    const node = nodes.get(name);
    const mesh = node?.getMesh();
    const skin = node?.getSkin();
    const joints = skin && skins.get(skin);
    assert(mesh && joints, 'Expected skinned Rogue mesh ' + name);
    const moved = new pc.Vec3();
    return mesh.listPrimitives().flatMap((part) => {
      const positions = part.getAttribute('POSITION');
      const ids = part.getAttribute('JOINTS_0');
      const weights = part.getAttribute('WEIGHTS_0');
      assert(positions && ids && weights, 'Expected skin weights for ' + name);
      return Array.from({ length: positions.getCount() }, (_, i) => {
        const rest = new pc.Vec3(...positions.getElement<Vector>(i, [0, 0, 0]));
        const shares = weights.getElement<number[]>(i, []);
        const influences = ids.getElement<number[]>(i, []).flatMap((id, k) => {
          const joint = joints[id];
          const weight = shares[k];
          assert(joint && weight !== undefined && Number.isFinite(weight) && weight >= 0);
          return weight === 0 ? [] : [{ joint, weight }];
        });
        return {
          weightedTo: (pattern: RegExp) =>
            influences.some(({ joint, weight }) => weight > 0.5 && pattern.test(joint.node.name)),
          position: (out = new pc.Vec3()) => {
            out.set(0, 0, 0);
            for (const { joint, weight } of influences) {
              out.add(joint.posed.transformPoint(rest, moved).mulScalar(weight));
            }
            return out;
          },
        };
      });
    });
  };
  const pose = (clip: string, time: number, sneaking = false) => {
    rig.pose({ clip, time, legsWalk: false }, { stride: null, time: 0, twist: 0 }, sneaking);
    for (const joints of skins.values()) {
      for (const { node, inverse, posed } of joints) {
        posed.mul2(node.getWorldTransform(), inverse);
      }
    }
  };
  return { bone, nodes, pose, root, surface, tracks };
}

describe.skipIf(!existsSync(file))('painted Rogue', () => {
  let rogue: Awaited<ReturnType<typeof loadRogue>>;
  beforeAll(async () => {
    rogue = await loadRogue();
  });

  it('delivers the body, hood and cape with skin weights, existing clips and packed textures', () => {
    const { nodes, root, tracks } = rogue;
    expect(new Set(tracks.keys())).toEqual(clipsOf(look));
    for (const name of ['Rogue', 'Rogue_Hood', 'Rogue_Cape']) {
      const node = nodes.get(name);
      const skin = node?.getSkin();
      const parts = node?.getMesh()?.listPrimitives() ?? [];
      expect(skin?.listJoints()).toHaveLength(41);
      expect(skin?.getInverseBindMatrices()?.getCount()).toBe(41);
      expect(parts.length).toBeGreaterThan(0);
      for (const part of parts) {
        const positions = part.getAttribute('POSITION');
        const joints = part.getAttribute('JOINTS_0');
        const weights = part.getAttribute('WEIGHTS_0');
        assert(positions && joints && weights, 'Expected skin weights for ' + name);
        expect(joints.getCount()).toBe(positions.getCount());
        expect(weights.getCount()).toBe(positions.getCount());
        for (let i = 0; i < weights.getCount(); i++) {
          const ids: number[] = joints.getElement(i, []);
          const values: number[] = weights.getElement(i, []);
          assert(ids.length === 4 && ids.every((id) => id >= 0 && id < 41));
          assert(values.length === 4 && values.every((weight) => weight >= 0));
          const sum = values.reduce((total, weight) => total + weight, 0);
          assert(Math.abs(sum - 1) <= 2 / 255, 'Invalid skin weight sum for ' + name);
        }
      }
    }

    const parts = root.listMeshes().flatMap((mesh) => mesh.listPrimitives());
    const triangles = parts.reduce(
      (total, part) => total + (part.getIndices()?.getCount() ?? 0) / 3,
      0,
    );
    expect(triangles).toBeGreaterThan(0);
    expect(triangles).toBeLessThanOrEqual(10_000);
    for (const part of parts) {
      const material = part.getMaterial();
      const colour = material?.getBaseColorTexture();
      const normal = material?.getNormalTexture();
      const packed = material?.getMetallicRoughnessTexture();
      assert(colour && normal && packed, 'Each Rogue mesh needs three PBR maps');
      expect(material?.getOcclusionTexture()).toBe(packed);
      for (const texture of [colour, normal, packed]) {
        const size = texture.getSize();
        assert(size, 'The Rogue texture must have a size');
        expect(Math.max(...size)).toBeLessThanOrEqual(1024);
      }
    }
  });

  it('keeps the standing Rogue near its combat height and floor', () => {
    const { pose, surface } = rogue;
    pose(look.clips.idle.clip, 0);
    const { height } = entry(CHARACTERS, look.id);
    const points = [...surface('Rogue'), ...surface('Rogue_Hood'), ...surface('Rogue_Cape')];
    const heights = points.map((vertex) => vertex.position().y);
    expect(Math.abs(Math.min(...heights)), 'ground to sole').toBeLessThan(0.01);
    expect(Math.abs(Math.max(...heights) - height), 'hood to top of combat body').toBeLessThan(
      0.025,
    );
  });

  it('keeps the boots above the floor through locomotion, throws and melee contacts', () => {
    const { pose, surface } = rogue;
    const boots = surface('Rogue').filter((vertex) => vertex.weightedTo(/^(lowerleg|foot|toes)\./));
    expect(boots.length).toBeGreaterThan(0);
    const { run, sneak, walk, left, right } = look.clips;
    const thrown = look.clips.throw;
    assert(thrown, 'Expected the Rogue throw clip');
    const point = new pc.Vec3();
    const check = (clip: string, time: number, crouched = false) => {
      pose(clip, time, crouched);
      let low = Infinity;
      for (const vertex of boots) low = Math.min(low, vertex.position(point).y);
      expect(low, `${clip} at ${time.toFixed(3)}s`).toBeGreaterThan(-0.003);
    };
    for (const moving of [sneak, walk, run, left, right]) {
      for (let frame = 0; frame < 128; frame++) {
        check(moving.clip, (frame * moving.seconds) / 128, moving === sneak);
      }
    }
    const throwEnd = Math.max(
      thrown.to,
      ...look.strikes.filter(({ clip }) => clip === thrown.clip).map(({ end }) => end),
    );
    for (let frame = 0; frame < 128; frame++) {
      check(thrown.clip, thrown.from + (frame * (throwEnd - thrown.from)) / 127);
    }
    for (const { clip, contact } of look.strikes) check(clip, contact);
  });

  it('clears the floor through the fall and resets the landing adjustment on reuse', () => {
    const { pose, surface } = rogue;
    const { idle, death } = look.clips;
    const points = [...surface('Rogue'), ...surface('Rogue_Hood'), ...surface('Rogue_Cape')];
    const moved = new pc.Vec3();
    const lowest = () => {
      let low = Infinity;
      for (const vertex of points) low = Math.min(low, vertex.position(moved).y);
      return low;
    };
    pose(idle.clip, 0);
    const standing = lowest();
    for (let frame = 0; frame <= 48; frame++) {
      pose(death.clip, death.from + ((death.to - death.from) * frame) / 48);
      expect(lowest(), 'fall frame ' + String(frame)).toBeGreaterThan(-0.003);
    }
    expect(lowest()).toBeLessThan(0.01);
    pose(idle.clip, 0);
    expect(lowest()).toBeCloseTo(standing, 4);
  });

  it('keeps both daggers in their grips and restores the offhand after a torch', () => {
    const { bone, nodes, pose, surface } = rogue;
    const { shield, torch, weapon } = look;
    assert(shield && torch?.shield, 'Expected the Rogue offhand and torch sling');
    const right = bone(weapon.node);
    const left = bone(shield.node);
    for (const [node, hand] of [
      [right, bone('handslot.r')],
      [left, bone('handslot.l')],
    ] as const) {
      expect(node.parent).toBe(hand);
      expect(nodes.get(node.name)?.getMesh()?.listPrimitives().length).toBeGreaterThan(0);
      expect(nodes.get(node.name)?.getSkin()).toBeNull();
    }

    const { idle, run, death } = look.clips;
    pose(idle.clip, 0);
    const body = surface('Rogue');
    const grips = [right, left].map((node, i) => ({
      node,
      skin: body.filter((vertex) =>
        vertex.weightedTo(i === 0 ? /^(wrist|hand|handslot)\.r$/ : /^(wrist|hand|handslot)\.l$/),
      ),
      at: node.getLocalPosition().clone(),
      turn: node.getLocalRotation().clone(),
      idle: node.getPosition().clone(),
      moved: 0,
    }));
    const point = new pc.Vec3();
    for (const { clip, time } of [
      { clip: run.clip, time: run.seconds / 2 },
      { clip: death.clip, time: death.to / 2 },
      { clip: death.clip, time: death.to },
      ...look.strikes.flatMap(({ clip, drawn, contact, through, end }) =>
        [drawn, contact, through, end].map((time) => ({ clip, time })),
      ),
    ]) {
      pose(clip, time);
      for (const grip of grips) {
        expect(grip.node.getLocalPosition()).toEqual(grip.at);
        expect(grip.node.getLocalRotation()).toEqual(grip.turn);
        const at = grip.node.getPosition();
        const distance = Math.min(
          ...grip.skin.map((vertex) => vertex.position(point).distance(at)),
        );
        expect(distance, `${grip.node.name} in ${clip}`).toBeLessThan(0.07);
        grip.moved = Math.max(grip.moved, grip.idle.distance(at));
      }
    }
    for (const grip of grips) expect(grip.moved).toBeGreaterThan(0.05);

    const chest = bone(torch.shield.bone);
    const arm = createArms([], createSling(left, chest, torch.shield));
    arm({ skill: null, torch: true, wields: null });
    expect(left.parent).toBe(chest);
    expect(left.getLocalPosition().z).toBeLessThan(0);
    expect(right.parent).toBe(bone('handslot.r'));
    arm({ skill: null, torch: false, wields: null });
    expect(left.parent).toBe(bone('handslot.l'));
    expect(left.getLocalPosition()).toEqual(grips[1]?.at);
    expect(left.getLocalRotation()).toEqual(grips[1]?.turn);
  });
});
