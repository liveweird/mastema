// The trial spider of version 0.4, step 1: `node tools/assets/spider/build.mjs` writes spider.glb
// beside this file, outside assets/ and its budget. One skin over the bones of
// apps/game/src/render/spider/shape.ts, which the game's code alone moves. The same bytes every time.

import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { Document, Logger, NodeIO } from '@gltf-transform/core';
import { EXTTextureWebP } from '@gltf-transform/extensions';

import { createLegJoints, solveLeg } from '../../../apps/game/src/render/spider/ik.ts';
import { along, createQuat } from '../../../apps/game/src/render/spider/quat.ts';
import { BODY, BONES, FANG, LEGS, PALP, WAIST } from '../../../apps/game/src/render/spider/shape.ts';
import { add } from '../pieces/mesh.mjs';
import { buildSpider } from './mesh.mjs';
import { paintTextures } from './textures.mjs';

/** Where each bone stands at rest, as a viewer of the file shows it. */
function restPose() {
  const body = [BODY.x, BODY.y, BODY.z];
  const from = (v, side = 1) => add(body, [side * v.x, v.y, v.z]);
  const still = [0, 0, 0, 1];
  const bones = [
    [body, still],
    [from(WAIST), still],
    [from(FANG), still],
    [from(FANG, -1), still],
    [from(PALP), still],
    [from(PALP, -1), still],
  ];
  for (const { hip, rest, lengths, side } of LEGS) {
    const [x, y, z] = from(hip);
    const root = { x, y, z };
    const foot = { x: rest.x, y: 0.012, z: rest.z };
    const joints = createLegJoints();
    solveLeg(root, foot, lengths, side, 0, 0, joints);
    const points = [root, joints.knee, joints.ankle, joints.tip];
    for (let part = 0; part < 3; part++) {
      const turn = along(points[part], points[part + 1], joints.up, createQuat());
      const at = points[part];
      bones.push([
        [at.x, at.y, at.z],
        [turn.x, turn.y, turn.z, turn.w],
      ]);
    }
  }
  return bones;
}

async function spiderGlb() {
  const document = new Document().setLogger(new Logger(Logger.Verbosity.ERROR));
  document.createExtension(EXTTextureWebP).setRequired(true);
  const buffer = document.createBuffer();
  const accessor = (type, array) =>
    document.createAccessor().setType(type).setArray(array).setBuffer(buffer);
  const pictures = await paintTextures();
  const picture = (name, bytes) =>
    document.createTexture(name).setImage(new Uint8Array(bytes)).setMimeType('image/webp');
  const materials = {
    hide: document
      .createMaterial('hide')
      .setBaseColorTexture(picture('colour', pictures.colour))
      .setEmissiveTexture(picture('glow', pictures.glow))
      .setEmissiveFactor([1, 1, 1])
      .setMetallicFactor(0)
      .setRoughnessFactor(0.72),
    eyes: document
      .createMaterial('eyes')
      .setBaseColorFactor([0.02, 0.012, 0.01, 1])
      .setMetallicFactor(0)
      .setRoughnessFactor(0.08),
  };
  const mesh = document.createMesh('spider');
  const parts = buildSpider();
  let triangles = 0;
  for (const [name, part] of Object.entries(parts)) {
    triangles += part.triangles;
    const count = part.positions.length;
    const joints = new Uint8Array(count * 4);
    const weights = new Uint8Array(count * 4);
    part.joints.forEach((joint, i) => {
      joints[i * 4] = joint;
      weights[i * 4] = 255;
    });
    mesh.addPrimitive(
      document
        .createPrimitive()
        .setMaterial(materials[name])
        .setIndices(accessor('SCALAR', new Uint16Array(part.indices)))
        .setAttribute('POSITION', accessor('VEC3', new Float32Array(part.positions.flat())))
        .setAttribute('NORMAL', accessor('VEC3', new Float32Array(part.normals.flat())))
        .setAttribute('TEXCOORD_0', accessor('VEC2', new Float32Array(part.uvs.flat())))
        .setAttribute('JOINTS_0', accessor('VEC4', joints))
        .setAttribute('WEIGHTS_0', accessor('VEC4', weights).setNormalized(true)),
    );
  }
  // A vertex is held in the frame of its bone, so nothing has to be taken back out of it.
  const names = [
    BONES.body,
    BONES.abdomen,
    ...BONES.fangs,
    ...BONES.palps,
    ...BONES.legs.flat(),
  ];
  const identity = names.flatMap(() => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  const skin = document
    .createSkin('spider')
    .setInverseBindMatrices(accessor('MAT4', new Float32Array(identity)));
  const root = document.createNode('spider');
  const armature = document.createNode('bones');
  root.addChild(armature);
  restPose().forEach(([at, turn], i) => {
    const bone = document.createNode(names[i]).setTranslation(at).setRotation(turn);
    armature.addChild(bone);
    skin.addJoint(bone);
  });
  skin.setSkeleton(armature);
  root.addChild(document.createNode('hide').setMesh(mesh).setSkin(skin));
  document.createScene('spider').addChild(root);
  const io = new NodeIO().registerExtensions([EXTTextureWebP]);
  return { glb: Buffer.from(await io.writeBinary(document)), triangles };
}

const { glb, triangles } = await spiderGlb();
await writeFile(join(import.meta.dirname, 'spider.glb'), glb);
console.log(`spider.glb: ${String(triangles)} triangles, ${String(glb.length)} bytes`);
