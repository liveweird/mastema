import type { NodeIO } from '@gltf-transform/core';

export function deliveredCharacter(
  io: NodeIO,
  bytes: Uint8Array,
  clips: ReadonlySet<string>,
): Promise<Buffer>;
