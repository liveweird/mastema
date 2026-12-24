import type { NodeIO } from '@gltf-transform/core';
import type { Mesh } from './pieces/index.mjs';

export function createIO(): Promise<NodeIO>;
export function pieceGlb(io: NodeIO, id: string, mesh: Mesh): Promise<Buffer>;
