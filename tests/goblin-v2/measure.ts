import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import type { Stride } from '@mastema/contracts';
import * as pc from 'playcanvas';
import { it } from 'vitest';

import { entry, LOOKS } from '../../apps/game/src/content';
import { createRig } from '../../apps/game/src/render/characters/rig';
import { createIO } from '../../tools/assets/gltf.mjs';
import { buildBones, type Vector } from '../skeleton';

const look = entry(LOOKS, 'goblin-skirmisher');
const output = resolve(import.meta.dirname, '../../reports/goblin-v2');
const assets = resolve(process.env.GOBLIN_MEASURE_ASSETS ?? join(output, 'runtime'));
const samplesPerSecond = Number(process.env.GOBLIN_MEASURE_HZ ?? 120);
const SIDES = ['l', 'r'] as const;
const FLOOR = 1.25;
const gripTolerance = 0.05;

interface Range {
  name: string;
  clip: string;
  from: number;
  to: number;
  stride?: Stride;
  crouch?: boolean;
  twist?: number;
  upper?: { clip: string; time: number };
}

function ranges(): Range[] {
  const { idle, sneak, walk, run, left, right, dodge, throw: thrown, ...parts } = look.clips;
  assert(thrown, 'Missing the skirmisher throw');
  const strides = [sneak, walk, run, left, right];
  const stab = look.strikes.find(({ skill }) => skill === 'goblin-stab');
  assert(stab, 'Missing the skirmisher stab');
  const guard = { clip: parts.guard.clip, time: parts.guard.to };
  return [
    { name: 'idle', clip: idle.clip, from: 0, to: idle.seconds },
    { name: 'stationary crouch', clip: idle.clip, from: 0, to: idle.seconds, crouch: true },
    ...strides.flatMap((stride) =>
      [
        { name: 'straight', twist: 0 },
        { name: 'turn left', twist: 27 },
        { name: 'turn right', twist: -27 },
        { name: 'moving stab', twist: 22, upper: { clip: stab.clip, time: stab.drawn } },
      ].map(({ name, ...pose }) => ({
        name: `${stride.clip} ${name}`,
        clip: stride.clip,
        from: 0,
        to: stride.seconds,
        stride,
        ...pose,
      })),
    ),
    ...[sneak, left, right].flatMap((stride) =>
      [
        { name: 'crouch', twist: 0 },
        { name: 'crouch and turn', twist: 27 },
        { name: 'moving crouched guard', twist: -27, upper: guard },
      ].map(({ name, ...pose }) => ({
        name: `${stride.clip} ${name}`,
        clip: stride.clip,
        from: 0,
        to: stride.seconds,
        stride,
        crouch: true,
        ...pose,
      })),
    ),
    ...Object.entries(parts).flatMap(([name, part]) => (part ? [{ name, ...part }] : [])),
    ...Object.entries(dodge).map(([way, part]) => ({ name: `dodge ${way}`, ...part })),
    { name: 'throw', ...thrown },
    { name: 'crouched throw', ...thrown, crouch: true },
    ...look.strikes.flatMap(({ skill, clip, end, recovery }) => [
      { name: skill, clip, from: 0, to: end },
      ...(recovery ? [{ name: `${skill} recovery`, ...recovery }] : []),
    ]),
  ];
}

async function loadSurface() {
  const file = join(assets, 'characters', `${look.model}.glb`);
  const [{ entity, tracks }, document] = await Promise.all([
    buildBones(look.model, assets),
    (await createIO()).read(file),
  ]);
  const root = document.getRoot();
  const nodes = new Map(root.listNodes().map((node) => [node.getName(), node]));
  const body = nodes.get('Skirmisher');
  const skin = body?.getSkin();
  const mesh = body?.getMesh();
  const inverse = skin?.getInverseBindMatrices();
  assert(mesh && skin && inverse, 'Expected a weighted Skirmisher mesh with inverse bind matrices');
  const bone = (name: string) => {
    const node = entity.findByName(name);
    assert(node, `Missing ${name}`);
    return node;
  };
  entity.setLocalScale(look.scale, look.scale, look.scale);
  entity.setPosition(2, FLOOR, -3);
  entity.setEulerAngles(0, 37, 0);

  const rig = createRig(entity, look, tracks, () => []);
  const joints = skin.listJoints().map((joint, i) => ({
    node: bone(joint.getName()),
    inverseBind: new pc.Mat4().set(inverse.getElement(i, [])),
    posed: new pc.Mat4(),
  }));
  const vertices = mesh.listPrimitives().flatMap((primitive, part) => {
    const positions = primitive.getAttribute('POSITION');
    const indices = primitive.getAttribute('JOINTS_0');
    const weights = primitive.getAttribute('WEIGHTS_0');
    assert(positions && indices && weights, 'Expected positions, joint indices and weights');
    assert(
      positions.getCount() === indices.getCount() && positions.getCount() === weights.getCount(),
    );
    return Array.from({ length: positions.getCount() }, (_, i) => {
      const position = new pc.Vec3(...positions.getElement<Vector>(i, [0, 0, 0]));
      assert(
        Number.isFinite(position.x + position.y + position.z),
        `Invalid position at ${String(i)}`,
      );
      const shares = weights.getElement<number[]>(i, []);
      const totalWeight = shares.reduce((sum, weight) => sum + weight, 0);
      assert(Math.abs(totalWeight - 1) <= 2 / 255, `Invalid weight sum at ${String(i)}`);
      const influences = indices.getElement<number[]>(i, []).flatMap((joint, k) => {
        const weight = shares[k];
        const bone = joints[joint];
        assert(
          bone && weight !== undefined && Number.isFinite(weight) && weight >= 0,
          `Invalid joint influence at ${String(i)}`,
        );
        return weight > 0 ? [{ weight, ...bone }] : [];
      });
      return { part, i, position, influences, posed: new pc.Vec3() };
    });
  });
  const region = (belongs: RegExp) =>
    vertices.filter(
      ({ influences }) =>
        influences.reduce(
          (sum, { node, weight }) => sum + (belongs.test(node.name) ? weight : 0),
          0,
        ) > 0.5,
    );
  const feet = SIDES.map((side) => region(new RegExp(`^(upperleg|lowerleg|foot|toes)\\.${side}$`)));
  const equipment = [
    { gear: look.shield, side: 'l' },
    { gear: look.weapon, side: 'r' },
  ];
  const held = equipment.map(({ gear, side }) => {
    assert(gear, 'Expected knife and buckler');
    assert(nodes.get(gear.node)?.getMesh(), `Expected a mesh for ${gear.node}`);
    const node = bone(gear.node);
    assert(
      node.parent?.name === `handslot.${side}`,
      `${gear.node} is not in the ${side} hand socket`,
    );
    node.setLocalScale(gear.size, gear.size, gear.size);
    const hand = region(new RegExp(`^(hand|handslot|wrist)\\.${side}$`));
    assert(hand.length > 0, `Missing ${side} hand geometry`);
    return { node, hand };
  });
  assert(
    feet.every((foot) => foot.length > 0),
    'Missing leg geometry',
  );

  const contribution = new pc.Vec3();
  const pose = (range: Range, time: number) => {
    const { upper, stride, twist, crouch } = range;
    rig.pose(
      { clip: upper?.clip ?? range.clip, time: upper?.time ?? time, legsWalk: !!upper },
      { stride: stride ?? null, time, twist: twist ?? 0 },
      crouch ?? false,
    );
    for (const { node, inverseBind, posed } of joints) {
      posed.mul2(node.getWorldTransform(), inverseBind);
    }
    for (const { position, influences, posed } of vertices) {
      posed.set(0, 0, 0);
      let sum = 0;
      for (const { weight, posed: matrix } of influences) {
        posed.add(matrix.transformPoint(position, contribution).mulScalar(weight));
        sum += weight;
      }
      // Remove any translations contributed by rounding the stored weights to 8 bits.
      posed.mulScalar(1 / sum);
    }
  };
  const triangles = mesh
    .listPrimitives()
    .reduce((total, primitive) => total + (primitive.getIndices()?.getCount() ?? 0) / 3, 0);
  return { file, pose, feet, held, tracks, vertices, triangles };
}

type Surface = Awaited<ReturnType<typeof loadSurface>>;
type Vertex = Surface['vertices'][number];

interface Reading {
  value: number;
  time: number;
  vertex: Vertex;
}

function lowPoint(vertices: Vertex[], time: number): Reading {
  const lowest = vertices.reduce((low, v) => (v.posed.y < low.posed.y ? v : low));
  return { value: lowest.posed.y - FLOOR, time, vertex: lowest };
}

function closestGrip(vertices: Vertex[], grip: pc.Vec3, time: number): Reading {
  let closest: Vertex | undefined;
  let distanceSquared = Infinity;
  for (const vertex of vertices) {
    const dx = vertex.posed.x - grip.x;
    const dy = vertex.posed.y - grip.y;
    const dz = vertex.posed.z - grip.z;
    const candidate = dx * dx + dy * dy + dz * dz;
    if (candidate < distanceSquared) {
      closest = vertex;
      distanceSquared = candidate;
    }
  }
  assert(closest, 'Missing closest hand vertex');
  return { vertex: closest, time, value: Math.sqrt(distanceSquared) };
}

const lower = (a: Reading | undefined, b: Reading): Reading => (!a || b.value < a.value ? b : a);
const higher = (a: Reading | undefined, b: Reading): Reading => (!a || b.value > a.value ? b : a);
const mm = (value: number) => (1000 * value).toFixed(2);
const interval = (min: Reading | undefined, max: Reading | undefined) => {
  assert(min && max, 'Empty interval');
  return `${mm(min.value)}..${mm(max.value)}`;
};

function describeReading({ value, time, vertex }: Reading) {
  const bind = [vertex.position.x, vertex.position.y, vertex.position.z].map((x) => x.toFixed(5));
  const weights = vertex.influences.map(({ node, weight }) => `${node.name}=${weight.toFixed(3)}`);
  return `${mm(value)} mm at ${time.toFixed(3)} s, vertex ${String(vertex.part)}:${String(vertex.i)}, bind [${bind.join(', ')}], ${weights.join(' ')}`;
}

function measure(surface: Surface, range: Range, sampleFall: boolean) {
  const { name, clip, from } = range;
  const { feet, held, pose, tracks, vertices } = surface;
  const track = tracks.get(clip);
  assert(track, `Missing ${clip}`);
  const to = Math.min(range.to, track.duration);
  assert(to > from, `Invalid sample range for ${name}`);
  const count = Math.ceil((to - from) * samplesPerSecond);
  const minFeet: (Reading | undefined)[] = [];
  const maxFeet: (Reading | undefined)[] = [];
  const maxGrip: (Reading | undefined)[] = [];
  let minBody: Reading | undefined;
  let lowestFoot: Reading | undefined;
  let highestContact: Reading | undefined;
  let clipped = 0;
  const fall: [time: number, clearance: number][] = [];

  for (let frame = 0; frame <= count; frame++) {
    const time = from + ((to - from) * frame) / count;
    pose(range, time);
    const body = lowPoint(vertices, time);
    if (sampleFall) fall.push([time, body.value]);
    minBody = lower(minBody, body);
    if (body.value < 0) clipped++;
    const contact = feet
      .map((foot, i) => {
        const low = lowPoint(foot, time);
        minFeet[i] = lower(minFeet[i], low);
        maxFeet[i] = higher(maxFeet[i], low);
        return low;
      })
      .reduce((a, b) => lower(a, b));
    lowestFoot = lower(lowestFoot, contact);
    highestContact = higher(highestContact, contact);
    for (const [i, { node, hand }] of held.entries()) {
      const nearest = closestGrip(hand, node.getPosition(), time);
      maxGrip[i] = higher(maxGrip[i], nearest);
    }
  }
  assert(minBody, 'Empty body');
  const grips = held.map(({ node }, i) => {
    const reading = maxGrip[i];
    assert(reading, `Missing ${node.name} grip measurement`);
    return { name: node.name, reading };
  });
  const gripSummary = grips.map(({ name, reading }) => `${name} ${mm(reading.value)}`).join(', ');
  const clippedSummary = `${String(clipped)}/${String(count + 1)} clipped`;
  console.log(
    `${name} | floor L ${interval(minFeet[0], maxFeet[0])}, R ${interval(minFeet[1], maxFeet[1])} | lower foot ${interval(lowestFoot, highestContact)} | whole body min ${mm(minBody.value)} | ${clippedSummary} | max grip ${gripSummary}`,
  );
  for (const { name: gear, reading } of grips) {
    assert(
      reading.value < gripTolerance,
      `${name} ${gear} grip out of reach at ${describeReading(reading)}`,
    );
  }
  if (sampleFall) {
    mkdirSync(output, { recursive: true });
    writeFileSync(join(output, 'fall.json'), JSON.stringify(fall));
  } else {
    assert(minBody.value >= 0, `${name} clips the floor at ${describeReading(minBody)}`);
  }
}

it('measures the skirmisher’s posed surface in every clip', async () => {
  assert(Number.isFinite(samplesPerSecond) && samplesPerSecond > 0, 'Invalid sample rate');
  const sampleFall = process.env.SAMPLE_FALL === '1';
  const filter = process.env.GOBLIN_MEASURE_CASE;
  const all = ranges().filter(({ name }) =>
    sampleFall ? name === 'death' : !filter || name.includes(filter),
  );
  assert(all.length, `No poses match ${String(filter)}`);
  const surface = await loadSurface();
  console.log(
    `${surface.file}, ${String(surface.triangles)} body triangles, ${String(all.length)} ranges, ${String(samplesPerSecond)} samples per second`,
  );
  console.log(
    'Clearance and grip distances in millimetres. Negative clearance is below the floor.',
  );
  for (const range of all) measure(surface, range, sampleFall);
});
