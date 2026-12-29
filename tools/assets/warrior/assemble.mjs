import { MeshoptSimplifier as simpl } from 'meshoptimizer';
await simpl.ready;
import { createIO } from '../gltf.mjs';
import { deliveredCharacter } from '../delivered.mjs';
import {
  add,
  sub,
  cross,
  normalise as unit,
  tangentsOf,
} from '../pieces/mesh.mjs';
import { PropertyType } from '@gltf-transform/core';
import { prune, weld } from '@gltf-transform/functions';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { validateBytes } from 'gltf-validator';
import sharp from 'sharp';
import { fitSurface, dir, gear } from './fit.mjs';
const io = await createIO();
const sources = JSON.parse(readFileSync('tools/assets/sources.json')).sets;
const hash = sources.find((s) => s.name === 'kaykit-adventurers').files.knight.sha256;
const doc = await io.read('tools/assets/.cache/' + hash + '.glb');
const root = doc.getRoot(),
  scene = root.listScenes()[0],
  skin = root.listSkins()[0];
const input = (await io.read('tools/assets/warrior/warrior-low.glb')).getRoot();
const find = (name) => root.listNodes().find((n) => n.getName() === name);
const items = ['1H_Sword', '2H_Sword', 'Badge_Shield'];
const bones = new Map(skin.listJoints().map((n, i) => [n.getName(), i]));
console.log('skeleton', skin.listJoints().length, root.listAnimations().length);
for (let node of root.listNodes())
  if (node.getMesh()) {
    if (items.includes(node.getName())) node.setMesh(null);
    else node.dispose();
  }
find('Badge_Shield').setTranslation([0, 0.017, 0.041]);
for (let mesh of root.listMeshes()) for (let prim of mesh.listPrimitives()) prim.dispose();
for (let old of [...root.listMeshes(), ...root.listMaterials(), ...root.listTextures()])
  old.dispose();
let mat = doc.createMaterial('Iron and oxblood');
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
  return key.map((k) => unit(accum.get(k)));
}
function emit(name, positions, normals, uvs, indices, weights) {
  let prim = doc
    .createPrimitive()
    .setMaterial(mat)
    .setIndices(attr('SCALAR', new Uint16Array(indices)));
  let tangent = tangentsOf({ positions, normals, uvs, indices });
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
for (let [src, name] of Object.entries({
  Body: 'Warrior',
  Cape: 'Knight_Cape',
  Helmet: 'Knight_Helmet',
  Sword: '1H_Sword',
  Shield: 'Badge_Shield',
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
      5260 * 3,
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
  let equip = src === 'Sword' || src === 'Shield',
    rig = equip ? null : fitSurface(p, idx, src);
  let positions = equip ? gear(src, p) : rig.map((v) => v.p);
  if (src === 'Body') {
    const mirror = new Map(),
      length = idx.length;
    for (let j = 0; j < length; j += 3) {
      let tri = idx.slice(j, j + 3);
      if (!tri.every((i) => p[i][0] < -0.245 && p[i][1] > 0.734 && p[i][1] < 0.973)) continue;
      for (let i of tri.reverse()) {
        if (!mirror.has(i)) {
          mirror.set(i, positions.length);
          let [x, y, z] = positions[i];
          let w = Object.fromEntries(
            Object.entries(rig[i].w).map(([k, v]) => [k.replace('.r', '.l'), v]),
          );
          positions.push([-x, y, z]);
          p.push([-p[i][0], p[i][1], p[i][2]]);
          uv.push(uv[i]);
          rig.push({ w });
        }
        idx.push(mirror.get(i));
      }
    }
  }
  emit(
    name,
    positions,
    norms(positions, idx, p),
    uv,
    idx,
    rig?.map((v) => v.w),
  );
}
let p = [],
  n = [],
  uv = [],
  idx = [];
for (let shape of JSON.parse(readFileSync('tools/assets/warrior/axe.json'))) {
  let isWood = shape.what === 'grip and wood';
  for (let i = 0; i < shape.positions.length; i += 3) {
    let v = shape.positions.slice(i, i + 3);
    idx.push(idx.length);
    p.push(v);
    n.push(shape.normals.slice(i, i + 3));
    let x = shape.wraps[(i / 3) * 2];
    uv.push([
      (1004 + 15 * Math.sin(6 * x)) / 1024,
      (isWood ? 0.04 : 0.54) + (0.41 * (v[1] + 0.3)) / 1.56,
    ]);
  }
}
emit('2H_Sword', p, n, uv, idx);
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
if (result.issues.numErrors) throw Error('validation');
mkdirSync(dir, { recursive: true });
writeFileSync(dir + 'warrior.glb', bytes);
const clips = new Set();
JSON.parse(readFileSync('content/looks/warrior.json', 'utf8'), (k, v) => {
  if (k === 'clip') clips.add(v);
  return v;
});
if (process.argv.includes('--fast')) process.exit(0);
const runtime = await deliveredCharacter(io, bytes, clips);
writeFileSync(dir + 'runtime.glb', runtime);
console.log(bytes.length, runtime.length, clips.size);
