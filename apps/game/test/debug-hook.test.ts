import { describe, expect, it } from 'vitest';

import { createDebugHook } from '../src/debug-hook';

/** A hook on a pretend game, which writes down what it is told to do. */
function pretendGame(paused: boolean) {
  const log: string[] = [];
  let tick = 0;
  const hook = createDebugHook({
    backend: 'webgpu',
    paused,
    renderFrame: async () => {
      const drawn = tick;
      // Drawing takes a while, so calls that did not wait for each other would mix.
      await new Promise((resolve) => setTimeout(resolve, 1));
      log.push(`drew ${String(drawn)}`);
    },
    framesDrawn: () => log.length,
    tick: () => tick,
    advanceTo: (to) => {
      if (to < tick) throw new Error('A run only goes forward');
      tick = to;
      log.push(`at ${String(to)}`);
    },
    lightLevelAt: () => 0,
  });
  return { hook, log };
}

describe('frame', () => {
  it('draws every tick it is asked for, in order, even when nobody waits', async () => {
    const { hook, log } = pretendGame(true);

    await Promise.all([hook.frame(10), hook.frame(20)]);

    expect(log).toEqual(['drew 0', 'at 10', 'drew 10', 'at 20', 'drew 20']);
  });

  it('still draws after a refused tick', async () => {
    const { hook, log } = pretendGame(true);
    await hook.frame(10);

    const refused = hook.frame(5);
    const next = hook.frame(11);

    await expect(refused).rejects.toThrow('A run only goes forward');
    await next;
    expect(log.slice(-2)).toEqual(['at 11', 'drew 11']);
  });

  it('refuses while the game runs by itself', async () => {
    const { hook } = pretendGame(false);

    await expect(hook.frame(1)).rejects.toThrow('paused=1');
    expect(hook.tick).toBe(0);
  });
});
