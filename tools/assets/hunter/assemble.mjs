import * as pc from 'playcanvas';
import sharp from 'sharp';
import { MeshoptSimplifier as simpl } from 'meshoptimizer';
await simpl.ready;
import { doc, input, io } from './setup.mjs';
import { deliveredCharacter } from '../delivered.mjs';
import { add, sub, cross, normalise as unit, tangentsOf } from '../pieces/mesh.mjs';
import { PropertyType } from '@gltf-transform/core';
import { prune, weld } from '@gltf-transform/functions';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { validateBytes } from 'gltf-validator';

import { join } from 'node:path';
import { fitSurface, dir, gear, measurements } from './fit.mjs';
const root = doc.getRoot(),
  scene = root.listScenes()[0],
  skin = root.listSkins()[0];
const find = (name) => root.listNodes().find((n) => n.getName() === name);
const items = ['1H_Sword', '1H_Sword_Offhand'];
const bones = new Map(skin.listJoints().map((n, i) => [n.getName(), i]));
console.log('skeleton', skin.listJoints().length, root.listAnimations().length);
for (let node of root.listNodes())
  if (node.getMesh()) {
    if (items.includes(node.getName())) node.setMesh(null);
    else node.dispose();
  }
for (let mesh of root.listMeshes()) for (let prim of mesh.listPrimitives()) prim.dispose();
for (let old of [...root.listMeshes(), ...root.listMaterials(), ...root.listTextures()])
  old.dispose();
let mat = doc.createMaterial('Hide, ash wool, dark horn and yew');
const base = input.listMaterials()[0];

let width = 984;
for (let [j, method] of [
  'BaseColorTexture',
  'NormalTexture',
  'MetallicRoughnessTexture',
].entries()) {
  let orig = base['get' + method]().getImage();
  let strip = Buffer.alloc(40 * 1024 * 3);
  for (let y = 0; y < 1024; y++)
    for (let x = 0; x < 40; x++) {
      let metal = y >= 512,
        t = (y % 512) / 512,
        edge = metal && (x < 7 || x > 33);
      let pattern =
        Math.sin(x * 1.35 + 0.85 * Math.sin(y * 0.086)) * 0.5 +
        Math.sin(x * 0.49 + y * 0.022) * 0.44;
      let l =
        (metal ? 148 + 54 * t : 71 + 34 * t) +
        Math.sin(y * 18.731 + x * 43.22) * 6 +
        pattern * (metal ? 8 : 17) +
        (edge ? 27 : 0);
      let c = metal ? [l * 1.02, l, l * 0.93] : [l, l * 0.65, l * 0.37];
      if (j === 1) c = [128 + pattern * 6, 128, 255];
      if (j === 2) c = metal ? [249, edge ? 68 : 112, 206] : [247, 184, 9];
      strip.set(
        c.map((v) => Math.min(255, Math.round(v))),
        3 * (y * 40 + x),
      );
    }
  let png = await sharp(orig)
    .removeAlpha()
    .resize(width, 1024, { fit: 'fill' })
    .extend({ right: 40 })
    .composite([
      { input: strip, raw: { width: 40, height: 1024, channels: 3 }, left: width, top: 0 },
    ])
    .removeAlpha()
    .png()
    .toBuffer();
  let tex = doc
    .createTexture(['colour', 'normal', 'arm'][j])
    .setMimeType('image/png')
    .setImage(png);
  mat['set' + method](tex);
  if (j === 2) mat.setOcclusionTexture(tex);
}
const attr = (t, a) => doc.createAccessor().setBuffer(root.listBuffers()[0]).setType(t).setArray(a);
function norms(pos, idx, src) {
  let accum = new Map(),
    key = src.map((p) => p.join());
  for (let i = 0; i < idx.length; i += 3) {
    let a = pos[idx[i]],
      b = pos[idx[i + 1]],
      c = pos[idx[i + 2]],
      n = cross(sub(b, a), sub(c, a));
    for (let j = 0; j < 3; j++) {
      let k = key[idx[i + j]];
      accum.set(k, add(accum.get(k) ?? [0, 0, 0], n));
    }
  }
  return key.map((k) => unit(accum.get(k) ?? [0, 0, 0]));
}
function emit(name, positions, normals, uvs, indices, weights) {
  let prim = doc
    .createPrimitive()
    .setMaterial(mat)
    .setIndices(attr('SCALAR', new Uint16Array(indices)));
  // The review atlas uses glTF V, while the piece helper expects flipped V.
  let tangent = tangentsOf({ positions, normals, uvs, indices }).map(([x, y, z, w]) => [
    x,
    y,
    z,
    -w,
  ]);
  for (let [key, data] of Object.entries({
    POSITION: positions,
    NORMAL: normals,
    TANGENT: tangent,
    TEXCOORD_0: uvs,
  })) {
    prim.setAttribute(key, attr('VEC' + data[0].length, new Float32Array(data.flat())));
  }
  let node;
  if (weights) {
    let joints = [],
      values = [];
    for (let w of weights) {
      let pairs = Object.entries(w);
      if (pairs.length > 4) throw Error('weights');
      for (let i = 0; i < 4; i++) {
        let k = pairs[i] ? bones.get(pairs[i][0]) : 0;
        if (k == null) throw Error('unknown joint');
        joints.push(k);
        values.push(pairs[i]?.[1] ?? 0);
      }
    }
    prim.setAttribute('JOINTS_0', attr('VEC4', new Uint8Array(joints)));
    prim.setAttribute('WEIGHTS_0', attr('VEC4', new Float32Array(values)));
    node = doc.createNode(name).setSkin(skin);
    scene.addChild(node);
  } else node = find(name);
  if (!node) throw Error(name);
  node.setMesh(doc.createMesh(name).addPrimitive(prim));
  console.log(name, positions.length, indices.length / 3);
}
let positions = [],
  indices = [],
  parts = [];
for (let [src, name] of Object.entries({
  Body: 'Hunter',
  Capelet: 'Hunter_Capelet',
  Quiver: 'Hunter_Quiver',
  Knife: 'Hunter_Sheathed',
  Bow: '1H_Sword_Offhand',
})) {
  const prim = input
    .listMeshes()
    .find((m) => m.getName() === src)
    .listPrimitives()[0];
  let list = (n) => {
    let a = prim.getAttribute(n);
    return Array.from({ length: a.getCount() }, (_, i) => a.getElement(i, []));
  };
  let p = list('POSITION'),
    idx = Array.from(prim.getIndices().getArray()),
    uv = list('TEXCOORD_0').map(([x, y]) => [(x * width) / 1024, y]);
  if (src === 'Body') {
    const [cut] = simpl.simplify(
      new Uint32Array(idx),
      new Float32Array(p.flat()),
      3,
      5510 * 3,
      0.05,
      ['LockBorder', 'RegularizeLight'],
    );
    const [remap] = simpl.compactMesh(cut);
    let a = [],
      b = [];
    for (let i = 0; i < remap.length; i++)
      if (remap[i] !== 0xffffffff) {
        a[remap[i]] = p[i];
        b[remap[i]] = uv[i];
      }
    p = a;
    uv = b;
    idx = Array.from(cut);
  }

  if (src === 'Bow') {
    // Rebuild the taut cord as two pieces hinged at the nocks. The original tube is first in the index buffer.
    const string = idx.slice(0, 108 * 3);
    const points = Array.from(new Map(string.map((i) => [p[i].join(), p[i]])).values()).sort(
      (a, b) => a[1] - b[1],
    );
    const average = (pts) =>
      pts.reduce(
        (a, b) =>
          add(
            a,
            b.map((n) => n / pts.length),
          ),
        [0, 0, 0],
      );
    const tips = [gear(average(points.slice(0, 7))), gear(average(points.slice(-7)))];
    const middle = tips[0].map((v, i) => v * 0.4 + tips[1][i] * 0.6);
    const kept = new Map(),
      vertices = [],
      wraps = [],
      tris = [];
    for (let i of idx.slice(108 * 3)) {
      if (!kept.has(i)) {
        kept.set(i, vertices.length);
        vertices.push(gear(p[i]));
        wraps.push(uv[i]);
      }
      tris.push(kept.get(i));
    }
    emit(name, vertices, norms(vertices, tris, vertices), wraps, tris);
    for (let [k, origin] of tips.entries()) {
      const id = k ? 'Hunter_StringTop' : 'Hunter_StringBottom',
        node = doc.createNode(id);
      find(name).addChild(node);
      const delta = new pc.Vec3(...sub(middle, origin)),
        length = delta.length();
      node
        .setTranslation(origin)
        .setRotation(new pc.Quat().setFromDirections(pc.Vec3.UP, delta.normalize()).toArray())
        .setScale([1, length, 1]);
      const ps = [],
        ns = [],
        uvs = [],
        index = [];
      for (let j = 0; j <= 1; j++)
        for (let h = 0; h < 5; h++) {
          let angle = (h * 2 * Math.PI) / 5,
            c = Math.cos(angle),
            s = Math.sin(angle);
          ps.push([0.0036 * c, j, -0.0036 * s]);
          ns.push([c, 0, -s]);
          uvs.push([(1002 + c * 9) / 1024, 0.08 + j * 0.31]);
          if (!j) {
            let a = h,
              b = (h + 1) % 5;
            index.push(a, b, a + 5, b, b + 5, a + 5);
          }
        }
      emit(id, ps, ns, uvs, index);
    }
  } else {
    let start = positions.length;
    positions.push(...p);
    indices.push(...idx.map((i) => i + start));
    parts.push({ name, p, idx, uv, start, end: positions.length });
  }
}
const rig = fitSurface(positions, indices, parts),
  bind = rig.map((v) => v.p);
const exterior = [];
for (let i = 0; i < indices.length; i += 3) {
  let tri = indices.slice(i, i + 3);
  if (tri.every((a) => tri.every((b) => Math.hypot(...sub(positions[a], positions[b])) < 0.16)))
    exterior.push(...tri);
}
const normals = norms(bind, exterior, positions);
for (let { name, p, idx, uv, start, end } of parts) {
  let local = bind.slice(start, end),
    fallback = norms(local, idx, p);
  emit(
    name,
    local,
    normals.slice(start, end).map((n, i) => (Math.hypot(...n) > 0.9 ? n : fallback[i])),
    uv,
    idx,
    rig.slice(start, end).map((v) => v.w),
  );
}
const knife = [],
  knorm = [],
  kuv = [],
  ki = [];
for (const shape of JSON.parse(readFileSync(join(measurements, 'knife.json')))) {
  const metal = shape.what !== 'grip';
  for (let i = 0; i < shape.positions.length; i += 3) {
    let [x, y, z] = shape.positions.slice(i, i + 3);
    knife.push([x * 0.79, y * 0.75, z * 0.79]);
    ki.push(ki.length);
    knorm.push(shape.normals.slice(i, i + 3));
    kuv.push([
      (1004 + Math.max(-16, Math.min(16, x * 220))) / 1024,
      (metal ? 0.56 : 0.19) + y * 0.365,
    ]);
  }
}
emit('1H_Sword', knife, knorm, kuv, ki);
const clips = new Set();
const look = JSON.parse(readFileSync('content/looks/hunter.json', 'utf8'), (k, v) => {
  if (k === 'clip') clips.add(v);
  return v;
});
const death = root.listAnimations().find((a) => a.getName() === look.clips.death.clip);
// The stock fall releases the weapons. The carved fingers stay closed, so keep
// each grip seated in its fist as the arms follow the original fall.
const idle = root.listAnimations().find((a) => a.getName() === look.clips.idle.clip);
for (const channel of death.listChannels()) {
  const node = channel.getTargetNode(),
    path = channel.getTargetPath();
  if (!node.getName().startsWith('handslot.') || path === 'scale') continue;
  const rest = idle
    .listChannels()
    .find((c) => c.getTargetNode() === node && c.getTargetPath() === path);
  const grip =
    rest?.getSampler().getOutput().getElement(0, []) ??
    (path === 'translation' ? node.getTranslation() : node.getRotation());
  const sampler = channel.getSampler(),
    output = sampler.getOutput().clone();
  for (let i = 0; i < output.getCount(); i++) output.setElement(i, grip);
  sampler.setOutput(output);
}
// Compensate for the sculpt's depth as it falls.
// Key the armature container, resetting it on the next pose even if a figure is reused.
if (!process.env.UNADJUSTED) {
  const armature = root.listNodes().find((n) => n.getName() === 'Rig');
  const samples = JSON.parse(readFileSync(join(measurements, 'fall.json'), 'utf8'));
  const keys = samples.map(([time], i) => {
    const raw = (j) =>
      Math.max(0, 0.001 - samples[Math.max(0, Math.min(samples.length - 1, j))][1]);
    const level = Math.max(raw(i), 0.25 * raw(i - 2) + 0.5 * raw(i) + 0.25 * raw(i + 2));
    return [time, level / look.scale];
  });
  const reset = [
    [0, 0],
    [0.01, 0],
  ];
  for (const animation of root.listAnimations()) {
    const seq = animation === death ? keys : reset;
    if (animation.listChannels().some((c) => c.getTargetNode() === armature))
      throw Error('Armature already animated');
    const sampler = doc
      .createAnimationSampler()
      .setInterpolation('LINEAR')
      .setInput(attr('SCALAR', new Float32Array(seq.map(([t]) => t))))
      .setOutput(attr('VEC3', new Float32Array(seq.flatMap(([, v]) => [0, v, 0]))));
    animation
      .addSampler(sampler)
      .addChannel(
        doc
          .createAnimationChannel()
          .setTargetNode(armature)
          .setTargetPath('translation')
          .setSampler(sampler),
      );
  }
}

await doc.transform(
  weld(),
  prune({ propertyTypes: [PropertyType.ACCESSOR, PropertyType.SKIN], keepAttributes: true }),
);
const bytes = await io.writeBinary(doc);
const result = await validateBytes(bytes);
console.log(
  'validated',
  result.info.totalTriangleCount,
  result.issues.numErrors,
  result.issues.numWarnings,
  result.issues.messages.slice(0, 2),
);
if (result.issues.numErrors || result.issues.numWarnings) throw Error('GLB validation failed');
if (process.env.UNADJUSTED) {
  mkdirSync(dir + 'unadjusted/characters/', { recursive: true });
  writeFileSync(dir + 'unadjusted/characters/hunter.glb', bytes);
  process.exit(0);
}
mkdirSync(dir + 'runtime/characters/', { recursive: true });
writeFileSync(dir + 'hunter.glb', bytes);

const runtime = await deliveredCharacter(io, bytes, clips);
writeFileSync(dir + 'runtime/characters/hunter.glb', runtime);
console.log(bytes.length, runtime.length, clips.size);
