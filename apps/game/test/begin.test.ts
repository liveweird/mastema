import { describe, expect, it } from 'vitest';

import { createBeginning } from '../src/begin';
import type { Start } from '../src/loop';

/**
 * A beginning on an app that only notes what is asked of it. `build` and the GPU are done a moment
 * later, so that what does not wait for them shows in the order.
 */
function beginning({ paused = false, build = () => Promise.resolve() } = {}) {
  const order: string[] = [];
  const attached: ((seconds: number) => void)[] = [];
  let drawn: () => void = () => undefined;
  const app = {
    once: (_name: 'postrender', then: () => void) => {
      drawn = then;
    },
    on: (name: 'update', update: (seconds: number) => void) => {
      order.push(`${name} attached`);
      attached.push(update);
    },
    set renderNextFrame(wanted: boolean) {
      if (!wanted) return;
      order.push('frame');
      drawn();
    },
  };
  const start: Start = {
    update: () => undefined,
    begin: () => {
      order.push('begin');
    },
  };
  const made = createBeginning(app, {
    finished: async () => {
      await Promise.resolve();
      order.push('gpu done');
    },
    build: async () => {
      order.push('build');
      await build();
    },
    start: paused ? undefined : start,
    autoDraw: {
      built: () => {
        order.push('built');
      },
    },
    told: (step, share) => {
      order.push(share === undefined ? step : `${step} ${String(share)}`);
    },
  });
  return { ...made, order, attached, start };
}

/** Lets all that is due happen. */
const settled = () => new Promise<void>((resolve) => setImmediate(resolve));

describe('the beginning of a picture', () => {
  it('builds, then lets the run be updated, draws two frames and begins it', async () => {
    const { run, begun, order, attached, start } = beginning();

    run();
    await begun;

    expect(order).toEqual([
      'shaders',
      'build',
      'frames',
      'update attached',
      'built',
      'frame',
      'gpu done',
      'frames 0.5',
      'frame',
      'gpu done',
      'begin',
    ]);
    expect(attached).toEqual([start.update]);
  });

  it('draws one frame and begins nothing where the page is paused', async () => {
    const { run, begun, order, attached } = beginning({ paused: true });

    run();
    await begun;

    expect(order).toEqual(['shaders', 'build', 'frames', 'built', 'frame', 'gpu done']);
    expect(attached).toEqual([]);
  });

  // The engine builds on its ticks, so nothing is built before the app runs.
  it('does nothing before it is run, and nothing more before the build is done', async () => {
    let done: () => void = () => undefined;
    const build = () =>
      new Promise<void>((resolve) => {
        done = resolve;
      });
    const { run, begun, order } = beginning({ build });

    await settled();
    expect(order).toEqual([]);

    run();
    await settled();
    expect(order).toEqual(['shaders', 'build']);

    done();
    await begun;
    expect(order.at(-1)).toBe('begin');
  });

  it('draws a frame when asked, and is done with it when the GPU is', async () => {
    const { renderFrame, order } = beginning();

    await renderFrame();

    expect(order).toEqual(['frame', 'gpu done']);
  });
});
