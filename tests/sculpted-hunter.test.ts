import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

import * as pc from 'playcanvas';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { CHARACTERS, entry, LOOKS } from '../apps/game/src/content';
import { createArms } from '../apps/game/src/render/characters/arms';
import { createHunterBow } from '../apps/game/src/render/characters/hunter-bow';
import { paintedLook } from '../apps/game/src/render/characters/painted-look';
import { clipsOf, createRig } from '../apps/game/src/render/characters/rig';
import { createSling } from '../apps/game/src/render/characters/sling';
import { createIO } from '../tools/assets/gltf.mjs';
import { buildBones, type Vector } from './skeleton';

const assets = join(import.meta.dirname, '../tools/assets/local/runtime');
const file = join(assets, 'characters/hunter.glb');
const stock = entry(LOOKS, 'hunter');
const look = paintedLook(stock, true);

async function loadHunter() {
  const [{ entity, tracks }, document] = await Promise.all([
    buildBones('hunter', assets),
    (await createIO()).read(file),
  ]);
  const root = document.getRoot();
  const nodes = new Map(root.listNodes().map((node) => [node.getName(), node]));
  const bone = (name: string) => {
    const node = entity.findByName(name);
    assert(node, 'Expected a Hunter node named ' + name);
    return node;
  };
  entity.setLocalScale(look.scale, look.scale, look.scale);
  const rig = createRig(entity, look, tracks);
  const skins = new Map(
    root.listSkins().map((skin) => {
      const inverse = skin.getInverseBindMatrices();
      assert(inverse, 'Expected Hunter inverse bind matrices');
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
    assert(mesh && joints, 'Expected skinned Hunter mesh ' + name);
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
  const pose = (clip: string, time: number, sneaking = false) => {
    rig.pose({ clip, time, legsWalk: false }, { stride: null, time: 0, twist: 0 }, sneaking);
    for (const joints of skins.values()) {
      for (const { node, inverse, posed } of joints) {
        posed.mul2(node.getWorldTransform(), inverse);
      }
    }
  };
  return { entity, bone, nodes, pose, root, surface, tracks };
}

const skinned = ['Hunter', 'Hunter_Capelet', 'Hunter_Quiver', 'Hunter_Sheathed'];

it('keeps the original Hunter equipment and pose selection available without the sculpt', () => {
  expect(paintedLook(stock, false)).toBe(stock);
  expect(stock.attached.length).toBeGreaterThan(0);
  expect(stock.weapon.shapes.length).toBeGreaterThan(0);
  expect(stock.shield?.shapes.length).toBeGreaterThan(0);
  expect(look.attached).toEqual([]);
  expect(look.weapon).toMatchObject({ node: '1H_Sword', size: 1, shapes: [] });
  expect(look.shield).toMatchObject({ node: '1H_Sword_Offhand', size: 1, shapes: [] });
  expect(look.second).toBe(stock.second);
  expect(clipsOf(look)).toEqual(clipsOf(stock));
});

describe.skipIf(!existsSync(file))('painted Hunter', () => {
  let hunter: Awaited<ReturnType<typeof loadHunter>>;
  beforeAll(async () => {
    hunter = await loadHunter();
  });

  it('delivers the body, capelet and quiver with weights on the stock armature', () => {
    const { nodes, root, surface, tracks } = hunter;
    expect(new Set(tracks.keys())).toEqual(clipsOf(stock));
    for (const name of skinned) {
      const skin = nodes.get(name)?.getSkin();
      expect(skin?.listJoints()).toHaveLength(41);
      expect(skin?.getInverseBindMatrices()?.getCount()).toBe(41);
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
      assert(colour && normal && packed, 'Each Hunter mesh needs three PBR maps');
      expect(material?.getOcclusionTexture()).toBe(packed);
      for (const texture of [colour, normal, packed]) {
        const size = texture.getSize();
        assert(size, 'The Hunter texture must have a size');
        expect(Math.max(...size)).toBeLessThanOrEqual(1024);
      }
    }
  });

  it('stands near its combat height and clears the floor through motion and ranged combat', () => {
    const { pose, surface } = hunter;
    const body = surface('Hunter');
    const boots = body.filter((vertex) => vertex.weightedTo(/^(lowerleg|foot|toes)\./));
    expect(boots.length).toBeGreaterThan(0);
    const { idle, run, sneak, walk, left, right, throw: thrown } = look.clips;
    pose(idle.clip, 0);
    const heights = body.map((vertex) => vertex.position().y);
    const { height } = entry(CHARACTERS, look.id);
    expect(Math.abs(Math.min(...heights)), 'ground to sole').toBeLessThan(0.01);
    expect(Math.abs(Math.max(...heights) - height), 'head to top of combat body').toBeLessThan(
      0.045,
    );

    const point = new pc.Vec3();
    const check = (clip: string, from: number, to: number, crouched = false) => {
      for (let frame = 0; frame <= 64; frame++) {
        const time = from + (frame * (to - from)) / 64;
        pose(clip, time, crouched);
        let low = Infinity;
        for (const vertex of boots) low = Math.min(low, vertex.position(point).y);
        expect(low, `${clip} at ${time.toFixed(3)}s`).toBeGreaterThan(-0.003);
      }
    };
    for (const moving of [sneak, walk, run, left, right]) {
      check(moving.clip, 0, moving.seconds, moving === sneak);
    }
    assert(thrown, 'Expected a torch throw');
    check(thrown.clip, thrown.from, thrown.to);
    for (const { skill, clip, drawn, end, recovery } of look.strikes) {
      if (['quick-shot', 'aimed-shot', 'crippling-bolt', 'knife'].includes(skill)) {
        check(clip, drawn, end);
        if (recovery) check(recovery.clip, recovery.from, recovery.to);
      }
    }
  });

  it('arms the fitted bow and knife and borrows the stock crossbow on its hand socket', async () => {
    const { bone, nodes, pose, surface } = hunter;
    const { weapon, shield, second, torch } = look;
    assert(weapon.only && shield && second?.only && torch?.shield, 'Expected all Hunter gear');

    const left = bone('handslot.l');
    const right = bone('handslot.r');
    const bow = bone(shield.node);
    const knife = bone(weapon.node);
    const sheathed = bone('Hunter_Sheathed');
    const bowBack = bone(torch.shield.bone);
    const knifeBelt = bone(weapon.only.stowed.bone);
    const crossbowBack = bone(second.only.stowed.bone);
    for (const [held, slot] of [
      [bow, left],
      [knife, right],
    ]) {
      assert(held && slot);
      expect(held.parent).toBe(slot);
      expect(nodes.get(held.name)?.getMesh()?.listPrimitives().length).toBeGreaterThan(0);
      expect(nodes.get(held.name)?.getSkin()).toBeNull();
    }
    expect(nodes.get(second.node)?.getMesh() ?? null).toBeNull();

    const io = await createIO();
    const borrowed = await io.read(
      join(import.meta.dirname, '../assets/characters', second.model + '.glb'),
    );
    const stockCrossbow = borrowed
      .getRoot()
      .listNodes()
      .find((node) => node.getName() === second.node);
    const crossbowMesh = stockCrossbow?.getMesh();
    assert(crossbowMesh, 'The stock Rogue needs a renderable crossbow');
    const equipped = [...hunter.root.listMeshes(), crossbowMesh]
      .flatMap((mesh) => mesh.listPrimitives())
      .reduce((sum, part) => sum + (part.getIndices()?.getCount() ?? 0) / 3, 0);
    expect(equipped).toBeLessThanOrEqual(10_000);
    const { entity: stockRig } = await buildBones(second.model);
    const crossbow = stockRig.findByName(second.node);
    assert(crossbow?.parent);
    expect(crossbow.parent.name).toBe(right.name);
    crossbow.reparent(right);
    crossbow.setLocalScale(second.size, second.size, second.size);

    const poseOf = (item: pc.GraphNode) => ({
      at: item.getLocalPosition().clone(),
      turn: item.getLocalRotation().clone(),
    });
    const grip = [bow, knife, crossbow].map(poseOf);
    const expectGrip = (item: pc.GraphNode, index: number) => {
      expect(item.getLocalPosition()).toEqual(grip[index]?.at);
      expect(item.getLocalRotation()).toEqual(grip[index]?.turn);
    };
    // Detached test entities have no enabled scene ancestor. Check the visibility
    // requested of each mesh, independent of the inactive scene.
    const showKnife = vi.spyOn(knife, 'enabled', 'set');
    const showSheath = vi.spyOn(sheathed, 'enabled', 'set');
    const arm = createArms(
      [
        { only: weapon.only, stow: createSling(knife, knifeBelt, weapon.only.stowed, sheathed) },
        { only: second.only, stow: createSling(crossbow, crossbowBack, second.only.stowed) },
      ],
      createSling(bow, bowBack, torch.shield),
    );
    const draw = createHunterBow(hunter.entity, look);
    const top = bone('Hunter_StringTop');
    const bottom = bone('Hunter_StringBottom');
    const tip = (cord: pc.GraphNode) => cord.getWorldTransform().transformPoint(pc.Vec3.UP);
    const rest = top.getLocalTransform().transformPoint(pc.Vec3.UP);
    const expectReleased = () => {
      const centre = bow.getWorldTransform().transformPoint(rest);
      for (const cord of [top, bottom]) expect(tip(cord).distance(centre)).toBeLessThan(0.001);
    };
    const use = (skill: string | null, torch = false, time = 0) => {
      arm({ skill, torch, wields: null });
      draw(skill, time);
      expect(showKnife).toHaveBeenLastCalledWith(skill === 'knife');
      expect(showSheath).toHaveBeenLastCalledWith(skill !== 'knife');
    };
    const body = surface('Hunter');
    const leftHand = body.filter((point) => point.weightedTo(/^(wrist|hand|handslot)\.l$/));
    const rightHand = body.filter((point) => point.weightedTo(/^(wrist|hand|handslot)\.r$/));
    expect(leftHand.length).toBeGreaterThan(0);
    expect(rightHand.length).toBeGreaterThan(0);
    const point = new pc.Vec3();
    const expectNearHand = (item: pc.GraphNode, hand: typeof body) => {
      const at = item.getPosition();
      const distance = Math.min(...hand.map((vertex) => vertex.position(point).distance(at)));
      expect(distance, item.name + ' grip to hand').toBeLessThan(0.075);
    };

    for (const skill of ['quick-shot', 'aimed-shot', 'crippling-bolt', 'knife']) {
      const strike = look.strikes.find((move) => move.skill === skill);
      assert(strike, 'Expected Hunter strike ' + skill);
      pose(strike.clip, strike.contact);
      use(skill, false, strike.contact);
      expectReleased();
      if (skill === 'crippling-bolt') {
        expect(bow.parent).toBe(bowBack);
        expect(knife.parent).toBe(knifeBelt);
        expect(crossbow.parent).toBe(right);
        expectGrip(crossbow, 2);
        expectNearHand(crossbow, rightHand);
        assert(strike.recovery);
        pose(strike.recovery.clip, strike.recovery.to / 2);
        expect(crossbow.parent).toBe(right);
        expectNearHand(crossbow, rightHand);
      } else if (skill === 'knife') {
        expect(bow.parent).toBe(bowBack);
        expect(knife.parent).toBe(right);
        expect(crossbow.parent).toBe(crossbowBack);
        expectGrip(knife, 1);
        expectNearHand(knife, rightHand);
      } else {
        expect(bow.parent).toBe(left);
        expect(knife.parent).toBe(knifeBelt);
        expect(crossbow.parent).toBe(crossbowBack);
        expectNearHand(bow, leftHand);
        pose(strike.clip, strike.drawn);
        use(skill, false, strike.drawn);
        for (const cord of [top, bottom]) {
          expect(tip(cord).distance(right.getPosition())).toBeLessThan(0.005);
        }
        expect(top.getPosition().y - bottom.getPosition().y).toBeGreaterThan(0.7);
        pose(strike.clip, strike.contact);
        use(skill, false, strike.contact);
        expectReleased();
        // Interrupt a second draw so the next weapon has to reset the cord.
        pose(strike.clip, strike.drawn);
        use(skill, false, strike.drawn);
      }
    }

    use('quick-shot', false, 0.3);
    use(null, true);
    expectReleased();
    expect(bow.parent).toBe(bowBack);
    expect(bow.getLocalPosition().z).toBeLessThan(0);
    expect(knife.parent).toBe(knifeBelt);
    expect(crossbow.parent).toBe(crossbowBack);
    use(null);
    expect(bow.parent).toBe(left);
    expectGrip(bow, 0);
  });
});
