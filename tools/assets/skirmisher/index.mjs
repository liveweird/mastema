// The source character supplies only its armature, sockets and motion. The body,
// hand-held meshes and all the artwork on them are made here.
import { PropertyType } from '@gltf-transform/core';
import { KHRMaterialsSpecular } from '@gltf-transform/extensions';
import { prune, weld } from '@gltf-transform/functions';

import { bodyOf } from './body.mjs';
import { lowGuard } from './idle.mjs';
import { headOf } from './head.mjs';
import { knifeOf, bucklerOf } from './gear.mjs';
import { surface } from './mesh.mjs';
import { paint } from './paint.mjs';

export async function skirmisher(io, source) {
  const doc = await io.readBinary(new Uint8Array(source));
  const root = doc.getRoot();
  const named = (name) => root.listNodes().find((n) => n.getName() === name);
  const body = named('Rogue_Body').setName('Skirmisher');
  const knife = named('Knife');
  const shield = named('Knife_Offhand').setName('Buckler');
  for (const node of root.listNodes()) {
    if (node.getMesh() && ![body, knife, shield].includes(node)) node.dispose();
  }
  for (const object of [...root.listMeshes(), ...root.listMaterials(), ...root.listTextures()])
    object.dispose();
  lowGuard(doc);
  const maps = await paint();
  const texture = (name) => doc.createTexture(name).setMimeType('image/png').setImage(maps[name]);
  const arm = texture('arm');
  // Keep the dusty skin matte beside a torch. The metalness map still lets
  // the blade edge, buckle and rivets catch the light.
  const specular = doc
    .createExtension(KHRMaterialsSpecular)
    .createSpecular()
    .setSpecularFactor(0.26);
  const material = doc
    .createMaterial('Gallows hide')
    .setExtension('KHR_materials_specular', specular)
    .setBaseColorTexture(texture('colour'))
    .setNormalTexture(texture('normal'))
    .setMetallicRoughnessTexture(arm)
    .setOcclusionTexture(arm);
  const bones = new Map(
    body
      .getSkin()
      .listJoints()
      .map((joint, index) => [joint.getName(), index]),
  );
  for (const [node, build] of [
    [body, [bodyOf, headOf]],
    [knife, [knifeOf]],
    [shield, [bucklerOf]],
  ]) {
    const mesh = surface();
    for (const sculpt of build) sculpt(mesh);
    node.setMesh(
      doc
        .createMesh(node.getName())
        .addPrimitive(mesh.finish(doc, material, node === body ? bones : null)),
    );
  }
  await doc.transform(
    prune({ propertyTypes: [PropertyType.ACCESSOR], keepAttributes: true }),
    weld(),
  );
  return io.writeBinary(doc);
}
