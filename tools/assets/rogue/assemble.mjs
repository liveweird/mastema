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
const items = ['Knife', 'Knife_Offhand'];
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
let mat = doc.createMaterial('Ash linen, oxblood leather and steel');
const base = input.listMaterials()[0];

for (let [j, method] of [
  'BaseColorTexture',
  'NormalTexture',
  'MetallicRoughnessTexture',
].entries()) {
  const png = base['get' + method]().getImage();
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
  Body: 'Rogue',
  Hood: 'Rogue_Hood',
  Cape: 'Rogue_Cape',
  Knife: 'Knife',
  Knife_Offhand: 'Knife_Offhand',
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
    uv = list('TEXCOORD_0');
  if (items.includes(name)) {
    let local = gear(name, p);
    emit(name, local, norms(local, idx, p), uv, idx);
  } else {
    let start = positions.length;
    positions.push(...p);
    indices.push(...idx.map((i) => i + start));
    parts.push({ name, p, idx, uv, start, end: positions.length });
  }
}
const rig = fitSurface(positions, indices),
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
const clips = new Set();
const look = JSON.parse(readFileSync('content/looks/rogue.json', 'utf8'), (k, v) => {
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
  writeFileSync(dir + 'unadjusted/characters/rogue.glb', bytes);
  process.exit(0);
}
mkdirSync(dir + 'runtime/characters/', { recursive: true });
writeFileSync(dir + 'rogue.glb', bytes);

const runtime = await deliveredCharacter(io, bytes, clips);
writeFileSync(dir + 'runtime/characters/rogue.glb', runtime);
console.log(bytes.length, runtime.length, clips.size);
