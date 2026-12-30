import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import sharp from 'sharp';
import { doc, input, io } from './setup.mjs';

const dir = 'reports/orc-warrior/';
const bytes = readFileSync(dir + 'orc-warrior.glb');
assert(
  bytes.equals(readFileSync(new URL('./orc-warrior.glb', import.meta.url))),
  'Rebuilt GLB differs from the checked-in Orc Warrior',
);

const model = (await io.readBinary(bytes)).getRoot();
const runtime = (await io.read(dir + 'runtime/characters/orc-warrior.glb')).getRoot();
assert.equal(runtime.listAnimations().length, 21);
assert.equal(runtime.listSkins()[0].listJoints().length, 41);
const triangles = runtime
  .listMeshes()
  .flatMap((mesh) => mesh.listPrimitives())
  .reduce((sum, prim) => sum + prim.getIndices().getCount() / 3, 0);
assert.equal(triangles, 9926);
for (const key of ['getBaseColorTexture', 'getMetallicRoughnessTexture', 'getNormalTexture']) {
  const map = model.listMaterials()[0][key]().getImage();
  const { width, height } = await sharp(map).metadata();
  assert.equal(width, 1024);
  assert.equal(height, 1024);
  assert.deepEqual(map, input.listMaterials()[0][key]().getImage());
}
assert.deepEqual(
  runtime
    .listMeshes()
    .map((m) => m.getName())
    .sort(),
  ['1H_Axe', 'Barbarian_Round_Shield', 'Orc_Warrior'],
);
for (const node of runtime.listNodes().filter((n) => n.getMesh())) {
  if (node.getName() === 'Orc_Warrior') {
    assert(node.getSkin());
    const p = node.getMesh().listPrimitives()[0];
    const weights = p.getAttribute('WEIGHTS_0'),
      joints = p.getAttribute('JOINTS_0');
    const used = new Set();
    for (let i = 0; i < weights.getCount(); i++) {
      const w = weights.getElement(i, []),
        ids = joints.getElement(i, []);
      assert(Math.abs(w.reduce((s, v) => s + v, 0) - 1) < 0.01);
      w.forEach((v, j) => {
        if (v > 0) used.add(node.getSkin().listJoints()[ids[j]].getName());
      });
    }
    for (const name of [
      'hips',
      'spine',
      'chest',
      'head',
      ...['upperarm', 'lowerarm', 'hand', 'upperleg', 'lowerleg', 'foot', 'toes'].flatMap((b) => [
        b + '.l',
        b + '.r',
      ]),
    ])
      assert(used.has(name), name);
  } else {
    assert.equal(
      node.getParentNode().getName(),
      node.getName() === '1H_Axe' ? 'handslot.r' : 'handslot.l',
    );
    assert(!node.getSkin());
    assert.deepEqual(node.getTranslation(), [0, 0, 0]);
  }
}
const source = doc.getRoot().listAnimations();
assert.equal(model.listAnimations().length, source.length);
let matches = 0;
for (const animation of model.listAnimations()) {
  const ref = source.find((a) => a.getName() === animation.getName());
  const prev = ref.listChannels();
  const channels = animation.listChannels();
  const lift = channels.filter((c) => c.getTargetNode().getName() === 'Rig');
  assert.equal(lift.length, 1);
  assert.equal(lift[0].getTargetPath(), 'translation');
  const now = channels.filter((c) => c !== lift[0]);
  assert.equal(prev.length, now.length);
  for (const [i, channel] of now.entries()) {
    const orig = prev[i];
    const bone = channel.getTargetNode().getName();
    const path = channel.getTargetPath();
    assert.equal(bone, orig.getTargetNode().getName());
    assert.equal(path, orig.getTargetPath());
    const sampler = channel.getSampler();
    assert.equal(sampler.getInterpolation(), orig.getSampler().getInterpolation());
    assert.deepEqual(sampler.getInput().getArray(), orig.getSampler().getInput().getArray());
    const output = sampler.getOutput();
    if (
      animation.getName() === 'Death_A' &&
      ['handslot.l', 'handslot.r'].includes(bone) &&
      path !== 'scale'
    ) {
      // The sculpt keeps hold of its gear throughout the fall.
      const grip = output.getElement(0, []);
      for (let j = 1; j < output.getCount(); j++) assert.deepEqual(output.getElement(j, []), grip);
    } else {
      assert.deepEqual(output.getArray(), orig.getSampler().getOutput().getArray());
      matches++;
    }
  }
}
console.log(
  'Orc Warrior GLB and three maps matched.',
  source.length,
  'source animations,',
  matches,
  'original curves matched, 21 runtime clips, 41 joints,',
  triangles,
  'triangles.',
);
