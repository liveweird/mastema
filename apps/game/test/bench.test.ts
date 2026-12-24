import { FakeWorld } from '@mastema/sim/testing';
import * as pc from 'playcanvas';
import { describe, expect, it } from 'vitest';

import { entry, PIECES, ROOMS } from '../src/content';
import { attachBench, type BenchPage } from '../src/debug/bench';
import { createDuel } from '../src/duel';
import { boxesOf } from '../src/world/pieces';

/** As much of an app of the engine as `render` and the benchmark ask for. */
function pretendApp() {
  const listeners = new Map<string, (() => void)[]>();
  const fire = (name: string): void => {
    for (const listener of listeners.get(name) ?? []) listener();
  };
  /** How many frames have been sent to the GPU. */
  let sent = 0;
  const app = {
    on: (name: string, listener: () => void) => {
      listeners.set(name, [...(listeners.get(name) ?? []), listener]);
    },
    fire,
    updateCanvasSize: () => undefined,
    root: { syncHierarchy: () => undefined },
    scene: { layers: {} },
    stats: { frame: {} },
    renderComposition: () => undefined,
    graphicsDevice: {
      frameStart: () => undefined,
      // Where the engine hands the frame's work to the GPU.
      frameEnd: () => {
        sent++;
      },
    },
  } as unknown as pc.AppBase;
  /** One tick of the engine: its own `render`, and then what its loop fires after it. */
  const frame = (): void => {
    pc.AppBase.prototype.render.call(app);
    fire('frameend');
  };
  return { app, frame, sent: () => sent };
}

const room = entry(ROOMS, 'duel');
const world = new FakeWorld(boxesOf(room, PIECES));

const page: BenchPage = { show: () => undefined, watch: () => undefined };

describe('the benchmark in the running game', () => {
  // Asked any sooner, the GPU would answer for the frame before.
  it('asks the GPU for each frame only once that frame has been sent to it', () => {
    const { app, frame, sent } = pretendApp();
    const asked: number[] = [];
    attachBench({
      app,
      duel: createDuel({ room, seed: 1, world }),
      player: undefined,
      page,
      finished: () => {
        asked.push(sent());
        return Promise.resolve();
      },
    });

    frame();
    frame();
    frame();

    expect(asked).toEqual([1, 2, 3]);
  });

  it('walks the player, and walks him again after a restart', () => {
    const { app } = pretendApp();
    const duel = createDuel({ room, seed: 1, world });
    attachBench({ app, duel, player: 0, page, finished: () => Promise.resolve() });
    const z = (): number => duel.sim.characters[0]?.position.z ?? Number.NaN;

    for (let tick = 0; tick < 10; tick++) duel.tick();
    expect(z()).toBeGreaterThan(0);

    duel.restart();
    duel.tick();

    expect(z()).toBeGreaterThan(0);
  });
});
