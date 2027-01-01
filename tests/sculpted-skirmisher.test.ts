import assert from 'node:assert/strict';
import { join } from 'node:path';

import * as pc from 'playcanvas';
import { beforeAll, describe, expect, it } from 'vitest';

import { CONTENT, entry, LOOKS } from '../apps/game/src/content';
import { createArms } from '../apps/game/src/render/characters/arms';
import { createRig } from '../apps/game/src/render/characters/rig';
import { createSling } from '../apps/game/src/render/characters/sling';
import { lookOf } from '../apps/game/src/scene/light-looks';
import { createIO } from '../tools/assets/gltf.mjs';
import { buildBones, type Vector } from './skeleton';

const look = entry(LOOKS, 'goblin-skirmisher');
const standing = { stride: null, time: 0, twist: 0 };

async function loadSkirmisher() {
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

const assets = join(import.meta.dirname, '../assets');

describe('skirmisher', () => {
  let skirmisher: Awaited<ReturnType<typeof loadSkirmisher>>;
  beforeAll(async () => {
    skirmisher = await loadSkirmisher();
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

  /** How he stands and goes with a torch in his hand: as he fights he has let it fall. */
  const carrying = () => {
    const { idle, sneak, walk, run, left, right } = look.clips;
    return [
      ...Array.from({ length: 8 }, (_, i) => ({
        clip: idle.clip,
        time: (i / 8) * idle.seconds,
        gait: standing,
      })),
      ...[sneak, walk, run, left, right].flatMap((stride) =>
        Array.from({ length: 8 }, (_, i) => {
          const time = (i / 8) * stride.seconds;
          return { clip: stride.clip, time, gait: { ...standing, stride, time } };
        }),
      ),
    ];
  };

  /** He is struck, or he shouts, and holds it still. */
  const within = (clip: string, from: number, to: number) =>
    Array.from({ length: 12 }, (_, i) => ({
      clip,
      time: from + ((to - from) * i) / 11,
      gait: standing,
    }));
  const flinching = () =>
    within(look.clips.flinch.clip, look.clips.flinch.from, look.clips.flinch.to);
  const shouting = () => {
    const shout = look.strikes.find(({ skill }) => skill === 'goblin-shout');
    assert(shout, 'The skirmisher shouts');
    return within(shout.clip, 0, shout.end);
  };
  /** A blow from behind before he lets go staggers him. */
  const reeling = () => within(look.clips.reel.clip, look.clips.reel.from, look.clips.reel.to);

  /** What is drawn of a torch in a hand, by how far it goes below and above its flame. */
  const torchPieces = () => {
    const source = entry(CONTENT['light-sources'], 'torch');
    const light = { source: 'torch', position: { x: 0, y: 1, z: 0 }, lit: true, carriedBy: 1 };
    const { pieces, tongues } = lookOf({ ...light, mount: 'hand', towards: null }, source, []);
    const [wood, rag] = pieces.map(({ at, size }) => ({
      bottom: at.y - size.y / 2,
      top: at.y + size.y / 2,
      radius: size.x / 2,
    }));
    assert(wood && rag && tongues[0], 'A torch is a stick, a rag and its flames');
    return { wood, rag, flame: tongues[0].width / 2 };
  };

  /**
   * How deep the stick and the rag of the torch in his hand go into him at a pose, in metres, and
   * where his hand and his head are to them.
   */
  const torchAt = () => {
    const { bone, posedVertex, region, rig, updateJoints, vertices } = skirmisher;
    const grip = look.torch;
    assert(grip, 'The skirmisher needs a grip for a torch');
    const fingers = region((name) => /^(hand|handslot)\.l$/.test(name));
    const inHand = new Set(region((name) => /^(wrist|hand|handslot)\.l$/.test(name)));
    const rest = vertices.filter((vertex) => !inHand.has(vertex));
    const head = region((name) => name === 'head');
    const { wood, rag, flame } = torchPieces();
    const measure = ({ clip, time, gait }: ReturnType<typeof carrying>[number]) => {
      rig.pose({ clip, time, legsWalk: false }, gait, false);
      updateJoints();
      const fist = bone(grip.bone)
        .getWorldTransform()
        .transformPoint(new pc.Vec3(grip.at.x, grip.at.y, grip.at.z));
      const middle = fingers
        .reduce((sum, vertex) => sum.add(posedVertex(vertex)), new pc.Vec3())
        .mulScalar(1 / fingers.length);
      const top = fist.y + grip.above;
      /** How far the body is inside a piece of this radius over the fist, between two heights. */
      const into = (radius: number, bottom: number, upTo: number): number =>
        rest.reduce((deepest, vertex) => {
          const at = posedVertex(vertex);
          const height = pc.math.clamp(at.y, bottom, upTo);
          const off = Math.hypot(at.x - fist.x, at.y - height, at.z - fist.z);
          return Math.max(deepest, radius - off);
        }, 0);
      const burns = new pc.Vec3(fist.x, top, fist.z);
      return {
        wood: into(wood.radius, Math.max(fist.y, top + wood.bottom), top + wood.top),
        rag: into(rag.radius, top + rag.bottom, top + rag.top),
        beside: Math.hypot(middle.x - fist.x, middle.z - fist.z),
        up: middle.y - top,
        off: Math.min(...head.map((vertex) => posedVertex(vertex).distance(burns))),
      };
    };
    return { measure, grip, wood, rag, flame };
  };

  it('holds a torch in its closed left hand, the flame off its head', () => {
    const { measure, grip, wood, rag, flame } = torchAt();
    // The stick goes through the fist, which holds it below the rag.
    expect(grip.above).toBeLessThanOrEqual(-wood.bottom);
    expect(grip.above).toBeGreaterThan(-rag.bottom);

    for (const pose of [...carrying(), ...flinching(), ...shouting()]) {
      const where = `${pose.clip} ${String(pose.time)}s`;
      const torch = measure(pose);
      // The stick is in the fist: its side passes within 2 cm of the middle of the hand, which is
      // at a height that the wood has.
      expect(torch.beside, where).toBeLessThan(wood.radius + 0.02);
      expect(torch.up, where).toBeGreaterThan(wood.bottom);
      expect(torch.up, where).toBeLessThan(wood.top);
      // His arm hangs, so the torch goes up against it. No grip in the fist keeps the broad rag
      // out of his forearm: these are the depths that docs/design/look.md states.
      expect(torch.wood, where).toBeLessThan(0.02);
      expect(torch.rag, where).toBeLessThan(0.038);
      expect(torch.off, where).toBeGreaterThan(flame);
    }
  });

  it('has its torch deeper in its arm while it reels, as docs/design/look.md states', () => {
    const { measure } = torchAt();
    for (const pose of reeling()) {
      const where = `${pose.clip} ${String(pose.time)}s`;
      const torch = measure(pose);
      expect(torch.wood, where).toBeLessThan(0.035);
      expect(torch.rag, where).toBeLessThan(0.061);
    }
  });

  it('carries its buckler on its back while it holds a torch, and on its arm without one', () => {
    const { assetNodes, bone, posedVertex, region, rig, updateJoints } = skirmisher;
    const { shield, torch } = look;
    assert(shield && torch?.shield, 'The skirmisher needs a place on its back for its buckler');
    const held = bone(shield.node);
    const back = bone(torch.shield.bone);
    const arm = createArms([], createSling(held, back, torch.shield));
    const points =
      assetNodes
        .get(shield.node)
        ?.getMesh()
        ?.listPrimitives()
        .flatMap((primitive) => {
          const positions = primitive.getAttribute('POSITION');
          assert(positions);
          return Array.from(
            { length: positions.getCount() },
            (_, i) => new pc.Vec3(...positions.getElement<Vector>(i, [0, 0, 0])),
          );
        }) ?? [];
    // It is a disc in its own x and y, whose face is along +z. This is the inner side of its rim.
    const radius = Math.max(...points.map(({ x, y }) => Math.hypot(x, y)));
    const inner = Math.min(
      ...points.filter(({ x, y }) => Math.hypot(x, y) > 0.85 * radius).map(({ z }) => z),
    );
    const trunk = region((name) => name === 'chest' || name === 'spine' || name === 'head');
    const onTheArm = { at: held.getLocalPosition().clone(), turn: held.getLocalRotation().clone() };

    arm({ skill: null, torch: true, wields: null });
    expect(held.parent).toBe(back);
    /** How far the nearest of his back and head is past the inner side of the rim, in metres. */
    const past = ({ clip, time, gait }: ReturnType<typeof carrying>[number]): number => {
      rig.pose({ clip, time, legsWalk: false }, gait, false);
      updateJoints();
      const into = held.getWorldTransform().clone().invert();
      let deepest = -Infinity;
      for (const vertex of trunk) {
        const at = into.transformPoint(posedVertex(vertex));
        if (Math.hypot(at.x, at.y) < radius) deepest = Math.max(deepest, at.z);
      }
      return (deepest - inner) * look.scale;
    };
    // Nothing of his back or head is through it, and it is not off his back.
    for (const pose of [...carrying(), ...flinching(), ...shouting()]) {
      const where = `${pose.clip} ${String(pose.time)}s`;
      const into = past(pose);
      expect(into, where).toBeLessThan(0);
      expect(into, where).toBeGreaterThan(-0.04);
    }
    // While he reels it is in him, as docs/design/look.md states.
    for (const pose of reeling()) {
      expect(past(pose), `${pose.clip} ${String(pose.time)}s`).toBeLessThan(0.07);
    }

    arm({ skill: null, torch: false, wields: null });
    expect(held.parent).toBe(bone('handslot.l'));
    expect(held.getLocalPosition()).toEqual(onTheArm.at);
    expect(held.getLocalRotation()).toEqual(onTheArm.turn);
  });
});
