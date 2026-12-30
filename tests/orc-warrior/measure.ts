import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import * as pc from 'playcanvas';
import { it } from 'vitest';

import { entry, LOOKS } from '../../apps/game/src/content';
import { paintedLook } from '../../apps/game/src/render/characters/painted-look';
import { clipsOf, createRig } from '../../apps/game/src/render/characters/rig';
import { createIO } from '../../tools/assets/gltf.mjs';
import { buildBones, type Vector } from '../skeleton';

const stock = entry(LOOKS, 'orc-warrior');
const output = resolve(import.meta.dirname, '../../reports/orc-warrior');
const gripNodes = ['1H_Axe', 'Barbarian_Round_Shield'] as const;
const standing = { stride: null, time: 0, twist: 0 };

async function load(model: string, assets: string, look: typeof stock) {
  const [{ entity, tracks }, document] = await Promise.all([
    buildBones(model, assets),
    (await createIO()).read(join(assets, 'characters', model + '.glb')),
  ]);
  const root = document.getRoot();
  const skin = root.listSkins()[0];
  const inverse = skin?.getInverseBindMatrices();
  assert(skin && inverse, 'Expected Orc Warrior inverse bind matrices');
  const rig = createRig(entity, look, tracks, () => []);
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
  const pose = (clip: string, time: number, crouched = false) => {
    rig.pose({ clip, time, legsWalk: false }, standing, crouched);
    for (const { node, inverseBind, posed } of joints) {
      posed.mul2(node.getWorldTransform(), inverseBind);
    }
  };
  return { joints, nodeOf, pose, root, tracks };
}

function write(name: string, value: unknown) {
  mkdirSync(output, { recursive: true });
  writeFileSync(join(output, name), JSON.stringify(value));
}

async function samplePose() {
  const { joints, nodeOf, pose } = await load(
    stock.model,
    resolve(output, '../../tools/assets/stock'),
    stock,
  );
  const { clip } = stock.clips.idle;
  pose(clip, 0);
  const matrices: Record<string, { pose?: number[]; world: number[] }> = {};
  for (const { node, posed } of joints) {
    matrices[node.name] = {
      pose: Array.from(posed.data),
      world: Array.from(node.getWorldTransform().data),
    };
  }
  for (const name of ['handslot.l', 'handslot.r', ...gripNodes]) {
    matrices[name] = { world: Array.from(nodeOf(name).getWorldTransform().data) };
  }
  write('pose.json', { [clip]: matrices });
}

async function loadSurface(sampleFall: boolean) {
  const assets = join(output, sampleFall ? 'unadjusted' : 'runtime');
  const look = paintedLook(stock, true);
  const { joints, nodeOf, pose, root, tracks } = await load(stock.id, assets, look);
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
      assert(Math.abs(total - 1) < 0.01, 'Invalid skin weights at vertex ' + String(i));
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
        bind,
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
        return hand.reduce((min, vertex) => Math.min(min, vertex.point().distance(grip)), Infinity);
      },
    };
  });
  return { body, held, look, pose, tracks };
}

type Surface = Awaited<ReturnType<typeof loadSurface>>;
type Vertex = Surface['body'][number];
const lowest = (vertices: Vertex[]) =>
  vertices.reduce((minimum, vertex) => Math.min(minimum, vertex.point().y), Infinity);

function sampleFall({ body, held, look, pose }: Surface) {
  const { clip, to } = look.clips.death;
  const intervals = 192;
  const samples = Array.from({ length: intervals + 1 }, (_, i) => {
    const time = (i / intervals) * to;
    pose(clip, time);
    return [time, Math.min(lowest(body), ...held.map((item) => item.low()))];
  });
  write('fall.json', samples);
}

function measure({ body, held, look, pose, tracks }: Surface) {
  const boots = body.filter(({ bone }) => /^(foot|toes|lowerleg)\./.test(bone));
  assert(boots.length, 'Missing Orc Warrior boots');
  const failures: string[] = [];
  const mm = (value: number) => (value * 1000).toFixed(2);
  for (const clip of clipsOf(look)) {
    const track = tracks.get(clip);
    assert(track, 'Missing ' + clip);
    const fallen = clip === look.clips.death.clip;
    const duration = fallen ? look.clips.death.to : track.duration;
    let floor = Infinity;
    let gap = 0;
    let offender: Vertex | undefined;
    let frameTime = 0;
    const clearance = held.map(() => Infinity);
    const frames = 96;
    for (let frame = 0; frame <= frames; frame++) {
      const time = (duration * frame) / frames;
      pose(clip, time, clip === look.clips.sneak.clip);
      for (const vertex of boots) {
        const y = vertex.point().y;
        if (y < floor) {
          floor = y;
          offender = vertex;
          frameTime = time;
        }
      }
      for (const [i, item] of held.entries()) {
        clearance[i] = Math.min(clearance[i] ?? Infinity, item.low());
        gap = Math.max(gap, item.gap());
      }
      if (fallen && lowest(body) < -0.003) {
        failures.push(clip + ' body passes into the floor at ' + time.toFixed(3) + ' s');
      }
    }
    const worstBoot = offender ? [offender.bone, ...offender.bind.map((x) => x.toFixed(5))] : [];
    console.log({
      clip,
      at: frameTime.toFixed(4),
      bootsMm: mm(floor),
      worstBoot,
      axeMm: mm(clearance[0] ?? Infinity),
      shieldMm: mm(clearance[1] ?? Infinity),
      gripGapMm: mm(gap),
    });
    if (floor <= -0.003) failures.push(clip + ' boots clip the floor by ' + mm(-floor) + ' mm');
    if (gap >= 0.07) failures.push(clip + ' grip is ' + mm(gap) + ' mm from the hand');
    // Keep both weapons above the floor even during the sneak and fall.
    if (Math.min(...clearance) <= -0.003) {
      failures.push(clip + ' gear clips the floor by ' + mm(-Math.min(...clearance)) + ' mm');
    }
  }
  assert.deepEqual(failures, []);
}

it('samples the Orc Warrior rig and checks clearance and grip distances', async () => {
  if (process.env.SAMPLE_POSE === '1') {
    await samplePose();
  } else {
    const samplingFall = process.env.SAMPLE_FALL === '1';
    const surface = await loadSurface(samplingFall);
    if (samplingFall) sampleFall(surface);
    else measure(surface);
  }
});
