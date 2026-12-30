import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import * as pc from 'playcanvas';
import { it } from 'vitest';

import { entry, LOOKS } from '../../apps/game/src/content';
import { paintedLook } from '../../apps/game/src/render/characters/painted-look';
import { clipsOf, createRig } from '../../apps/game/src/render/characters/rig';
import type { Gait } from '../../apps/game/src/render/characters/gait';
import { createIO } from '../../tools/assets/gltf.mjs';
import { buildBones, type Vector } from '../skeleton';

const stock = entry(LOOKS, 'orc-brute');
const output = resolve(import.meta.dirname, '../../reports/orc-brute');
const axeName = '2H_Axe';
const sides = ['r', 'l'] as const;
const standing: Gait = { stride: null, time: 0, twist: 0 };

async function load(model: string, assets: string, look: typeof stock) {
  const [{ entity, tracks }, document] = await Promise.all([
    buildBones(model, assets),
    (await createIO()).read(join(assets, 'characters', model + '.glb')),
  ]);
  const root = document.getRoot();
  const skin = root.listSkins()[0];
  const inverse = skin?.getInverseBindMatrices();
  assert(skin && inverse, 'Expected Orc Brute inverse bind matrices');
  // Select the fitted two-handed guard on the bare skeleton before the mesh exists.
  if (process.env.SAMPLE_POSE === '1') entity.addChild(new pc.GraphNode('Orc_Brute'));
  const rig = createRig(entity, look, tracks, () => []);
  entity.setLocalScale(look.scale, look.scale, look.scale);
  const nodeOf = (name: string) => {
    const node = entity.findByName(name);
    assert(node, 'Missing Orc Brute node ' + name);
    return node;
  };
  const joints = skin.listJoints().map((joint, i) => ({
    node: nodeOf(joint.getName()),
    inverseBind: new pc.Mat4().set(inverse.getElement(i, [])),
    posed: new pc.Mat4(),
  }));
  const pose = (
    clip: string,
    time: number,
    crouched = false,
    gait = standing,
    legsWalk = false,
  ) => {
    rig.pose({ clip, time, legsWalk }, gait, crouched);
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
    paintedLook(stock, true),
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
  for (const name of ['handslot.l', 'handslot.r', axeName]) {
    matrices[name] = { world: Array.from(nodeOf(name).getWorldTransform().data) };
  }
  write('reference.json', { [clip]: matrices });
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
    assert(mesh, 'Missing Orc Brute mesh ' + name);
    return mesh.listPrimitives();
  };
  const body = partsOf('Orc_Brute').flatMap((primitive) => {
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
  const axe = nodeOf(axeName);
  assert.equal(
    axe.parent?.name,
    'handslot.r',
    'The greataxe must move rigidly with the right hand',
  );
  const points = partsOf(axeName).flatMap((primitive) => {
    const positions = primitive.getAttribute('POSITION');
    assert(positions, 'Missing greataxe positions');
    assert(!primitive.getAttribute('JOINTS_0'), 'The greataxe should be rigid');
    return Array.from(
      { length: positions.getCount() },
      (_, j) => new pc.Vec3(...positions.getElement<Vector>(j, [0, 0, 0])),
    );
  });
  const grips = sides.map((side) => {
    const hand = body.filter(({ bone }) => bone === 'hand.' + side);
    assert(hand.length, 'Missing fist vertices from hand.' + side);
    const y = side === 'r' ? 0 : 0.48;
    const start = new pc.Vec3(0, y - 0.025, 0);
    const end = new pc.Vec3(0, y + 0.025, 0);
    const anchor = nodeOf('handslot.' + side);
    const from = new pc.Vec3();
    const to = new pc.Vec3();
    const axis = new pc.Vec3();
    const relative = new pc.Vec3();
    const closest = new pc.Vec3();
    return {
      side,
      gap() {
        const matrix = axe.getWorldTransform();
        matrix.transformPoint(start, from);
        matrix.transformPoint(end, to);
        axis.sub2(to, from);
        const lengthSq = axis.lengthSq();
        assert(lengthSq > 0, 'Coincident grip segment endpoints');
        let min = Infinity;
        const radiusWorld = 0.02 * matrix.getScale(work).x;
        for (const vertex of hand) {
          const point = vertex.point();
          const fraction = relative.sub2(point, from).dot(axis) / lengthSq;
          closest
            .copy(axis)
            .mulScalar(pc.math.clamp(fraction, 0, 1))
            .add(from);
          min = Math.min(min, point.distance(closest) - radiusWorld);
        }
        const drift = closest.copy(axis).mulScalar(0.5).add(from).distance(anchor.getPosition());
        return { min, drift };
      },
    };
  });
  const axeLow = () => {
    const matrix = axe.getWorldTransform();
    return points.reduce(
      (min, point) => Math.min(min, matrix.transformPoint(point, work).y),
      Infinity,
    );
  };
  return { body, grips, axeLow, look, pose, tracks };
}

type Surface = Awaited<ReturnType<typeof loadSurface>>;
type Vertex = Surface['body'][number];
const lowest = (vertices: Vertex[]) =>
  vertices.reduce((minimum, vertex) => Math.min(minimum, vertex.point().y), Infinity);

function sampleFall({ body, axeLow, look, pose }: Surface) {
  const { clip, to } = look.clips.death;
  const intervals = 192;
  const samples = Array.from({ length: intervals + 1 }, (_, i) => {
    const time = (i / intervals) * to;
    pose(clip, time);
    return [time, Math.min(lowest(body), axeLow())];
  });
  write('fall.json', samples);
}

interface Frame {
  time: number;
  crouched: boolean;
  gait?: Gait;
  legsWalk?: boolean;
}

interface Minimum {
  value: number;
  frame?: Frame;
  vertex?: Vertex;
}

function setMin(min: Minimum, value: number, frame: Frame, vertex?: Vertex) {
  if (value >= min.value) return;
  min.value = value;
  min.frame = frame;
  if (vertex) min.vertex = vertex;
}

function sweep(surface: Surface, clip: string, frames: Frame[]) {
  const boot: Minimum = { value: Infinity };
  const boots = new Set(surface.body.filter(({ bone }) => /^(foot|toes|lowerleg)\./.test(bone)));
  assert(boots.size, 'Missing Orc Brute boots');
  const lowestBody: Minimum = { value: Infinity };
  const axe: Minimum = { value: Infinity };
  const gap = { r: -Infinity, l: -Infinity };
  const drift = { r: -Infinity, l: -Infinity };
  const gripTimes = { r: 0, l: 0 };
  const bootPeaks = new Map<Vertex, { count: number; height: number }>();
  for (const frame of frames) {
    surface.pose(clip, frame.time, frame.crouched, frame.gait, frame.legsWalk);
    let sole = Infinity;
    let contact: Vertex | undefined;
    for (const vertex of surface.body) {
      const height = vertex.point().y;
      setMin(lowestBody, height, frame, vertex);
      if (height < sole && boots.has(vertex)) {
        sole = height;
        contact = vertex;
      }
    }
    if (contact) {
      const old = bootPeaks.get(contact);
      bootPeaks.set(contact, {
        count: (old?.count ?? 0) + 1,
        height: Math.min(old?.height ?? Infinity, sole),
      });
    }
    setMin(boot, sole, frame, contact);
    setMin(axe, surface.axeLow(), frame);
    for (const grip of surface.grips) {
      const sample = grip.gap();
      if (sample.min > gap[grip.side]) gripTimes[grip.side] = frame.time;
      gap[grip.side] = Math.max(gap[grip.side], sample.min);
      drift[grip.side] = Math.max(drift[grip.side], sample.drift);
    }
  }
  return { boot, lowestBody, axe, gap, drift, gripTimes, bootPeaks };
}

const framesIn = (from: number, to: number, intervals: number) =>
  Array.from({ length: intervals + 1 }, (_, i) => from + ((to - from) * i) / intervals);

const mm = (value: number) => +(value * 1000).toFixed(2);
const point = (vertex?: Vertex) =>
  vertex && [vertex.bone, ...vertex.bind.map((x) => +x.toFixed(5))];

function measure(surface: Surface) {
  const { look, tracks } = surface;
  const failures: string[] = [];
  const bootPeaks = new Map<Vertex, { count: number; height: number }>();
  const summary: Record<string, unknown> = {};
  const inspect = (label: string, clip: string, frames: Frame[]) => {
    const result = sweep(surface, clip, frames);
    const { boot, lowestBody, axe, gap, drift, gripTimes } = result;

    for (const [vertex, sample] of result.bootPeaks) {
      const previous = bootPeaks.get(vertex);
      bootPeaks.set(vertex, {
        count: sample.count + (previous?.count ?? 0),
        height: Math.min(sample.height, previous?.height ?? Infinity),
      });
    }

    const record = {
      samples: frames.length,
      bootsMm: mm(boot.value),
      worstBoot: point(boot.vertex),
      bootAt: boot.frame,
      bodyMm: mm(lowestBody.value),
      worstBody: point(lowestBody.vertex),
      bodyAt: lowestBody.frame,
      axeMm: mm(axe.value),
      axeAt: axe.frame,
      rightGapMm: mm(gap.r),
      leftGapMm: mm(gap.l),
      rightSocketDriftMm: mm(drift.r),
      leftSocketDriftMm: mm(drift.l),
      gripTimes,
    };
    console.log(label, JSON.stringify(record));
    summary[label] = record;
    if (boot.value < -0.003)
      failures.push(label + ' boots clip the floor by ' + String(mm(-boot.value)) + ' mm');
    if (lowestBody.value < -0.003)
      failures.push(label + ' body clips the floor by ' + String(mm(-lowestBody.value)) + ' mm');
    if (axe.value < -0.003)
      failures.push(label + ' axe clips the floor by ' + String(mm(-axe.value)) + ' mm');
    for (const side of sides) {
      if (gap[side] > 0.025 || drift[side] > 0.025) {
        failures.push(
          label + ' loses grip on hand.' + side + ' at ' + gripTimes[side].toFixed(4) + ' s',
        );
      }
    }
  };
  for (const clip of clipsOf(look)) {
    const track = tracks.get(clip);
    assert(track, 'Missing ' + clip);
    const fallen = clip === look.clips.death.clip;
    const duration = fallen ? look.clips.death.to : track.duration;
    const crouched = clip === look.clips.sneak.clip;
    inspect(
      clip,
      clip,
      framesIn(0, duration, 96).map((time) => ({ time, crouched })),
    );
  }

  inspect(
    'idle crouched',
    look.clips.idle.clip,
    framesIn(0, look.clips.idle.seconds, 32).map((time) => ({ time, crouched: true })),
  );
  const { left, right, sneak, walk, run, guard } = look.clips;
  for (const stride of [left, right, sneak, walk, run]) {
    const times = framesIn(0, stride.seconds, 32);
    for (const twist of [-30, 0, 30]) {
      const crouched = stride !== walk && stride !== run;
      inspect(
        stride.clip + ' stride ' + String(twist),
        stride.clip,
        times.map((time) => ({ time, crouched, gait: { stride, time, twist } })),
      );
      inspect(
        stride.clip + ' guarding ' + String(twist),
        guard.clip,
        times.map((time) => ({
          time: guard.to,
          crouched,
          gait: { stride, time, twist },
          legsWalk: true,
        })),
      );
    }
  }

  const supports = [...bootPeaks.entries()]
    .sort(([, a], [, b]) => a.height - b.height || b.count - a.count)
    .slice(0, 32)
    .map(([vertex, { count, height }]) => ({ support: point(vertex), count, minMm: mm(height) }));
  write('measure.json', { clips: summary, supports, failures });
  console.log('Most exposed sole vertices', JSON.stringify(supports));
  assert.deepEqual(failures, []);
}

it('samples the Orc Brute rig and checks floor clearance and both greataxe grips', async () => {
  if (process.env.SAMPLE_POSE === '1') {
    await samplePose();
  } else {
    const samplingFall = process.env.SAMPLE_FALL === '1';
    const surface = await loadSurface(samplingFall);
    if (samplingFall) sampleFall(surface);
    else measure(surface);
  }
});
