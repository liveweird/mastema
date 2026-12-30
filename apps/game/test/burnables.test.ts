// The things that burn, as the game has them: their setup, their line over the bars, their sounds
// and how they are drawn (docs/design/light.md#things-that-burn, look.md). Their rules are tested in
// packages/sim/test/combat/burnables.test.ts.
import type { Room } from '@mastema/contracts';
import { burnableOf, type FireStage, hashSim, secondsToTicks, vitalsOf } from '@mastema/sim';
import { FakeWorld } from '@mastema/sim/testing';
import * as pc from 'playcanvas';
import { describe, expect, it, vi } from 'vitest';

import { BURNABLES, CHARACTERS, entry, FEEL, PIECES, ROOMS } from '../src/content';
import { scripted, SHOTS } from '../src/debug/shots';
import { createDuel, setupOf } from '../src/duel';
import { dungeonOf } from '../src/dungeon';
import { createHudReader } from '../src/hud/state';
import type { FlameView } from '../src/render/flame-view';
import type { SpeckView } from '../src/render/speck-view';
import { createPlayerView } from '../src/render/view';
import { catchUp } from '../src/save/catch-up';
import { createBurnableView } from '../src/scene/burnables';
import type { DrawnPiece } from '../src/scene/pieces';
import { boxesOf, burnablePiecesOf } from '../src/world/pieces';

const ROOM: Room = entry(ROOMS, 'fire');
const VIEW = entry(FEEL, 'standard').view;
const boxes = boxesOf(ROOM, PIECES, BURNABLES);
const world = () => new FakeWorld(boxes);
/** Its barrels, in its order: the one alone, two 2 m apart, and one at a wall. */
const [LONE, FIRST, SECOND, WALL] = [0, 1, 2, 3];
const shot = entry(SHOTS, 'fire-charred');
const BURNS = secondsToTicks(entry(BURNABLES, 'barrel').lasts);

/** The run of the shot, which sets three of the barrels alight, one after another. */
function run() {
  const duel = createDuel({ room: ROOM, seed: shot.seed, world: world() });
  const next = scripted(duel, shot);
  const until = (done: () => boolean): void => {
    while (!done()) {
      if (duel.sim.tick >= shot.tick) throw new Error('The shot ends before that');
      next();
    }
  };
  const to = (tick: number): void => {
    until(() => duel.sim.tick >= tick);
  };
  const stages = (): FireStage[] =>
    ROOM.burnables.map((_, thing) => burnableOf(duel.sim, thing)?.stage ?? expect.fail());
  const caught = (thing: number): number => burnableOf(duel.sim, thing)?.since ?? expect.fail();
  return { duel, until, to, stages, caught };
}

describe('the setup of a room with things that burn', () => {
  it('has them with the height of their pieces, and the rules of them', () => {
    const setup = setupOf(ROOM, 1);

    expect(setup.burnables).toHaveLength(ROOM.burnables.length);
    expect(setup.burnables?.[0]).toMatchObject({
      kind: entry(BURNABLES, 'barrel'),
      position: ROOM.burnables[0]?.position,
      height: 1,
    });
    expect(setup.rules.combat.fire).toBeDefined();
  });

  it('has their boxes among those of the room, 0.7 m across, 1 m high and in the floor', () => {
    const without = boxesOf({ ...ROOM, burnables: [] }, PIECES, BURNABLES);

    // Each is a box that its model fills, on a low one that stands in the floor.
    expect(boxes.slice(without.length)).toEqual(
      ROOM.burnables.flatMap(({ position }) => [
        {
          centre: { ...position, y: 0.025 },
          size: { x: 0.6, y: 0.15, z: 0.6 },
          filled: false,
          stone: 'none',
        },
        {
          centre: { ...position, y: 0.525 },
          size: { x: 0.7, y: 0.95, z: 0.7 },
          filled: true,
          stone: 'none',
        },
      ]),
    );
    expect(() => boxesOf(ROOM, PIECES)).toThrow("no thing that burns 'barrel'");
  });

  it('has neither key nor rules of them in a room without, or in a dungeon', () => {
    for (const room of [entry(ROOMS, 'duel'), entry(ROOMS, 'web'), dungeonOf(1).room]) {
      const setup = setupOf(room, 1);
      expect(Object.keys(setup)).not.toContain('burnables');
      expect(setup.rules.combat.fire).toBeUndefined();
    }
  });
});

describe('the run of the room of fire', () => {
  it('sets three alight by the hand, which burn out, and leaves the fourth whole', () => {
    const { duel, to, stages } = run();

    to(SHOTS['fire-burning']?.tick ?? 0);
    expect(stages()).toEqual(['burning', 'burning', 'burning', 'whole']);
    to(shot.tick);
    expect(stages()).toEqual(['burnt', 'burnt', 'burnt', 'whole']);
    expect(vitalsOf(duel.sim, 0).health).toBe(entry(CHARACTERS, 'warrior').health);
  });

  it('is taken up as it was when it is saved while they burn', async () => {
    const saved = run();
    saved.to(SHOTS['fire-burning']?.tick ?? 0);
    const recording = saved.duel.recording();
    const again = createDuel({ room: ROOM, seed: shot.seed, world: world() });

    const wrong = await catchUp({
      duel: again,
      recording,
      now: () => 0,
      breathe: () => Promise.resolve(),
      progress: () => undefined,
    });

    expect(wrong).toBeNull();
    expect(hashSim(again.sim)).toBe(hashSim(saved.duel.sim));
    const ticks = (count: number): void => {
      for (let tick = 0; tick < count; tick++) {
        saved.duel.tick();
        again.tick();
      }
    };
    ticks(BURNS);
    expect(hashSim(again.sim)).toBe(hashSim(saved.duel.sim));
  });
});

describe('the things that burn as they are drawn', () => {
  const numbers = entry(FEEL, 'standard').burnable;

  function drawn() {
    const made = run();
    const meshes = ROOM.burnables.map(() => ({ setParameter: vi.fn() }));
    const pieces = burnablePiecesOf(ROOM, BURNABLES).map(
      (standing, i) =>
        ({
          standing,
          setOpacity: vi.fn(),
          parts: [{ mesh: meshes[i], surface: { whole: { diffuse: new pc.Color(1, 1, 1) } } }],
        }) as unknown as DrawnPiece,
    );
    const view = createBurnableView(made.duel, ROOM, boxes, pieces, numbers);
    /** Draws a frame, and says how many tongues and embers it had. */
    const frame = (part = 1) => {
      const tongues = vi.fn();
      const embers = vi.fn();
      view.add(
        { add: tongues } as unknown as FlameView,
        { add: embers } as unknown as SpeckView,
        made.duel.sim.tick,
        part,
      );
      return { tongues: tongues.mock.calls.length, embers: embers.mock.calls.length };
    };
    /** The red that the mesh of a thing was last drawn with. */
    const red = (thing: number): number => {
      const colour = meshes[thing]?.setParameter.mock.lastCall?.[1] as Float32Array | undefined;
      return colour?.[0] ?? expect.fail();
    };
    const of = (thing: number) => view.shown()[thing] ?? expect.fail();
    return { ...made, view, pieces, meshes, frame, red, of };
  }

  it('are whole at first: as their models, with no flame and no ember', () => {
    const { frame, red, view, meshes } = drawn();

    expect(frame()).toEqual({ tongues: 0, embers: 0 });
    frame();

    expect(view.shown()).toEqual(
      ROOM.burnables.map(() => ({ stage: 'whole', charred: 0, flames: 0 })),
    );
    expect(red(LONE)).toBeCloseTo(1);
    // Nothing is written again while nothing changes.
    expect(meshes[LONE]?.setParameter).toHaveBeenCalledTimes(1);
  });

  it('stand in flames and throw up embers as they burn, and turn black', () => {
    const { until, to, caught, frame, red, of, stages } = drawn();
    until(() => stages()[SECOND] === 'burning');
    to(caught(SECOND) + secondsToTicks(numbers.chars) / 2);

    const { tongues, embers } = frame();

    expect(of(SECOND).flames).toBeGreaterThan(0);
    expect(of(SECOND).charred).toBeCloseTo(0.5);
    expect(red(SECOND)).toBeLessThan(1);
    expect(red(SECOND)).toBeGreaterThan(numbers.charred[0]);
    expect(tongues).toBe(of(FIRST).flames + of(SECOND).flames);
    expect(embers).toBeGreaterThan(0);
    expect(of(WALL)).toEqual({ stage: 'whole', charred: 0, flames: 0 });
  });

  it('stay black once burnt, with no flame', () => {
    const { to, frame, red, of } = drawn();
    to(shot.tick);

    expect(frame()).toEqual({ tongues: 0, embers: 0 });

    expect(of(LONE)).toEqual({ stage: 'burnt', charred: 1, flames: 0 });
    expect(red(LONE)).toBeCloseTo(numbers.charred[0]);
    expect(of(WALL).charred).toBe(0);
  });

  it('draws no flame of one that the cut has taken, and says so to the piece', () => {
    const { until, stages, frame, of, view, pieces } = drawn();
    until(() => stages()[SECOND] === 'burning');

    view.walls[SECOND]?.setOpacity(0);
    frame();

    expect(pieces[SECOND]?.setOpacity).toHaveBeenCalledWith(0);
    expect(of(SECOND).flames).toBe(0);
  });

  it('never adds more than it says it may', () => {
    const { to, frame, view } = drawn();
    to(SHOTS['fire-burning']?.tick ?? 0);

    const { tongues, embers } = frame();

    expect(tongues).toBeLessThanOrEqual(view.most);
    expect(embers).toBeLessThanOrEqual(view.specks);
    expect(view.walls).toHaveLength(ROOM.burnables.length);
  });

  it('fails for a piece that is not there', () => {
    const made = run();
    expect(() => createBurnableView(made.duel, ROOM, boxes, [], numbers)).toThrow('not there');
  });
});

describe('the Warrior before a barrel', () => {
  const WARRIOR = 0;
  /** The room with him a metre before the first of the two, facing it, his torch lit or not. */
  function before(lit: boolean) {
    const spawn = ROOM.spawns[0] ?? expect.fail();
    const at = ROOM.burnables[FIRST]?.position ?? expect.fail();
    const room: Room = {
      ...ROOM,
      lights: ROOM.lights.map((light, i) => (i === 0 ? { ...light, lit } : light)),
      spawns: [{ ...spawn, position: { ...at, z: at.z - 1 }, facing: 90 }],
    };
    const duel = createDuel({ room, seed: 1, world: world() });
    const read = createHudReader(duel, WARRIOR, createPlayerView(duel, WARRIOR, VIEW));
    duel.tick();
    return { duel, read };
  }

  it('is offered to set it alight, over the bars, with a lit torch', () => {
    expect(before(true).read().hand.text).toBe('Set the barrel alight');
  });

  it('can do nothing at it without one', () => {
    const { duel, read } = before(false);
    expect(read().hand.text).toBeNull();

    duel.play([{ kind: 'interact', character: WARRIOR }]);
    for (let tick = 0; tick < 120; tick++) duel.tick();

    expect(burnableOf(duel.sim, FIRST)?.stage).toBe('whole');
  });

  it('has its light drawn where it burns on the tick on which it catches, not on its way there', () => {
    const { duel } = before(true);
    duel.play([{ kind: 'interact', character: WARRIOR }]);
    while (burnableOf(duel.sim, FIRST)?.stage !== 'burning') {
      if (duel.sim.tick > 120) throw new Error('It does not catch');
      duel.tick();
    }
    const { flame, light } = burnableOf(duel.sim, FIRST) ?? expect.fail();
    // Until then it waited, dark, by the flame of the first thing of the room.
    expect(burnableOf(duel.sim, LONE)?.flame).not.toEqual(flame);

    for (const part of [0, 0.5, 1]) {
      expect(duel.lightBetween(light, part, { x: 0, y: 0, z: 0 })).toEqual(flame);
    }
  });
});
