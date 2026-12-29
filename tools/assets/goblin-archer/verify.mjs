import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import sharp from 'sharp';
import { doc, input, io } from './setup.mjs';

const dir = 'reports/goblin-archer/';
const bytes = readFileSync(dir + 'goblin-archer.glb');
assert(
  bytes.equals(readFileSync(new URL('./goblin-archer.glb', import.meta.url))),
  'Rebuilt GLB differs from the checked-in Goblin Archer',
);
const model = (await io.readBinary(bytes)).getRoot();
const runtime = (await io.read(dir + 'runtime/characters/goblin-archer.glb')).getRoot();
assert.equal(runtime.listAnimations().length, 22);
assert.equal(runtime.listSkins()[0].listJoints().length, 41);
const triangles = runtime
  .listMeshes()
  .flatMap((mesh) => mesh.listPrimitives())
  .reduce((sum, prim) => sum + prim.getIndices().getCount() / 3, 0);
assert.equal(triangles, 9936);
for (const key of ['getBaseColorTexture', 'getMetallicRoughnessTexture', 'getNormalTexture']) {
  // The rightmost 40 columns hold the drawn blade, grip and bowstring.
  const actual = sharp(model.listMaterials()[0][key]().getImage());
  const { width, height } = await actual.metadata();
  assert.equal(width, 1024);
  assert.equal(height, 1024);
  const expected = sharp(input.listMaterials()[0][key]().getImage())
    .removeAlpha()
    .resize(984, 1024, { fit: 'fill' });
  assert(
    (await actual.extract({ left: 0, top: 0, width: 984, height: 1024 }).raw().toBuffer()).equals(
      await expected.raw().toBuffer(),
    ),
    key + ' differs from the optimized Goblin Archer',
  );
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
  'Goblin Archer GLB and three maps matched.',
  source.length,
  'source animations,',
  matches,
  'original curves matched, 22 runtime clips, 41 joints,',
  triangles,
  'triangles.',
);
