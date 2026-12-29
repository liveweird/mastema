import { io, dir, root, src, vert, parts } from './setup.mjs';
import { fitted } from './fit.mjs';

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const model = (await io.read(dir + 'goblin-skirmisher.glb')).getRoot();
const runtime = (await io.read(dir + 'runtime/characters/goblin-skirmisher.glb')).getRoot();
assert(
  readFileSync(dir + 'goblin-skirmisher.glb').equals(
    readFileSync(new URL('./goblin-skirmisher.glb', import.meta.url)),
  ),
  'Rebuilt GLB differs from the checked-in Goblin V2',
);
const source = root.listAnimations();
assert.equal(model.listAnimations().length, source.length);
assert.equal(runtime.listAnimations().length, 22);
assert.equal(runtime.listSkins()[0].listJoints().length, 41);
let matches = 0;
for (const animation of model.listAnimations()) {
  const ref = source.find((a) => a.getName() === animation.getName());
  const prev = ref.listChannels();
  const now = animation.listChannels().filter((c) => c.getTargetNode().getName() !== 'Rig');
  assert.equal(prev.length, now.length);
  for (const [i, c] of now.entries()) {
    const orig = prev[i];
    const bone = c.getTargetNode().getName();
    assert.equal(bone, orig.getTargetNode().getName());
    assert.equal(c.getTargetPath(), orig.getTargetPath());
    assert.deepEqual(c.getSampler().getInput().getArray(), orig.getSampler().getInput().getArray());
    if (
      animation.getName() === 'Death_A' &&
      ['head', 'chest', 'spine'].includes(bone) &&
      c.getTargetPath() === 'rotation'
    )
      continue;
    assert.deepEqual(
      c.getSampler().getOutput().getArray(),
      orig.getSampler().getOutput().getArray(),
    );
    matches++;
  }
}
for (const key of ['getBaseColorTexture', 'getMetallicRoughnessTexture', 'getNormalTexture']) {
  assert.deepEqual(
    model.listMaterials()[0][key]().getImage(),
    src.listMaterials()[0][key]().getImage(),
  );
}
let tips = 0;
for (const [i, [x, y, z]] of vert.entries()) {
  if (parts[i] === 'Body' && y > 1.045 && Math.abs(x - 0.019) > 0.21 && z > 0.078) {
    assert(fitted[i].w.head > 0.999);
    tips++;
  }
}
assert(tips > 10);
console.log(
  source.length,
  'source animations,',
  matches,
  'original curves matched, 22 runtime clips, 41 joints,',
  tips,
  'ear tip vertices bound to head. All three source texture maps match V2.',
);
