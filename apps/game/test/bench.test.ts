import { hashSim } from '@mastema/sim';
import { FakeWorld } from '@mastema/sim/testing';
import * as pc from 'playcanvas';
import { describe, expect, it } from 'vitest';

import { BURNABLES, entry, PIECES, ROOMS } from '../src/content';
import { attachBench, type BenchPage } from '../src/debug/bench';
import { scripted, setupOfShot, SHOTS } from '../src/debug/shots';
import { createDuel } from '../src/duel';
import { dungeonOf } from '../src/dungeon';
import { worldBoxesOf } from '../src/world/pieces';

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
const world = new FakeWorld(worldBoxesOf(room, PIECES, BURNABLES));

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

  // The first frames of a run build shaders and may take seconds, in which nothing moves yet.
  it('measures nothing before the run has begun', async () => {
    const { app, frame } = pretendApp();
    let asked = 0;
    let begin = (): void => undefined;
    const begun = new Promise<void>((resolve) => {
      begin = resolve;
    });
    attachBench({
      app,
      duel: createDuel({ room, seed: 1, world }),
      player: undefined,
      page,
      begun,
      finished: () => {
        asked += 1;
        return Promise.resolve();
      },
    });

    frame();
    frame();
    expect(asked).toBe(0);

    begin();
    await begun;
    frame();
    expect(asked).toBe(1);
  });

  it('walks the way of a shot, and no square', () => {
    const shot = SHOTS['dungeon-nave'];
    if (shot?.dungeon === undefined) throw new Error('There is no shot of the nave');
    const dungeon = dungeonOf(shot.dungeon).room;
    const run = (measured: boolean) => {
      const duel = createDuel({
        room: dungeon,
        seed: shot.seed,
        world: new FakeWorld(worldBoxesOf(dungeon, PIECES, BURNABLES)),
        adapt: setupOfShot(shot),
      });
      const once = scripted(duel, shot);
      if (measured) {
        const { app } = pretendApp();
        attachBench({ app, duel, player: 0, shot, page, finished: () => Promise.resolve() });
      }
      // Well past the first side of the square, and into the second leg of the way.
      for (let tick = 0; tick < 200; tick++) once();
      return duel.sim;
    };

    const [alone, measured] = [run(false), run(true)];

    expect(hashSim(measured)).toBe(hashSim(alone));
    // Up the first stair, which climbs towards −x from where he starts.
    expect(measured.characters[0]?.position.x).toBeLessThan(33);
    expect(measured.characters[0]?.position.y).toBeGreaterThan(0.5);
  });
});
