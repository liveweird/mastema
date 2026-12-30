import assert from 'node:assert/strict';
import { join } from 'node:path';

import * as pc from 'playcanvas';
import { beforeEach, describe, expect, it } from 'vitest';

import { CHARACTERS, entry, LOOKS } from '../apps/game/src/content';
import { createArms } from '../apps/game/src/render/characters/arms';
import { createArcherBow } from '../apps/game/src/render/characters/archer-bow';
import { paintedLook } from '../apps/game/src/render/characters/painted-look';
import { clipsOf, createRig } from '../apps/game/src/render/characters/rig';
import { createSling } from '../apps/game/src/render/characters/sling';
import { createIO } from '../tools/assets/gltf.mjs';
import { buildBones, type Vector } from './skeleton';

const assets = join(import.meta.dirname, '../assets');
const file = join(assets, 'characters/goblin-archer.glb');
const stock = entry(LOOKS, 'goblin-archer');
const look = paintedLook(stock, true);

async function loadArcher() {
  const [{ entity, tracks }, document] = await Promise.all([
    buildBones(look.id, assets),
    (await createIO()).read(file),
  ]);
  const root = document.getRoot();
  const nodes = new Map(root.listNodes().map((node) => [node.getName(), node]));
  const bone = (name: string) => {
    const node = entity.findByName(name);
    assert(node, 'Expected a Archer node named ' + name);
    return node;
  };
  entity.setLocalScale(look.scale, look.scale, look.scale);
  const rig = createRig(entity, look, tracks, () => []);
  const skins = new Map(
    root.listSkins().map((skin) => {
      const inverse = skin.getInverseBindMatrices();
      assert(inverse, 'Expected Archer inverse bind matrices');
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
    assert(mesh && joints, 'Expected skinned Archer mesh ' + name);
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
        const total = influences.reduce((sum, { weight }) => sum + weight, 0);
        assert(Math.abs(total - 1) <= 2 / 255, 'Invalid skin weight sum for ' + name);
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
  const rigidPoints = (name: string) => {
    const mesh = nodes.get(name)?.getMesh();
    assert(mesh, 'Expected Archer bow mesh ' + name);
    return mesh.listPrimitives().flatMap((part) => {
      const positions = part.getAttribute('POSITION');
      assert(positions, 'Expected vertex positions for ' + name);
      return Array.from(
        { length: positions.getCount() },
        (_, i) => new pc.Vec3(...positions.getElement<Vector>(i, [0, 0, 0])),
      );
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
  return { entity, bone, nodes, pose, rigidPoints, root, surface, tracks };
}

const skinned = ['Archer', 'Archer_Hood', 'Archer_Quiver'];

it('takes the place of the shapes, and keeps the clips', () => {
  expect(paintedLook(stock, false)).toBe(stock);
  expect(stock.attached.length).toBeGreaterThan(0);
  expect(stock.weapon.shapes.length).toBeGreaterThan(0);
  expect(look.model).toBe(stock.model);
  expect(look.attached).toEqual([]);
  // They tell in the dark where it is, as those of the skirmisher do.
  expect(look.eyes).toMatchObject({ colour: stock.eyes?.colour });
  expect(look.weapon).toMatchObject({ node: 'Knife', size: 1, shapes: [] });
  expect(look.shield).toMatchObject({ node: 'Archer_Bow', size: 1, shapes: [] });
  expect(look.gear).toEqual(['Archer_StringTop', 'Archer_StringBottom']);
  expect(clipsOf(look)).toEqual(clipsOf(stock));
});

describe('painted goblin archer', () => {
  let archer: Awaited<ReturnType<typeof loadArcher>>;
  beforeEach(async () => {
    archer = await loadArcher();
  });

  it('uses the stock clips and weighted body, hood and quiver with packed PBR materials', () => {
    const { nodes, root, surface, tracks } = archer;
    expect(new Set(tracks.keys())).toEqual(clipsOf(stock));
    const jointCount = 41;
    for (const name of skinned) {
      const skin = nodes.get(name)?.getSkin();
      expect(skin?.listJoints()).toHaveLength(jointCount);
      expect(skin?.getInverseBindMatrices()?.getCount()).toBe(jointCount);
      expect(surface(name).length).toBeGreaterThan(0);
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
      assert(colour && normal && packed, 'Each Archer mesh needs three PBR maps');
      expect(material?.getOcclusionTexture()).toBe(packed);
      for (const texture of [colour, normal, packed]) {
        const size = texture.getSize();
        assert(size, 'The Archer texture must have a size');
        expect(Math.max(...size)).toBeLessThanOrEqual(1024);
      }
    }
  });

  it('stands at combat height and stays above the floor during movement, strikes and death', () => {
    const { pose, surface } = archer;
    const body = surface('Archer');
    const dressed = [...body, ...surface('Archer_Hood'), ...surface('Archer_Quiver')];
    const feet = body.filter((vertex) => vertex.weightedTo(/^(lowerleg|foot|toes)\./));
    expect(feet.length).toBeGreaterThan(0);
    const { idle, sneak, walk, run, left, right, death } = look.clips;
    pose(idle.clip, 0);
    const heights = dressed.map((vertex) => vertex.position().y);
    const { height } = entry(CHARACTERS, look.id);
    expect(Math.abs(Math.min(...heights)), 'ground to sole').toBeLessThan(0.01);
    expect(Math.abs(Math.max(...heights) - height), 'head to top of combat body').toBeLessThan(
      0.05,
    );

    const point = new pc.Vec3();
    const check = (
      clip: string,
      from: number,
      to: number,
      vertices: typeof body,
      sneak = false,
    ) => {
      for (let frame = 0; frame <= 64; frame++) {
        const time = from + (frame * (to - from)) / 64;
        pose(clip, time, sneak);
        let low = Infinity;
        for (const vertex of vertices) low = Math.min(low, vertex.position(point).y);
        expect(low, `${clip} at ${time.toFixed(3)}s`).toBeGreaterThan(-0.003);
      }
    };
    for (const moving of [sneak, walk, run, left, right]) {
      check(moving.clip, 0, moving.seconds, feet, moving === sneak);
    }
    for (const strike of look.strikes) check(strike.clip, strike.drawn, strike.end, feet);
    check(death.clip, death.from, death.to, dressed);
  });

  it('keeps the fitted bow and its cords clear of the floor while moving and shooting', () => {
    const { entity, bone, pose, rigidPoints } = archer;
    const draw = createArcherBow(entity, look);
    const parts = ['Archer_Bow', 'Archer_StringTop', 'Archer_StringBottom'].map((name) => ({
      node: bone(name),
      points: rigidPoints(name),
    }));
    const { idle, sneak, walk, run, left, right } = look.clips;
    const shot = look.strikes.find(({ skill }) => skill === 'goblin-shot');
    assert(shot);
    const point = new pc.Vec3();
    const check = (clip: string, end: number, skill: string | null, crouched = false) => {
      for (let frame = 0; frame <= 64; frame++) {
        const time = (frame * end) / 64;
        pose(clip, time, crouched);
        draw(skill, time);
        for (const { node, points } of parts) {
          const world = node.getWorldTransform();
          const low = points.reduce(
            (min, datum) => Math.min(min, world.transformPoint(datum, point).y),
            Infinity,
          );
          expect(low, `${node.name} in ${clip} at ${time.toFixed(3)}s`).toBeGreaterThan(-0.003);
        }
      }
    };
    for (const move of [idle, sneak, walk, run, left, right]) {
      check(move.clip, move.seconds, null, move === sneak);
    }
    check(shot.clip, shot.end, shot.skill);
    check(look.clips.death.clip, look.clips.death.to, null);
    draw(null, 0);
  });

  it('draws the bowstring to the right hand and returns the knife to the hips after stabbing', () => {
    const { bone, nodes, pose, surface } = archer;
    const { weapon, shield } = look;
    assert(weapon.only && shield, 'Expected Archer gear');
    const left = bone('handslot.l');
    const right = bone('handslot.r');
    const bow = bone(shield.node);
    const knife = bone(weapon.node);
    const belt = bone(weapon.only.stowed.bone);
    expect(belt.name).toBe('hips');
    expect(bow.parent).toBe(left);
    expect(knife.parent).toBe(right);
    const top = bone('Archer_StringTop');
    const bottom = bone('Archer_StringBottom');
    for (const held of [bow, knife, top, bottom]) {
      expect(nodes.get(held.name)?.getMesh()?.listPrimitives().length).toBeGreaterThan(0);
      expect(nodes.get(held.name)?.getSkin()).toBeNull();
    }
    for (const cord of [top, bottom]) expect(cord.parent).toBe(bow);

    const knifePosition = knife.getLocalPosition().clone();
    const knifeRotation = knife.getLocalRotation().clone();
    const arm = createArms(
      [{ only: weapon.only, stow: createSling(knife, belt, weapon.only.stowed) }],
      undefined,
    );
    const draw = createArcherBow(archer.entity, look);
    const use = (skill: string | null, time = 0) => {
      arm({ skill, torch: false, wields: null });
      draw(skill, time);
      expect(bow.parent).toBe(left);
    };
    const tip = (cord: pc.GraphNode) => cord.getWorldTransform().transformPoint(pc.Vec3.UP);
    const rest = top.getLocalTransform().transformPoint(pc.Vec3.UP);
    const expectReleased = () => {
      const centre = bow.getWorldTransform().transformPoint(rest);
      for (const cord of [top, bottom]) expect(tip(cord).distance(centre)).toBeLessThan(0.001);
    };
    const shot = look.strikes.find(({ skill }) => skill === 'goblin-shot');
    const stab = look.strikes.find(({ skill }) => skill === 'goblin-stab');
    assert(shot && stab, 'Expected Archer shot and stab');
    const point = new pc.Vec3();
    const body = surface('Archer');
    const expectGrip = (item: pc.GraphNode, side: 'l' | 'r') => {
      const belongs = new RegExp(`^(wrist|hand|handslot)\\.${side}$`);
      const hand = body.filter((vertex) => vertex.weightedTo(belongs));
      const at = item.getPosition();
      const gap = hand.reduce(
        (nearest, vertex) => Math.min(nearest, vertex.position(point).distance(at)),
        Infinity,
      );
      expect(gap, item.name + ' grip to hand').toBeLessThan(0.065);
    };

    use(null);
    expect(knife.parent).toBe(belt);
    expectReleased();
    pose(shot.clip, shot.drawn);
    use(shot.skill, shot.drawn);
    expect(knife.parent).toBe(belt);
    expectGrip(bow, 'l');
    // Keep the drawn string near the cheek, with the bow ahead of the drawing hand.
    const string = right.getPosition();
    const grip = left.getPosition();
    expect(grip.z - string.z).toBeGreaterThan(0.25);
    expect(Math.abs(grip.x - string.x)).toBeLessThan(0.1);
    expect(Math.abs(grip.y - string.y)).toBeLessThan(0.1);
    expect(Math.abs(bone('head').getPosition().y - string.y)).toBeLessThan(0.12);
    for (const cord of [top, bottom]) {
      expect(tip(cord).distance(right.getPosition())).toBeLessThan(0.005);
    }
    pose(shot.clip, shot.contact);
    use(shot.skill, shot.contact);
    expectReleased();

    // Interrupt a draw with a knife strike. The string and knife should each return to their rest.
    pose(shot.clip, shot.drawn);
    use(shot.skill, shot.drawn);
    pose(stab.clip, stab.contact);
    use(stab.skill, stab.contact);
    expectReleased();
    expect(knife.parent).toBe(right);
    expect(knife.getLocalPosition()).toEqual(knifePosition);
    expect(knife.getLocalRotation()).toEqual(knifeRotation);
    expectGrip(knife, 'r');
    use(null);
    expect(knife.parent).toBe(belt);
  });
});
