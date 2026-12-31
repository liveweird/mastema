import { hashSim, type Sim, type SimEvent } from '@mastema/sim';
import { FakeWorld } from '@mastema/sim/testing';
import * as pc from 'playcanvas';
import { describe, expect, it, vi } from 'vitest';

import { BURNABLES, entry, FEEL, PIECES, ROOMS } from '../src/content';
import { createDebugHook } from '../src/debug-hook';
import { createDuel, createFight } from '../src/duel';
import { cameraPlace } from '../src/render/camera';
import { createDoorView, leafStandings } from '../src/scene/doors';
import { addShadowProxies } from '../src/scene/shadow-proxies';
import { boxesOf } from '../src/world/pieces';
import { headlessApp } from './headless';

const room = entry(ROOMS, 'duel');
const world = new FakeWorld(boxesOf(room, PIECES, BURNABLES));

/** A hook on a fight with a pretend picture, which writes down what it is told to draw. */
function pretendGame(paused: boolean) {
  const log: string[] = [];
  const duel = createDuel({ room, seed: 1, world });
  const renderFrame = async (): Promise<void> => {
    const drawn = duel.sim.tick;
    // Drawing takes a while, so calls that did not wait for each other would mix.
    await new Promise((resolve) => setTimeout(resolve, 1));
    log.push(`drew ${String(drawn)}`);
  };
  const hook = createDebugHook({
    backend: 'webgpu',
    paused,
    duel,
    draw: () => {
      log.push(`at ${String(duel.sim.tick)}`);
    },
    renderFrame,
    begun: renderFrame(),
    framesDrawn: () => log.length,
  });
  return { hook, log, duel };
}

describe('fire', () => {
  it('refuses in a game that was opened without spare fires', async () => {
    const { hook } = pretendGame(true);

    await expect(hook.fire(0, { x: 0, y: 1, z: 0 })).rejects.toThrow('fires=3');
  });
});

const walkWest = { kind: 'move', character: 0, x: -1, z: 0, pace: 'walk' } as const;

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
    await expect(hook.run(1)).rejects.toThrow('paused=1');
    expect(hook.tick).toBe(0);
  });
});

describe('run', () => {
  it('moves the run on and draws nothing', async () => {
    const { hook, log } = pretendGame(true);
    await hook.ready;

    await hook.run(120);

    expect(hook.tick).toBe(120);
    expect(log).toEqual(['drew 0']);
  });

  it('waits its turn behind a frame', async () => {
    const { hook, log } = pretendGame(true);

    await Promise.all([hook.frame(10), hook.run(30), hook.frame(30)]);

    expect(log).toEqual(['drew 0', 'at 10', 'drew 10', 'at 30', 'drew 30']);
  });
});

describe('play', () => {
  it('gives its commands on the next tick, in the order of the calls', async () => {
    const { hook, duel } = pretendGame(true);

    // Without waiting: the first run must not see the commands that follow it.
    await Promise.all([hook.run(10), hook.play([walkWest]), hook.run(20)]);

    expect(duel.sim.characters[0]?.position.x).toBeCloseTo(7 - 10 * (3.3 / 60), 9);
  });

  it('works while the game runs by itself', async () => {
    const { hook, duel } = pretendGame(false);

    await hook.play([walkWest]);
    duel.tick();

    expect(duel.sim.characters[0]?.position.x).toBeLessThan(7);
  });
});

describe('state, hash and events', () => {
  it('describes every character as plain data, which the run does not change later', async () => {
    const { hook, duel } = pretendGame(true);
    await hook.play([walkWest]);
    await hook.run(1);

    const state = hook.state();
    await hook.run(2);

    expect(state.tick).toBe(1);
    expect(JSON.parse(JSON.stringify(state))).toEqual(state);
    expect(state.characters).toHaveLength(2);
    expect(state.characters[0]).toMatchObject({
      id: 0,
      character: 'warrior',
      control: 'player',
      position: { x: 7 - 3.3 / 60, y: 0, z: 0 },
      intent: { move: { x: -1, z: 0 }, pace: 'walk', guard: false },
      noise: 6,
      dead: false,
      combat: {},
      // They start with a pillar between them.
      senses: { noticed: [], post: { x: 7, y: 0, z: 0 } },
    });
    expect(state.characters[0]?.brain).toHaveProperty('random');
    expect(duel.sim.tick).toBe(2);
  });

  it('gives the hash of the run', async () => {
    const { hook } = pretendGame(true);
    await hook.run(30);

    const alone = createFight(room, 1, world);
    const same = createDuel({ room, seed: 1, world });
    for (let tick = 0; tick < 30; tick++) same.tick();

    expect(hook.hash()).toBe(hashSim(same.sim));
    expect(hook.hash()).not.toBe(hashSim(alone));
  });

  it('keeps every event of the fight with its tick, until a restart', () => {
    const duel = createDuel({ room, seed: 1, world });
    const listening = vi.spyOn(duel, 'listen');
    const hook = createDebugHook({
      backend: 'webgpu',
      paused: true,
      duel,
      draw: () => undefined,
      renderFrame: () => Promise.resolve(),
      begun: Promise.resolve(),
      framesDrawn: () => 0,
    });
    const listener = listening.mock.calls[0]?.[0];
    // No rule gives an event yet, so these ticks are pretended. The list is filled again each tick.
    const events: SimEvent[] = [];
    const tickWith = (tick: number, event: SimEvent): void => {
      events.length = 0;
      events.push(event);
      listener?.ticked?.({ tick, events } as unknown as Sim, []);
    };

    const ended = { kind: 'ended', winner: null } as const;
    const died = { kind: 'died', character: 1, by: 0, at: { x: 0, y: 0, z: 0 } } as const;
    tickWith(4, ended);
    const early = hook.events();
    tickWith(9, died);

    expect(early).toEqual([{ tick: 4, ...ended }]);
    expect(hook.events()).toEqual([
      { tick: 4, ...ended },
      { tick: 9, ...died },
    ]);

    duel.restart();

    expect(hook.events()).toEqual([]);
  });
});

describe('what the hook says of the picture', () => {
  const parts = {
    backend: 'webgpu',
    paused: true,
    duel: createDuel({ room, seed: 1, world }),
    draw: () => undefined,
    renderFrame: () => Promise.resolve(),
    begun: Promise.resolve(),
    framesDrawn: () => 0,
  };

  it('is where on the canvas a point is seen, as shares from its top left corner', () => {
    const { eye, target } = cameraPlace(room);
    const hook = createDebugHook({ ...parts, camera: { view: { eye, target }, aspect: 16 / 9 } });

    const middle = hook.screenOf(target.x, target.y, target.z);
    expect(middle?.x).toBeCloseTo(0.5, 9);
    expect(middle?.y).toBeCloseTo(0.5, 9);
    expect(hook.screenOf(target.x, target.y + 1, target.z)?.y).toBeLessThan(0.5);
    // As far behind the camera as the target is before it.
    expect(
      hook.screenOf(2 * eye.x - target.x, 2 * eye.y - target.y, 2 * eye.z - target.z),
    ).toBeNull();
  });

  it('is nothing until a slice of M2 answers', () => {
    const hook = createDebugHook(parts);

    expect(hook.screenOf(0, 0, 0)).toBeNull();
    expect(hook.shown()).toBeNull();
    expect(hook.casting()).toBeNull();
    expect(hook.doors()).toBeNull();
    expect(hook.treasures()).toBeNull();
    expect(hook.finds()).toBeNull();
    expect(hook.bench()).toBeNull();
  });

  it('is what the picture answers once it does', () => {
    const shown = [{ id: 1, share: 0.5, mark: 'heard', at: null }] as const;
    const hook = createDebugHook({ ...parts, reports: { shown: () => shown } });

    expect(hook.shown()).toEqual(shown);
    expect(hook.casting()).toBeNull();
  });
});

describe('recording and replay', () => {
  it('runs the fight of a file again and leaves the one on screen alone', async () => {
    const { hook } = pretendGame(true);
    await hook.play([walkWest]);
    await hook.run(90);
    const file = hook.recording();
    const hash = hook.hash();
    await hook.run(100);
    const now = hook.hash();

    const result = await hook.replay(file);

    expect(result.ticks).toBe(90);
    expect(hash).not.toBe(now);
    expect(hook.hash()).toBe(now);
    expect(hook.tick).toBe(100);
    // The first ran without Jolt, in a world of the same boxes: too short a fight to tell them apart.
    expect(result).toEqual({ ticks: 90, hash, differsAt: null });
  });
});

describe('the doors, as the hook tells of them', () => {
  it('tells of each door whether it is shut and how far its leaves are drawn back', () => {
    const doors = entry(ROOMS, 'doors');
    const app = headlessApp();
    addShadowProxies(app, [], []);
    const duel = createDuel({
      room: doors,
      seed: 1,
      world: new FakeWorld(boxesOf(doors, PIECES, BURNABLES)),
    });
    const leaves = leafStandings(doors.doorways).map(() => {
      const place = new pc.Entity();
      app.root.addChild(place);
      return { place, setOpacity: () => undefined };
    });
    const view = createDoorView(app, duel, doors.doorways, leaves, entry(FEEL, 'standard').door);
    const hook = createDebugHook({
      backend: 'webgpu',
      paused: true,
      duel,
      draw: () => undefined,
      renderFrame: () => Promise.resolve(),
      begun: Promise.resolve(),
      framesDrawn: () => 0,
      reports: { doors: view.shown },
    });
    view.follow(1);

    expect(hook.doors()).toEqual([{ shut: true, share: 0 }]);
    // A copy, which the picture does not change later.
    expect(hook.doors()).not.toBe(hook.doors());
  });
});
