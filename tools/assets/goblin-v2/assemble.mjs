import { dir, io, rig, root, src, vert, map, uv, I, bones } from './setup.mjs';
import { fitted } from './fit.mjs';
import { add, sub, cross, normalise as unit, tangentsOf } from '../pieces/mesh.mjs';
import { PropertyType } from '@gltf-transform/core';
import { prune, weld } from '@gltf-transform/functions';
import { validateBytes } from 'gltf-validator';
import { deliveredCharacter } from '../delivered.mjs';
import fs from 'node:fs';
fs.mkdirSync(dir + 'runtime/characters', { recursive: true });
const body = root.listNodes().find((n) => n.getName() === 'Skirmisher');
const mat = root.listMaterials()[0].setName('Goblin V2 • hide, leather and iron');
const color = src.listMaterials()[0];
for (const fn of ['getBaseColorTexture', 'getNormalTexture', 'getMetallicRoughnessTexture']) {
  mat[fn]().setImage(color[fn]().getImage().slice()).setMimeType('image/png');
}
mat.setOcclusionTexture(mat.getMetallicRoughnessTexture());
const prim = body.getMesh().listPrimitives()[0];
const acc = (type, array) =>
  rig.createAccessor().setBuffer(root.listBuffers()[0]).setType(type).setArray(array);
const positions = map.map((i) => fitted[i].p),
  joints = [],
  weights = [];
for (const i of map) {
  const w = fitted[i].w;
  joints.push([...Object.keys(w).map((k) => bones[k]), 0, 0, 0, 0].slice(0, 4));
  weights.push([...Object.values(w), 0, 0, 0, 0].slice(0, 4));
}
const sum = vert.map(() => [0, 0, 0]);
for (let i = 0; i < I.length; i += 3) {
  const [a, b, c] = I.slice(i, i + 3);
  const n = cross(sub(positions[b], positions[a]), sub(positions[c], positions[a]));
  for (const j of [a, b, c]) sum[map[j]] = add(sum[map[j]], n);
}
const normals = map.map((i) => unit(sum[i]));
// The sculpt was baked in glTF UV space. The shared mesh helper assumes inverted V.
const tangents = tangentsOf({ positions, normals, uvs: uv, indices: I }).map(([x, y, z, w]) => [
  x,
  y,
  z,
  -w,
]);
const data = {
  POSITION: positions,
  NORMAL: normals,
  TANGENT: tangents,
  TEXCOORD_0: uv,
  JOINTS_0: joints,
  WEIGHTS_0: weights,
};
for (const old of prim.listSemantics()) prim.setAttribute(old, null);
prim.setIndices(acc('SCALAR', new Uint16Array(I)));
for (const [semantic, values] of Object.entries(data)) {
  const array = values.flat();
  if (!array.every(Number.isFinite)) throw Error(semantic);
  prim.setAttribute(
    semantic,
    acc(
      'VEC' + values[0].length,
      semantic === 'JOINTS_0' ? new Uint8Array(array) : new Float32Array(array),
    ),
  );
}
for (const name of ['Knife', 'Buckler']) {
  const base = src
    .listMeshes()
    .find((m) => m.getName() === name)
    .listPrimitives()[0];
  const old = root
    .listMeshes()
    .find((m) => m.getName() === name)
    .listPrimitives()[0];
  const tex = base.getAttribute('TEXCOORD_0');
  if (tex.getCount() !== old.getAttribute('POSITION').getCount())
    throw new Error('Gear topology changed for ' + name);
  old.setAttribute('TEXCOORD_0', acc('VEC2', tex.getArray().slice()));
  if (name === 'Buckler') {
    const p = old.getAttribute('POSITION');
    for (let i = 0; i < p.getCount(); i++) {
      const [x, y, z] = p.getElement(i, []);
      p.setElement(i, [x, y, z + (0.025 / 0.585) * Math.max(0, Math.min(1, (z - 0.01) / 0.08))]);
    }
  }
}
body.getParentNode().removeChild(body);
root.listScenes()[0].addChild(body);
// Ease out the look's standing hunch during the last part of the existing fall.
// Without this, the game leans the spine forward even after the hips are on the floor.
const look = JSON.parse(fs.readFileSync('content/looks/goblin-skirmisher.json', 'utf8'));
const death = root.listAnimations().find((a) => a.getName() === look.clips.death.clip);
for (const channel of death.listChannels()) {
  const bone = channel.getTargetNode().getName();
  const lean = look.bones.find((b) => b.bone === bone)?.lean;
  if (!lean || channel.getTargetPath() !== 'rotation') continue;
  const sampler = channel.getSampler(),
    output = sampler.getOutput().clone();
  sampler.setOutput(output);
  for (const [i, t] of sampler.getInput().getArray().entries()) {
    const u = Math.max(0, Math.min(1, (t - 0.26) / 0.26));
    const h = (-lean * u * u * (3 - 2 * u) * Math.PI) / 360;
    const c = Math.cos(h),
      s = Math.sin(h);
    const [x, y, z, w] = output.getElement(i, []);
    output.setElement(i, [c * x + s * w, c * y + s * z, c * z - s * y, c * w - s * x]);
  }
}
// Compensate for the sculpt's depth as it falls.
// Key the armature container, resetting it on the next pose even if a figure is reused.
if (process.env.FIT_FALL) {
  const armature = root.listNodes().find((n) => n.getName() === 'Rig');
  const samples = JSON.parse(fs.readFileSync(dir + 'fall.json', 'utf8'));
  const keys = samples.map(([time], i) => {
    const raw = (j) =>
      Math.max(0, 0.001 - samples[Math.max(0, Math.min(samples.length - 1, j))][1]);
    const level = Math.max(raw(i), 0.25 * raw(i - 2) + 0.5 * raw(i) + 0.25 * raw(i + 2));
    return [time, level / 0.585];
  });
  const reset = [
    [0, 0],
    [0.01, 0],
  ];
  for (const animation of root.listAnimations()) {
    const seq = animation === death ? keys : reset;
    if (animation.listChannels().some((c) => c.getTargetNode() === armature))
      throw Error('Armature already animated');
    const sampler = rig
      .createAnimationSampler()
      .setInterpolation('LINEAR')
      .setInput(acc('SCALAR', new Float32Array(seq.map(([t]) => t))))
      .setOutput(acc('VEC3', new Float32Array(seq.flatMap(([, v]) => [0, v, 0]))));
    animation
      .addSampler(sampler)
      .addChannel(
        rig
          .createAnimationChannel()
          .setTargetNode(armature)
          .setTargetPath('translation')
          .setSampler(sampler),
      );
  }
}
root.setExtras({ artwork: 'Local painted goblin V2', source: 'goblin-v2-low.glb' });
await rig.transform(
  prune({
    propertyTypes: [PropertyType.ACCESSOR, PropertyType.TEXTURE],
    keepAttributes: true,
    keepSolidTextures: true,
  }),
  weld(),
);
const bytes = await io.writeBinary(rig);
const report = await validateBytes(bytes);
console.log(
  'source',
  bytes.length,
  report.info.totalTriangleCount,
  report.issues.numErrors,
  report.issues.numWarnings,
  report.issues.messages.slice(0, 2),
);
if (report.issues.numErrors || report.issues.numWarnings) throw Error('invalid source');
fs.writeFileSync(dir + 'goblin-skirmisher.glb', bytes);
const clips = new Set();
JSON.parse(fs.readFileSync('content/looks/goblin-skirmisher.json', 'utf8'), (k, v) => {
  if (k === 'clip') clips.add(v);
  return v;
});
const runtime = await deliveredCharacter(io, bytes, clips);
fs.writeFileSync(dir + 'runtime/characters/goblin-skirmisher.glb', runtime);
console.log('runtime', runtime.length, 'clips', clips.size);
