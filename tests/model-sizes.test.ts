// How large the model browser takes each piece to be, by which it sets its camera and its lights
// (apps/game/src/models/sizes.ts): that is how large the model is.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { getBounds, type NodeIO } from '@gltf-transform/core';
import { beforeAll, describe, expect, it } from 'vitest';

import { entry, PIECES } from '../apps/game/src/content';
import { DRAWN, pieceBounds } from '../apps/game/src/models/sizes';
import { createIO } from '../tools/assets/gltf.mjs';

const assets = join(import.meta.dirname, '../assets');

let io: NodeIO;
beforeAll(async () => {
  io = await createIO();
});

async function modelBounds(piece: string) {
  const bytes = readFileSync(join(assets, entry(PIECES, piece).model));
  const document = await io.readBinary(new Uint8Array(bytes));
  const scene = document.getRoot().listScenes()[0];
  if (!scene) throw new Error(`The model of '${piece}' has no scene`);
  return getBounds(scene);
}

const standing = (piece: string) => ({ piece, position: { x: 0, y: 0, z: 0 }, turn: 0 }) as const;

describe('the size of a piece in the model browser', () => {
  it.each(Object.keys(DRAWN))('is that of the model of %s', async (piece) => {
    const { min, max } = await modelBounds(piece);
    const size = pieceBounds(standing(piece));

    for (const [at, axis] of (['x', 'y', 'z'] as const).entries()) {
      expect(Math.abs(size.min[axis] - (min[at] ?? 0)), axis).toBeLessThan(0.02);
      expect(Math.abs(size.max[axis] - (max[at] ?? 0)), axis).toBeLessThan(0.02);
    }
  });

  // By its boxes, or by the table for one that has none. What is under its foot is not seen.
  it.each(Object.keys(PIECES))('is close to that of the model of %s', async (piece) => {
    const { min, max } = await modelBounds(piece);
    const size = pieceBounds(standing(piece));
    const sunk = piece === 'stair-down';

    for (const [at, axis] of (['x', 'y', 'z'] as const).entries()) {
      const foot = axis === 'y' && !sunk ? 0 : -Infinity;
      expect(
        Math.abs(Math.max(size.min[axis], foot) - Math.max(min[at] ?? 0, foot)),
        axis,
      ).toBeLessThan(0.25);
      expect(Math.abs(size.max[axis] - (max[at] ?? 0)), axis).toBeLessThan(0.25);
    }
  });
});
