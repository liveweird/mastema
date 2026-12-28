// Reads and writes GLB with meshopt compression.

import { Document, Logger, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { meshopt, reorder } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';

import { tangentsOf } from './pieces/mesh.mjs';

const quiet = new Logger(Logger.Verbosity.ERROR);

export async function createIO() {
  await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
  return new NodeIO()
    .setLogger(quiet)
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
}

/**
 * The GLB of one piece: one primitive for each material, with the material's name and nothing else,
 * for the game brings its own. Positions, normals and tangents are stored as whole numbers.
 */
export async function pieceGlb(io, id, mesh) {
  const document = new Document().setLogger(quiet);
  const buffer = document.createBuffer();
  const accessor = (type, array) =>
    document.createAccessor().setType(type).setArray(array).setBuffer(buffer);
  const solid = document.createMesh(id);
  for (const [material, part] of mesh.parts) {
    const Index = part.positions.length > 65535 ? Uint32Array : Uint16Array;
    const primitive = document
      .createPrimitive()
      .setMaterial(document.createMaterial(material).setMetallicFactor(0).setRoughnessFactor(0.9))
      .setIndices(accessor('SCALAR', new Index(part.indices)))
      .setAttribute('POSITION', accessor('VEC3', new Float32Array(part.positions.flat())))
      .setAttribute('NORMAL', accessor('VEC3', new Float32Array(part.normals.flat())))
      .setAttribute('TANGENT', accessor('VEC4', new Float32Array(tangentsOf(part).flat())))
      .setAttribute('TEXCOORD_0', accessor('VEC2', new Float32Array(part.uvs.flat())));
    solid.addPrimitive(primitive);
  }
  document.createScene(id).addChild(document.createNode(id).setMesh(solid));
  // UVs are in metres, far outside 0..1, so they stay floating point.
  await document.transform(
    meshopt({ encoder: MeshoptEncoder, level: 'medium', pattern: /^(POSITION|NORMAL|TANGENT)$/ }),
  );
  return Buffer.from(await io.writeBinary(document));
}

/** Takes every clip out but those that are named. Throws for one that is not there. */
export function keepClips(document, clips) {
  const missing = new Set(clips);
  for (const animation of document.getRoot().listAnimations()) {
    if (missing.delete(animation.getName())) continue;
    for (const part of [...animation.listChannels(), ...animation.listSamplers()]) part.dispose();
    animation.dispose();
  }
  if (missing.size > 0) throw new Error(`The file has no clip ${[...missing].join(', ')}`);
}

/** Writes a document that was read, compressed without losing anything. */
export async function compressedGlb(io, document) {
  document.setLogger(quiet);
  await document.transform(reorder({ encoder: MeshoptEncoder, target: 'size' }));
  document
    .createExtension(EXTMeshoptCompression)
    .setRequired(true)
    .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  return Buffer.from(await io.writeBinary(document));
}
