// What the model browser builds before it is ready (models/built.ts).
import * as pc from 'playcanvas';
import { describe, expect, it } from 'vitest';

import { buildStage } from '../src/models/built';
import { PRESETS } from '../src/models/lighting';

/** A build on an app that only notes what is asked of it. */
async function built(asked: { light: string; lamp: null }) {
  const order: string[] = [];
  const shares: number[] = [];
  await buildStage({
    app: {
      root: new pc.GraphNode(),
      precompile: () => {
        order.push('precompile');
        return Promise.resolve();
      },
    },
    enter: ({ light, lamp }) => {
      order.push(`${light}${lamp ? ' with the lamp' : ''}`);
    },
    draw: () => {
      order.push('draw');
    },
    asked,
    told: (share) => shares.push(share),
  });
  return { order, shares };
}

describe('the build of the model browser', () => {
  it('draws the stage under each preset, with the lamp out and lit, and then as asked', async () => {
    const { order, shares } = await built({ light: 'gloom', lamp: null });

    const each = PRESETS.flatMap(({ id }) =>
      [id, `${id} with the lamp`].flatMap((lights) => [lights, 'draw', 'precompile']),
    );
    expect(order).toEqual([...each, 'gloom', 'draw']);
    expect(shares).toEqual(shares.toSorted((a, b) => a - b));
    expect(shares.at(-1)).toBe(1);
  });
});
