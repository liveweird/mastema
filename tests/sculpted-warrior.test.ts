import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

import * as pc from 'playcanvas';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { CHARACTERS, entry, LOOKS } from '../apps/game/src/content';
import { createArms } from '../apps/game/src/render/characters/arms';
import { clipsOf, createRig } from '../apps/game/src/render/characters/rig';
import { createSling } from '../apps/game/src/render/characters/sling';
import { createIO } from '../tools/assets/gltf.mjs';
import { buildBones, type Vector } from './skeleton';

const assets = join(import.meta.dirname, '../tools/assets/local/runtime');
const file = join(assets, 'characters/warrior.glb');
const look = entry(LOOKS, 'warrior');
const standing = { stride: null, time: 0, twist: 0 };

async function loadWarrior() {
  const [{ entity, tracks }, document] = await Promise.all([
    buildBones('warrior', assets),
    (await createIO()).read(file),
  ]);
  const root = document.getRoot();
  const nodes = new Map(root.listNodes().map((node) => [node.getName(), node]));
  const bone = (name: string) => {
    const node = entity.findByName(name);
    assert(node, 'The sculpted Warrior lacks ' + name);
    return node;
  };
  entity.setLocalScale(look.scale, look.scale, look.scale);
  const rig = createRig(entity, look, tracks, () => []);
  const skins = new Map(
    root.listSkins().map((skin) => {
      const inverse = skin.getInverseBindMatrices();
      assert(inverse, 'The Warrior skin needs inverse bind matrices');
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
    assert(mesh && joints, 'Expected a skinned mesh for ' + name);
    return mesh.listPrimitives().flatMap((primitive) => {
      const points = primitive.getAttribute('POSITION');
      const ids = primitive.getAttribute('JOINTS_0');
      const weights = primitive.getAttribute('WEIGHTS_0');
      assert(points && ids && weights, 'Expected positions and skin weights for ' + name);
      assert(ids.getElementSize() === 4 && weights.getElementSize() === 4);
      assert(ids.getCount() === points.getCount() && weights.getCount() === points.getCount());
      return Array.from({ length: points.getCount() }, (_, i) => {
        const rest = new pc.Vec3(...points.getElement<Vector>(i, [0, 0, 0]));
        const shares = weights.getElement<number[]>(i, []);
        const influences = ids.getElement<number[]>(i, []).map((id, k) => {
          const joint = joints[id];
          const weight = shares[k];
          assert(joint && weight !== undefined && Number.isFinite(weight) && weight >= 0);
          return { joint, weight };
        });
        const sum = shares.reduce((total, weight) => total + weight, 0);
        // Four normalized byte weights may each have rounded by half a step.
        assert(Math.abs(sum - 1) <= 2 / 255, 'Invalid skin weight sum for ' + name);
        return {
          weightedTo: (pattern: RegExp) =>
            influences.some(({ joint, weight }) => weight > 0.5 && pattern.test(joint.node.name)),
          position: (out = new pc.Vec3()) => {
            const part = new pc.Vec3();
            out.set(0, 0, 0);
            for (const { joint, weight } of influences) {
              if (weight) out.add(joint.posed.transformPoint(rest, part).mulScalar(weight));
            }
            return out;
          },
        };
      });
    });
  };
  const pose = (clip: string, time: number, sneaking = false) => {
    rig.pose({ clip, time, legsWalk: false }, standing, sneaking);
    for (const joints of skins.values()) {
      for (const { node, inverse, posed } of joints) {
        posed.mul2(node.getWorldTransform(), inverse);
      }
    }
  };
  return { bone, nodes, pose, root, surface, tracks };
}

describe.skipIf(!existsSync(file))('painted Warrior', () => {
  let warrior: Awaited<ReturnType<typeof loadWarrior>>;
  beforeAll(async () => {
    warrior = await loadWarrior();
  });

  it('uses the existing armature and animation clips within the character rendering budget', () => {
    const { nodes, root, tracks } = warrior;
    expect(nodes.get('Warrior')?.getSkin()?.listJoints()).toHaveLength(41);
    expect(new Set(tracks.keys())).toEqual(clipsOf(look));
    const primitives = root.listMeshes().flatMap((mesh) => mesh.listPrimitives());
    const triangles = primitives.reduce(
      (total, part) => total + (part.getIndices()?.getCount() ?? 0) / 3,
      0,
    );
    expect(triangles).toBeGreaterThan(0);
    expect(triangles).toBeLessThanOrEqual(10_000);
    const maps = primitives.map((part) => {
      const material = part.getMaterial();
      const colour = material?.getBaseColorTexture();
      const normal = material?.getNormalTexture();
      const packed = material?.getMetallicRoughnessTexture();
      assert(colour && normal && packed, 'Each Warrior mesh needs three PBR maps');
      expect(material?.getOcclusionTexture()).toBe(packed);
      return [colour, normal, packed];
    });
    for (const map of maps) {
      for (const [i, texture] of map.entries()) {
        expect(texture).toBe(maps[0]?.[i]);
        const size = texture.getSize();
        assert(size, 'The Warrior texture must have a size');
        expect(Math.max(...size)).toBeLessThanOrEqual(1024);
      }
    }
  });

  it('animates the body, helmet and cape with running, guard and attack poses', () => {
    const { bone, pose, surface } = warrior;
    const { guard, idle, run } = look.clips;
    const body = surface('Warrior');
    const regions = [
      { name: 'helmet', vertices: surface('Knight_Helmet') },
      { name: 'cape', vertices: surface('Knight_Cape') },
      ...[
        /^(lowerarm|hand|wrist|handslot)\.l$/,
        /^(lowerarm|hand|wrist|handslot)\.r$/,
        /^(lowerleg|foot|toes)\.l$/,
        /^(lowerleg|foot|toes)\.r$/,
      ].map((pattern) => ({
        name: String(pattern),
        vertices: body.filter((vertex) => vertex.weightedTo(pattern)),
      })),
    ];
    pose(idle.clip, 0);
    const relativeToHips = (vertex: (typeof body)[number]) =>
      vertex.position().sub(bone('hips').getPosition());
    const samples = regions.map(({ name, vertices }) => {
      expect(vertices.length, name).toBeGreaterThan(0);
      const subset = vertices.filter(
        (_, i) => i % Math.max(1, Math.floor(vertices.length / 30)) === 0,
      );
      return {
        name,
        vertices: subset.map((vertex) => ({ vertex, idle: relativeToHips(vertex) })),
        motion: 0,
      };
    });
    const poses = [
      { clip: guard.clip, time: guard.to },
      ...[0.15, 0.65].map((phase) => ({ clip: run.clip, time: phase * run.seconds })),
      ...look.strikes.map(({ clip, contact }) => ({ clip, time: contact })),
    ];
    for (const { clip, time } of poses) {
      pose(clip, time);
      for (const part of samples) {
        for (const { vertex, idle: from } of part.vertices) {
          part.motion = Math.max(part.motion, relativeToHips(vertex).distance(from));
        }
      }
    }
    for (const { name, motion } of samples) {
      expect(motion, name).toBeGreaterThan(0.02);
    }
  });

  it('keeps the standing armor near the combat body and its soles near the ground', () => {
    const { pose, surface } = warrior;
    const { idle } = look.clips;
    const { height } = entry(CHARACTERS, look.id);
    pose(idle.clip, 0);
    const heights = [...surface('Warrior'), ...surface('Knight_Helmet')].map(
      (vertex) => vertex.position().y,
    );
    expect(Math.abs(Math.min(...heights)), 'ground to sole').toBeLessThan(0.01);
    expect(Math.abs(Math.max(...heights) - height), 'helmet to top of combat body').toBeLessThan(
      0.025,
    );
  });

  it('keeps the boot plates and greaves clear of the floor throughout the stride', () => {
    const { pose, surface, tracks } = warrior;
    const { run, sneak } = look.clips;
    const boots = surface('Warrior').filter((vertex) =>
      vertex.weightedTo(/^(lowerleg|foot|toes)\./),
    );
    for (const stride of [run, sneak]) {
      const track = tracks.get(stride.clip);
      assert(track);
      for (let frame = 0; frame < 128; frame++) {
        pose(stride.clip, (frame * track.duration) / 128, stride === sneak);
        const low = Math.min(...boots.map((vertex) => vertex.position().y));
        expect(low, stride.clip + ' at frame ' + String(frame)).toBeGreaterThan(-0.003);
        // The run has a flight phase. Crouching keeps a foot down.
        expect(low).toBeLessThan(stride === sneak ? 0.035 : 0.1);
      }
    }
  });

  it('keeps each hand near its own grip during combat', () => {
    const { bone, nodes, pose, surface } = warrior;
    const { weapon, second, shield, clips } = look;
    assert(second && shield);
    const body = surface('Warrior');
    const gear = [
      { item: weapon, slot: 'handslot.r', hand: /^(wrist|hand|handslot)\.r$/ },
      { item: second, slot: 'handslot.r', hand: /^(wrist|hand|handslot)\.r$/ },
      { item: shield, slot: 'handslot.l', hand: /^(wrist|hand|handslot)\.l$/ },
    ].map(({ item, slot, hand }) => {
      const node = bone(item.node);
      expect(node.parent).toBe(bone(slot));
      expect(nodes.get(node.name)?.getMesh()?.listPrimitives().length).toBeGreaterThan(0);
      node.setLocalScale(item.size, item.size, item.size);
      return { node, hand: body.filter((vertex) => vertex.weightedTo(hand)) };
    });
    for (const { clip, time } of [
      { clip: clips.guard.clip, time: clips.guard.to },
      ...look.strikes.flatMap(({ clip, drawn, contact, through, end }) =>
        [drawn, contact, through, end].map((time) => ({ clip, time })),
      ),
    ]) {
      pose(clip, time);
      for (const { node, hand } of gear) {
        const grip = node.getPosition();
        const distance = Math.min(...hand.map((vertex) => vertex.position().distance(grip)));
        // A gauntlet's mesh surrounds the point at the center of the grip.
        expect(distance, node.name + ' in ' + clip).toBeLessThan(0.07);
      }
    }
  });

  it('swaps the sword and axe and sends the shield to the back when holding a torch', () => {
    const { bone, pose } = warrior;
    const { weapon, second, shield, torch } = look;
    assert(second?.wielded && shield && torch?.shield, 'The Warrior needs his existing gear');
    const heldShield = bone(shield.node);
    const back = bone(torch.shield.bone);
    const showSword = vi.fn<(shown: boolean) => void>();
    const showAxe = vi.fn<(shown: boolean) => void>();
    const arm = createArms([], createSling(heldShield, back, torch.shield), [
      { wielded: weapon.wielded, show: showSword },
      { wielded: second.wielded, show: showAxe },
    ]);
    const guard = look.clips.guard;
    pose(guard.clip, guard.to);
    const handPosition = heldShield.getLocalPosition().clone();
    const handRotation = heldShield.getLocalRotation().clone();
    expect(showSword).toHaveBeenLastCalledWith(true);
    expect(showAxe).toHaveBeenLastCalledWith(false);
    arm({ skill: null, torch: true, wields: second.wielded });
    expect(showSword).toHaveBeenLastCalledWith(false);
    expect(showAxe).toHaveBeenLastCalledWith(true);
    expect(heldShield.parent).toBe(back);
    const shieldFromChest = back
      .getWorldTransform()
      .clone()
      .invert()
      .transformPoint(heldShield.getPosition());
    expect(shieldFromChest.z).toBeLessThan(0);
    arm({ skill: null, torch: false, wields: null });
    expect(showSword).toHaveBeenLastCalledWith(true);
    expect(showAxe).toHaveBeenLastCalledWith(false);
    expect(heldShield.parent).toBe(bone('handslot.l'));
    expect(heldShield.getLocalPosition()).toEqual(handPosition);
    expect(heldShield.getLocalRotation()).toEqual(handRotation);
  });
});
