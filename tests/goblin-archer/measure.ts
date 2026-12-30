import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import * as pc from 'playcanvas';
import { it } from 'vitest';

import { entry, LOOKS } from '../../apps/game/src/content';
import { createArcherBow } from '../../apps/game/src/render/characters/archer-bow';
import { paintedLook } from '../../apps/game/src/render/characters/painted-look';
import { clipsOf, createRig } from '../../apps/game/src/render/characters/rig';
import { skinOf } from '../../apps/game/src/render/characters/rings';
import { createIO } from '../../tools/assets/gltf.mjs';
import { buildBones, type Vector } from '../skeleton';

const stock = entry(LOOKS, 'goblin-archer');
const fitted = paintedLook(stock, true);
const output = resolve(import.meta.dirname, '../../reports/goblin-archer');
const gripNodes = ['Knife', 'Archer_Bow'] as const;
const standing = { stride: null, time: 0, twist: 0 };

async function load(model: string, assets: string, look: typeof stock) {
  const [{ entity, tracks }, document] = await Promise.all([
    buildBones(model, assets),
    (await createIO()).read(join(assets, 'characters', model + '.glb')),
  ]);
  const root = document.getRoot();
  const skin = root.listSkins()[0];
  const inverse = skin?.getInverseBindMatrices();
  assert(skin && inverse, 'Expected an Archer skin with inverse bind matrices');
  const rig = createRig(entity, look, tracks, () => []);
  entity.setLocalScale(look.scale, look.scale, look.scale);
  const nodeOf = (name: string) => {
    const node = entity.findByName(name);
    assert(node, 'Missing Archer node ' + name);
    return node;
  };
  const joints = skin.listJoints().map((joint, i) => ({
    node: nodeOf(joint.getName()),
    inverseBind: new pc.Mat4().set(inverse.getElement(i, [])),
    posed: new pc.Mat4(),
  }));
  const pose = (clip: string, time: number, crouched = false) => {
    rig.pose({ clip, time, legsWalk: false }, standing, crouched);
    for (const { node, inverseBind, posed } of joints) {
      posed.mul2(node.getWorldTransform(), inverseBind);
    }
  };
  return { entity, joints, nodeOf, pose, root, tracks };
}

function write(name: string, value: unknown) {
  mkdirSync(output, { recursive: true });
  writeFileSync(join(output, name), JSON.stringify(value));
}

async function samplePose() {
  const { joints, nodeOf, pose } = await load(stock.model, resolve(output, '../../assets'), stock);
  const { clip } = stock.clips.idle;
  pose(clip, 0);
  const matrices: Record<string, { pose?: number[]; world: number[] }> = {};
  for (const { node, posed } of joints) {
    matrices[node.name] = {
      pose: Array.from(posed.data),
      world: Array.from(node.getWorldTransform().data),
    };
  }
  for (const name of ['handslot.l', 'handslot.r', stock.weapon.node]) {
    matrices[name] = { world: Array.from(nodeOf(name).getWorldTransform().data) };
  }
  write('pose.json', { [clip]: matrices });
  write(
    'knife.json',
    stock.weapon.shapes.map((shape) => ({ what: shape.what, ...skinOf([shape], stock.palette) })),
  );
}

async function loadSurface(sampleFall: boolean) {
  const assets = sampleFall ? join(output, 'unadjusted') : join(output, 'runtime');
  const { entity, joints, nodeOf, pose, root, tracks } = await load(
    stock.id,
    assets,
    sampleFall ? stock : fitted,
  );
  const work = new pc.Vec3();
  const surface = (name: string) => {
    const mesh = root
      .listNodes()
      .find((node) => node.getName() === name)
      ?.getMesh();
    assert(mesh, 'Missing Archer mesh ' + name);
    return mesh.listPrimitives().flatMap((primitive) => {
      const positions = primitive.getAttribute('POSITION');
      const indices = primitive.getAttribute('JOINTS_0');
      const weights = primitive.getAttribute('WEIGHTS_0');
      assert(positions && indices && weights, 'Missing skinning attributes on ' + name);
      return Array.from({ length: positions.getCount() }, (_, i) => {
        const position = new pc.Vec3(...positions.getElement<Vector>(i, [0, 0, 0]));
        const shares = weights.getElement<number[]>(i, []);
        const ids = indices.getElement<number[]>(i, []);
        const strongest = ids[shares.indexOf(Math.max(...shares))];
        assert(strongest !== undefined);
        const bone = joints[strongest]?.node.name;
        assert(bone, 'Missing primary joint on ' + name);
        const influences = ids.flatMap((id, k) => {
          const joint = joints[id];
          const weight = shares[k];
          assert(joint && weight !== undefined);
          return weight > 0 ? [{ weight, matrix: joint.posed }] : [];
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
  };
  const body = surface('Archer');
  return {
    body,
    entity,
    root,
    quiver: surface('Archer_Quiver'),
    hood: surface('Archer_Hood'),
    nodeOf,
    pose,
    tracks,
  };
}

type Surface = Awaited<ReturnType<typeof loadSurface>>;
type Vertex = Surface['body'][number];
const lowest = (vertices: Vertex[]) =>
  vertices.reduce((minimum, vertex) => Math.min(minimum, vertex.point().y), Infinity);

function sampleFall({ body, quiver, hood, pose }: Surface) {
  const { clip, to } = stock.clips.death;
  const vertices = [...body, ...quiver, ...hood];
  const intervals = 192;
  const samples = Array.from({ length: intervals + 1 }, (_, i) => {
    const time = (i / intervals) * to;
    pose(clip, time);
    return [time, lowest(vertices)];
  });
  write('fall.json', samples);
}

function measure({ body, entity, root, quiver, hood, nodeOf, pose, tracks }: Surface) {
  const useBow = createArcherBow(entity, fitted);
  const bowParts = ['Archer_Bow', 'Archer_StringTop', 'Archer_StringBottom'].map((name) => {
    const node = nodeOf(name);
    const mesh = root
      .listNodes()
      .find((entry) => entry.getName() === name)
      ?.getMesh();
    assert(mesh, 'Missing Archer bow part ' + name);
    const points = mesh.listPrimitives().flatMap((part) => {
      const positions = part.getAttribute('POSITION');
      assert(positions, 'Missing Archer bow position data');
      return Array.from(
        { length: positions.getCount() },
        (_, i) => new pc.Vec3(...positions.getElement<Vector>(i, [0, 0, 0])),
      );
    });
    return { node, points };
  });
  const work = new pc.Vec3();
  const bowLow = () =>
    bowParts.reduce((low, { node, points }) => {
      const world = node.getWorldTransform();
      return points.reduce((min, point) => Math.min(min, world.transformPoint(point, work).y), low);
    }, Infinity);
  const shot = fitted.strikes.find(({ skill }) => skill === 'goblin-shot');
  assert(shot);
  const boots = body.filter(({ bone }) => /^(foot|toes|lowerleg)\./.test(bone));
  assert(boots.length, 'Missing the Archer boots');
  const grips = gripNodes.map((name, i) => {
    const side = i === 0 ? 'r' : 'l';
    const node = nodeOf(name);
    assert(node.parent?.name === 'handslot.' + side, 'Wrong parent for ' + name);
    const belongs = new RegExp('^(hand|wrist|handslot)\\.' + side + '$');
    const hand = body.filter(({ bone }) => belongs.test(bone));
    assert(hand.length, 'Missing the Archer hand for ' + name);
    return { node, hand };
  });
  for (const clip of clipsOf(fitted)) {
    const track = tracks.get(clip);
    assert(track, 'Missing ' + clip);
    let floor = Infinity;
    let quiverLow = Infinity;
    let lowestBow = Infinity;
    let height = -Infinity;
    let gap = 0;
    const frames = 96;
    for (let frame = 0; frame < frames; frame++) {
      const time = (track.duration * frame) / frames;
      pose(clip, time, clip === fitted.clips.sneak.clip);
      useBow(clip === shot.clip ? shot.skill : null, time);
      lowestBow = Math.min(lowestBow, bowLow());
      floor = Math.min(floor, lowest(boots));
      quiverLow = Math.min(quiverLow, lowest(quiver));
      height = hood.reduce((max, vertex) => Math.max(max, vertex.point().y), height);
      for (const { node, hand } of grips) {
        const position = node.getPosition();
        const distance = hand.reduce(
          (min, vertex) => Math.min(min, vertex.point().distance(position)),
          Infinity,
        );
        gap = Math.max(gap, distance);
      }
    }
    const mm = (value: number) => (value * 1000).toFixed(2);
    assert(floor > -0.003, clip + ' boots clip the floor by ' + mm(-floor) + ' mm');
    assert(lowestBow > -0.003, clip + ' bow clips the floor by ' + mm(-lowestBow) + ' mm');
    assert(gap < 0.07, clip + ' grip is ' + mm(gap) + ' mm from the hand');
    console.log(
      clip,
      'boot minimum',
      mm(floor),
      'bow minimum',
      mm(lowestBow),
      'quiver minimum',
      mm(quiverLow),
      'hood maximum',
      mm(height),
      'grip maximum',
      mm(gap),
    );
  }
}

it('samples the Archer rig and measures clearance and grip distances', async () => {
  if (process.env.SAMPLE_POSE === '1') {
    await samplePose();
  } else {
    const samplingFall = process.env.SAMPLE_FALL === '1';
    const surface = await loadSurface(samplingFall);
    if (samplingFall) sampleFall(surface);
    else measure(surface);
  }
});
