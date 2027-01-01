// The things that burn, as the game has them: their setup, their line over the bars, their sounds
// and how they are drawn (docs/design/light.md#things-that-burn, look.md). Their rules are tested in
// packages/sim/test/combat/burnables.test.ts.
import type { Room } from '@mastema/contracts';
import {
  burnableOf,
  effectsOf,
  type FireStage,
  hashSim,
  type Point,
  secondsToTicks,
  vitalsOf,
} from '@mastema/sim';
import { FakeWorld } from '@mastema/sim/testing';
import * as pc from 'playcanvas';
import { describe, expect, it, vi } from 'vitest';

import { CLASSES } from '../src/classes';
import { BURNABLES, CHARACTERS, entry, FEEL, PIECES, ROOMS } from '../src/content';
import { scripted, setupOfShot, SHOTS } from '../src/debug/shots';
import { createDuel, setupOf, withClass } from '../src/duel';
import { dungeonOf } from '../src/dungeon';
import { createHudReader } from '../src/hud/state';
import type { FlameView } from '../src/render/flame-view';
import type { SpeckView } from '../src/render/speck-view';
import { createPlayerView } from '../src/render/view';
import { catchUp } from '../src/save/catch-up';
import { createBurnableView, type DrawnThing } from '../src/scene/burnables';
import type { DrawnPiece } from '../src/scene/pieces';
import { boxesOf, boxesOfPiece, burnablePiecesOf, worldBoxesOf } from '../src/world/pieces';

const ROOM: Room = entry(ROOMS, 'fire');
const VIEW = entry(FEEL, 'standard').view;
const boxes = boxesOf(ROOM, PIECES, BURNABLES);
const world = () => new FakeWorld(worldBoxesOf(ROOM, PIECES, BURNABLES));
/** Its barrels, in its order: the one alone, two 2 m apart, and one at a wall. */
const [LONE, FIRST, SECOND, WALL] = [0, 1, 2, 3];
/** Then the row of crates from one end, the pile and the two too far apart. */
const ROW = [4, 5, 6, 7, 8] as const;
const PILE = [9, 10, 11, 12] as const;
const PAIR = [13, 14] as const;
const shot = entry(SHOTS, 'fire-charred');
const BURNS = secondsToTicks(entry(BURNABLES, 'barrel').lasts);
const apart = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

/** The run of the shot, which sets three of the barrels alight, one after another. */
function run(of = shot) {
  const duel = createDuel({
    room: ROOM,
    seed: of.seed,
    world: world(),
    adapt: setupOfShot(of),
  });
  const next = scripted(duel, of);
  const until = (done: () => boolean): void => {
    while (!done()) {
      if (duel.sim.tick >= of.tick) throw new Error('The shot ends before that');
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

    // After them come the pools of the flasks that lie in the room.
    expect(setup.burnables).toHaveLength(ROOM.burnables.length + ROOM.finds.length);
    expect(setup.burnables?.[LONE]).toMatchObject({
      kind: entry(BURNABLES, 'barrel'),
      position: ROOM.burnables[LONE]?.position,
      height: 1,
      radius: 0.35,
    });
    expect(setup.burnables?.[ROW[0]]).toMatchObject({
      kind: entry(BURNABLES, 'crate'),
      height: 0.7,
      radius: 0.35,
    });
    expect(setup.rules.combat.fire).toBeDefined();
  });

  it('has their boxes among those of the room: 0.7 m across and down into the floor', () => {
    const without = boxesOf({ ...ROOM, burnables: [] }, PIECES, BURNABLES);
    // Each is a box that its model fills, on a low one that stands in the floor.
    const filled = { barrel: [0.525, 0.95], crate: [0.375, 0.65] } as const;

    expect(boxes.slice(without.length)).toEqual(
      ROOM.burnables.flatMap(({ kind, position }) => {
        const [y, high] = filled[kind as keyof typeof filled];
        return [
          {
            centre: { ...position, y: 0.025 },
            size: { x: 0.6, y: 0.15, z: 0.6 },
            filled: false,
            stone: 'none',
          },
          {
            centre: { ...position, y },
            size: { x: 0.7, y: high, z: 0.7 },
            filled: true,
            stone: 'none',
          },
        ];
      }),
    );
    expect(() => boxesOf(ROOM, PIECES)).toThrow("no thing that burns 'barrel'");
  });

  it('gives the world none of the boxes of what falls apart, and each thing its own', () => {
    const setup = setupOf(ROOM, 1);

    expect(setup.boxes).toEqual(boxesOf({ ...ROOM, burnables: [] }, PIECES, BURNABLES));
    const standing = burnablePiecesOf(ROOM, BURNABLES);
    expect(setup.burnables?.slice(0, ROOM.burnables.length).map(({ solid }) => solid)).toEqual(
      standing.map((piece) => boxesOfPiece(piece, PIECES)),
    );
    // A pool leaves nothing, and neither does a door.
    expect(setup.burnables?.at(-1)).not.toHaveProperty('solid');
    const doors = setupOf(entry(ROOMS, 'doors'), 1).burnables ?? expect.fail();
    expect(doors.length).toBeGreaterThan(0);
    for (const door of doors) expect(door).not.toHaveProperty('solid');
  });

  it('has no key of them in a room without, and rules of fire only for a pyre', () => {
    // Without the piles, doors and flasks that it has, its pyre alone is left to burn.
    const dungeon: Room = {
      ...dungeonOf(1).room,
      burnables: [],
      areas: [],
      doorways: [],
      finds: [],
    };
    expect(dungeon.lights.some(({ source }) => source === 'pyre')).toBe(true);
    for (const [room, burns] of [
      [entry(ROOMS, 'duel'), false],
      [entry(ROOMS, 'web'), false],
      [dungeon, true],
    ] as const) {
      const setup = setupOf(room, 1);
      expect(Object.keys(setup)).not.toContain('burnables');
      expect(setup.rules.combat.fire !== undefined).toBe(burns);
    }
  });
});

describe('the run of the room of fire', () => {
  it('sets three alight by the hand, which burn out, and leaves the fourth whole', () => {
    const { duel, to, stages } = run();

    to(SHOTS['fire-burning']?.tick ?? 0);
    const three = (stage: FireStage): FireStage[] =>
      ROOM.burnables.map((_, thing) => (thing <= SECOND ? stage : 'whole'));
    expect(stages()).toEqual(three('burning'));
    to(shot.tick);
    expect(stages()).toEqual(three('burnt'));
    expect(vitalsOf(duel.sim, 0).health).toBe(entry(CHARACTERS, 'warrior').health);
  });

  it('is taken up as it was when it is saved while they burn', async () => {
    const saved = run();
    saved.to(SHOTS['fire-burning']?.tick ?? 0);
    const recording = saved.duel.recording();
    const again = createDuel({
      room: ROOM,
      seed: shot.seed,
      world: world(),
      adapt: setupOfShot(shot),
    });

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

describe('the fire that spreads in the room', () => {
  const CRATE = entry(BURNABLES, 'crate');
  const WARMS = secondsToTicks(CRATE.warms);

  it('takes the row of crates one after another from the end that is set alight', () => {
    const { to, stages, caught } = run(entry(SHOTS, 'fire-row'));

    to(SHOTS['fire-row']?.tick ?? 0);

    const [first, second, third, fourth, fifth] = ROW.map((thing) => stages()[thing]);
    expect([first, second, third, fourth, fifth]).toEqual([
      'burning',
      'burning',
      'burning',
      'whole',
      'whole',
    ]);
    expect(ROW.slice(0, 3).map((thing) => caught(thing) - caught(ROW[0]))).toEqual([
      0,
      WARMS,
      2 * WARMS,
    ]);
    // Nothing else caught, neither the barrel alone nor the dummy's side of the room.
    expect(stages().filter((stage) => stage !== 'whole')).toHaveLength(3);
  });

  it('takes the pile after a torch that is thrown into it, and nothing outside it', () => {
    const { to, stages } = run(entry(SHOTS, 'fire-pile'));

    to(SHOTS['fire-pile']?.tick ?? 0);

    expect(PILE.map((thing) => stages()[thing])).toEqual(PILE.map(() => 'burning'));
    expect(stages().filter((stage) => stage !== 'whole')).toHaveLength(PILE.length);
  });

  it('lights three groups with the three spare lights', () => {
    const { duel, to, stages } = run(entry(SHOTS, 'fire-three'));

    to(SHOTS['fire-three']?.tick ?? 0);

    const lights = [LONE, FIRST, SECOND, ...PILE].map(
      (thing) => burnableOf(duel.sim, thing)?.light,
    );
    expect([LONE, FIRST, SECOND, ...PILE].map((thing) => stages()[thing])).not.toContain('whole');
    expect(new Set(lights).size).toBe(3);
    expect(lights).not.toContain(-1);
    // Two 2 m apart share one.
    expect(lights[1]).toBe(lights[2]);
    expect(PAIR.map((thing) => stages()[thing])).toEqual(['whole', 'whole']);
  });
});

describe('a thing that a blow scatters', () => {
  const scatter = entry(SHOTS, 'fire-scattered');
  const burst = entry(FEEL, 'standard').burnable.burst;

  it('has its flames gone at once, is black and bursts into embers that are soon dark', () => {
    const { duel, until, stages, caught, frame, of, view } = drawn(scatter);
    until(() => stages()[SECOND] === 'burnt');

    const first = frame();

    expect(burnableOf(duel.sim, SECOND)?.scattered).toBe(true);
    expect(of(SECOND)).toMatchObject({ stage: 'burnt', charred: 1, flames: 0 });
    expect(first).toEqual({ tongues: 0, embers: burst.embers });
    expect(view.specks).toBeGreaterThanOrEqual(ROOM.burnables.length * burst.embers);
    // Past the tick of the shot, so by the duel itself.
    const dark = caught(SECOND) + secondsToTicks(burst.seconds);
    while (duel.sim.tick < dark - 1) duel.tick();
    expect(frame(0.5).embers).toBeGreaterThan(0);
    while (duel.sim.tick < dark + 1) duel.tick();
    expect(frame()).toEqual({ tongues: 0, embers: 0 });
  });

  it('is in the picture of the shot while its embers fly, and he does not burn', () => {
    const { duel, to, stages, caught } = run(scatter);

    to(scatter.tick);

    expect(stages()[SECOND]).toBe('burnt');
    expect(scatter.tick - caught(SECOND)).toBeLessThan(secondsToTicks(burst.seconds) / 2);
    expect(vitalsOf(duel.sim, 0).health).toBe(entry(CHARACTERS, 'warrior').health);
    expect(effectsOf(duel.sim, 0)).toEqual([]);
  });
});

describe('a light that goes on from one thing to another', () => {
  it('is drawn on its way, between where it was a tick ago and where it is', () => {
    const { duel, to, stages } = run(entry(SHOTS, 'fire-pile'));
    to(SHOTS['fire-pile']?.tick ?? 0);
    expect(PILE.map((thing) => stages()[thing])).toContain('burning');
    const light = burnableOf(duel.sim, PILE[0])?.light ?? expect.fail();
    const at = () => ({ ...(duel.sim.lights[light]?.position ?? expect.fail()) });
    let before = at();
    // Until the crate by which it stands is burnt, and it goes on to the barrel.
    for (let tick = 0; tick < BURNS && at().x === before.x && at().z === before.z; tick++) {
      before = at();
      duel.tick();
    }
    const now = at();
    expect(now).not.toEqual(before);

    const drawnAt = duel.lightBetween(light, 0.5, { x: 0, y: 0, z: 0 });

    expect(drawnAt.x).toBeCloseTo((before.x + now.x) / 2, 9);
    expect(drawnAt.z).toBeCloseTo((before.z + now.z) / 2, 9);
  });
});

const numbers = entry(FEEL, 'standard').burnable;

/** The view of the things that burn of a duel in the room, with what it has its meshes be. */
function viewOf(duel: ReturnType<typeof run>['duel'], spreads: () => boolean = () => true) {
  const meshes = ROOM.burnables.map(() => ({ setParameter: vi.fn() }));
  const pieces = burnablePiecesOf(ROOM, BURNABLES).map(
    (standing, i) =>
      ({
        standing,
        setOpacity: vi.fn(),
        parts: [{ mesh: meshes[i], surface: { whole: { diffuse: new pc.Color(1, 1, 1) } } }],
      }) as unknown as DrawnPiece,
  );
  const view = createBurnableView(duel, ROOM, boxes, pieces, numbers, burnableOf, spreads);
  /** Draws a frame, and says how many tongues and embers it had. */
  const frame = (part = 1) => {
    const tongues = vi.fn();
    const embers = vi.fn();
    view.add(
      { add: tongues } as unknown as FlameView,
      { add: embers } as unknown as SpeckView,
      duel.sim.tick,
      part,
    );
    return { tongues: tongues.mock.calls.length, embers: embers.mock.calls.length };
  };
  /** A number of its material that the mesh of a thing was last drawn with. */
  const last = (thing: number, name: string): Float32Array => {
    const calls = meshes[thing]?.setParameter.mock.calls ?? [];
    const value = calls.findLast(([which]) => which === name)?.[1] as Float32Array | undefined;
    return value ?? expect.fail();
  };
  const red = (thing: number): number => last(thing, 'material_diffuse')[0] ?? expect.fail();
  /** The patch that chars: where on its boxes it begins, and how far over it has spread. */
  const patch = (thing: number) => {
    const [x = 0, y = 0, z = 0, reach = 0] = last(thing, 'charAt');
    return { x, y, z, reach };
  };
  /** The red that the patch gives off. */
  const gives = (thing: number): number => last(thing, 'charGlow')[0] ?? expect.fail();
  const of = (thing: number) => view.shown()[thing] ?? expect.fail();
  return { view, pieces, meshes, numbers, frame, last, red, patch, gives, of };
}

/** A shot of the room as it is played, with its view. */
function drawn(taken = shot, spreads: () => boolean = () => true) {
  const made = run(taken);
  return { ...made, ...viewOf(made.duel, spreads) };
}

describe('the things that burn as they are drawn', () => {
  const numbers = entry(FEEL, 'standard').burnable;

  it('are whole at first: as their models, with no flame and no ember', () => {
    const { frame, red, view, meshes } = drawn();

    expect(frame()).toEqual({ tongues: 0, embers: 0 });
    frame();

    expect(view.shown()).toEqual(
      ROOM.burnables.map(() => ({ stage: 'whole', charred: 0, glow: 0, flames: 0 })),
    );
    expect(red(LONE)).toBeCloseTo(1);
    // Nothing is written again while nothing changes: its colour and the three of its patch, once.
    expect(meshes[LONE]?.setParameter).toHaveBeenCalledTimes(4);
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
    expect(of(WALL)).toEqual({ stage: 'whole', charred: 0, glow: 0, flames: 0 });
  });

  it('stay black once burnt, with no flame', () => {
    const { to, frame, red, of } = drawn();
    to(shot.tick);

    expect(frame()).toEqual({ tongues: 0, embers: 0 });

    expect(of(LONE)).toEqual({ stage: 'burnt', charred: 1, glow: 0, flames: 0 });
    expect(red(LONE)).toBeCloseTo(numbers.charred[0]);
    expect(of(WALL).charred).toBe(0);
  });

  it('glow and give off embers as they warm, more the nearer they are to catching', () => {
    const { to, caught, until, stages, frame, of, gives, patch, red } = drawn(
      entry(SHOTS, 'fire-row'),
    );
    const next = ROW[1];
    until(() => stages()[ROW[0]] === 'burning');
    to(caught(ROW[0]) + secondsToTicks(entry(BURNABLES, 'crate').warms) / 3);
    const early = frame();
    const faint = of(next).glow;
    const small = patch(next).reach;
    expect(faint).toBeGreaterThan(0);
    expect(small).toBeGreaterThan(0);
    expect(of(ROW[2]).glow).toBe(0);
    expect(patch(ROW[2]).reach).toBe(0);

    to(caught(ROW[0]) + secondsToTicks(entry(BURNABLES, 'crate').warms) - 2);
    const late = frame();

    expect(of(next)).toMatchObject({ stage: 'whole', charred: 0, flames: 0 });
    expect(of(next).glow).toBeGreaterThan(faint);
    expect(patch(next).reach).toBeGreaterThan(small);
    expect(gives(next)).toBeGreaterThan(0);
    expect(gives(next)).toBeLessThanOrEqual(numbers.smoulder.glow);
    // The rest of the wood keeps its own look.
    expect(red(next)).toBeCloseTo(1);
    expect(late.embers).toBeGreaterThan(early.embers);
  });

  it('chars from the side of the flame that warms it, where it is nearest', () => {
    const { to, caught, until, stages, frame, patch, duel } = drawn(entry(SHOTS, 'fire-row'));
    const next = ROW[1];
    until(() => stages()[ROW[0]] === 'burning');
    to(caught(ROW[0]) + secondsToTicks(1));

    frame();

    const flame = burnableOf(duel.sim, ROW[0])?.flame ?? expect.fail();
    const standing = burnablePiecesOf(ROOM, BURNABLES)[next] ?? expect.fail();
    // Over all the boxes of its piece: the nearest place to the flame lies on the upper one.
    const nearest = boxesOfPiece(standing, PIECES)
      .map(({ centre, size }) => {
        const at = (axis: 'x' | 'y' | 'z'): number =>
          Math.min(
            centre[axis] + size[axis] / 2,
            Math.max(centre[axis] - size[axis] / 2, flame[axis]),
          );
        return { x: at('x'), y: at('y'), z: at('z') };
      })
      .sort((a, b) => apart(a, flame) - apart(b, flame))[0];
    for (const axis of ['x', 'y', 'z'] as const) {
      expect(patch(next)[axis], axis).toBeCloseTo(nearest?.[axis] ?? Number.NaN, 5);
    }
    // On the side of the one that burns, which stands to one side along z.
    expect(Math.sign(patch(next).z - standing.position.z)).toBe(
      Math.sign(flame.z - standing.position.z),
    );
  });

  it('ends its patch once it is charred all over and its embers are out', () => {
    const { to, caught, until, stages, frame, patch, of, gives } = drawn(entry(SHOTS, 'fire-row'));
    const next = ROW[1];
    until(() => stages()[next] === 'burning');
    to(caught(next) + secondsToTicks(numbers.chars) - 2);
    frame();
    expect(of(next).charred).toBeLessThan(1);
    expect(patch(next).reach).toBeGreaterThan(0);

    to(caught(next) + secondsToTicks(numbers.chars));
    frame();

    expect(of(next).charred).toBe(1);
    expect(gives(next)).toBe(0);
    expect(patch(next).reach).toBe(0);
  });

  it('spreads no patch while that is switched off, and again once it is back on', () => {
    let spreads = false;
    const row = drawn(entry(SHOTS, 'fire-row'), () => spreads);
    const next = ROW[1];
    row.until(() => row.stages()[ROW[0]] === 'burning');
    row.to(row.caught(ROW[0]) + secondsToTicks(1));

    row.frame();
    expect(row.of(next).glow).toBeGreaterThan(0);
    expect(row.patch(next).reach).toBe(0);
    expect(row.red(next)).toBeCloseTo(1);

    spreads = true;
    row.frame();
    expect(row.patch(next).reach).toBeGreaterThan(0);
  });

  it('is drawn the same by one that did not watch it warm, as of a run taken up', () => {
    const watched = drawn(entry(SHOTS, 'fire-row'));
    const next = ROW[1];
    watched.until(() => watched.stages()[ROW[0]] === 'burning');
    for (let second = 0; second < 2; second++) {
      watched.to(watched.caught(ROW[0]) + secondsToTicks(second));
      watched.frame();
    }
    const meshes = ROOM.burnables.map(() => ({ setParameter: vi.fn() }));
    const pieces = watched.pieces.map((piece, i) => ({
      ...piece,
      parts: [{ ...piece.parts[0], mesh: meshes[i] }],
    })) as unknown as DrawnPiece[];
    const fresh = createBurnableView(watched.duel, ROOM, boxes, pieces, numbers);

    fresh.add(null, null, watched.duel.sim.tick, 1);

    for (const name of ['material_diffuse', 'charAt', 'charWood', 'charGlow']) {
      const drawnFresh = meshes[next]?.setParameter.mock.calls.findLast(
        ([which]) => which === name,
      );
      expect(drawnFresh?.[1], name).toEqual(watched.last(next, name));
    }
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

describe('a thing that has burnt out, as it is drawn', () => {
  /** The view of the run of the shot, each thing with its remains and a shadow of its own. */
  function withRemains() {
    const made = run();
    const things = burnablePiecesOf(ROOM, BURNABLES).map((standing) => ({
      standing,
      place: { enabled: true },
      setOpacity: vi.fn(),
      parts: [],
      left: { place: { enabled: false }, setOpacity: vi.fn() },
      casts: { enabled: true },
    }));
    const view = createBurnableView(
      made.duel,
      ROOM,
      boxes,
      things as unknown as DrawnThing[],
      numbers,
    );
    const frame = (): void => {
      view.add(null, null, made.duel.sim.tick, 1);
    };
    /** What is drawn and casts of the thing in this place: itself, its remains and its shadow. */
    const drawnOf = (thing: number) => {
      const { place, left, casts } = things[thing] ?? expect.fail();
      return [place.enabled, left.place.enabled, casts.enabled];
    };
    return { ...made, view, frame, drawnOf, things };
  }

  it('gives way to its remains and casts no shadow, and stands again in a new run', () => {
    const { to, duel, frame, drawnOf } = withRemains();
    to(SHOTS['fire-burning']?.tick ?? 0);
    frame();
    expect(drawnOf(LONE)).toEqual([true, false, true]);

    to(shot.tick);
    frame();

    expect(drawnOf(LONE)).toEqual([false, true, false]);
    expect(drawnOf(WALL)).toEqual([true, false, true]);

    duel.restart();
    frame();

    expect(drawnOf(LONE)).toEqual([true, false, true]);
  });

  it('fills for the cut only as much as its heap is high, and all of it again in a new run', () => {
    const { to, duel, view, frame } = withRemains();
    const topOf = (thing: number): number =>
      Math.max(
        ...(view.walls[thing]?.boxes ?? []).map(({ centre, size }) => centre.y + size.y / 2),
      );
    const whole = topOf(LONE);
    to(shot.tick);
    frame();

    expect(topOf(LONE)).toBeCloseTo(0.12, 6);
    expect(topOf(WALL)).toBeGreaterThan(0.5);

    duel.restart();
    frame();

    expect(topOf(LONE)).toBe(whole);
  });

  it('has its remains drawn as faint as the cut has it', () => {
    const { view, things } = withRemains();

    view.walls[LONE]?.setOpacity(0.5);

    expect(things[LONE]?.left.setOpacity).toHaveBeenCalledWith(0.5);
    expect(things[LONE]?.setOpacity).toHaveBeenCalledWith(0.5);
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

  it('can do nothing at it without one, but strike his torch with his flint', () => {
    const { duel, read } = before(false);
    expect(read().hand.text).toBe('Light your dark torch with your flint');

    duel.play([{ kind: 'interact', character: WARRIOR }]);
    for (let tick = 0; tick < 200; tick++) duel.tick();

    expect(burnableOf(duel.sim, FIRST)?.stage).toBe('whole');
    expect(read().hand.text).toBe('Set the barrel alight');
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

describe('a thing that is put out, as it is drawn', () => {
  const ROGUE = 0;
  /** The room with the Rogue a metre before the barrel that stands alone, his torch lit. */
  function byTheBarrel() {
    const theirs = withClass(ROOM, entry(CLASSES, 'rogue'));
    const spawn = theirs.spawns[ROGUE] ?? expect.fail();
    const at = ROOM.burnables[LONE]?.position ?? expect.fail();
    const room: Room = {
      ...theirs,
      lights: theirs.lights.map((light, i) => (i === 0 ? { ...light, lit: true } : light)),
      spawns: [
        { ...spawn, position: { ...at, x: at.x + 1.05 }, facing: 180 },
        ...theirs.spawns.slice(1),
      ],
    };
    const duel = createDuel({ room, seed: 1, world: world() });
    const thing = () => burnableOf(duel.sim, LONE) ?? expect.fail();
    const ticks = (count: number): void => {
      for (let tick = 0; tick < count; tick++) duel.tick();
    };
    const until = (stage: FireStage): void => {
      for (let tick = 0; thing().stage !== stage; tick++) {
        if (tick > 200) throw new Error(`It is not ${stage}`);
        duel.tick();
      }
    };
    /** He sets it alight by hand, and it burns for so many ticks. */
    const burn = (count: number): void => {
      duel.play([{ kind: 'interact', character: ROGUE }]);
      until('burning');
      ticks(count);
    };
    const snuff = (): void => {
      const { x, z } = at;
      duel.play([
        { kind: 'aim', character: ROGUE, x, z },
        { kind: 'use', character: ROGUE, skill: 'snuff' },
      ]);
      until('whole');
    };
    return { duel, thing, ticks, burn, snuff };
  }

  const CHARS = secondsToTicks(entry(FEEL, 'standard').burnable.chars);

  /** Lit, burnt for a second and put out. */
  function snuffed() {
    const made = byTheBarrel();
    made.burn(60);
    made.snuff();
    return { ...viewOf(made.duel), made };
  }

  it('stands charred as far as it had burnt, with no flame and no ember', () => {
    const { made, frame, red, of, patch } = snuffed();
    const { burned } = made.thing();
    expect(burned).toBeGreaterThan(60);

    const drawnNow = frame();

    expect(drawnNow).toEqual({ tongues: 0, embers: 0 });
    expect(of(LONE)).toEqual({ stage: 'whole', charred: burned / CHARS, glow: 0, flames: 0 });
    expect(red(LONE)).toBeLessThan(1);
    expect(red(LONE)).toBeGreaterThan(entry(FEEL, 'standard').burnable.charred[0]);
    expect(patch(LONE).reach).toBe(0);
    made.ticks(120);
    frame();
    expect(of(LONE).charred).toBe(burned / CHARS);
  });

  it('chars on from there when it catches again', () => {
    const { made, frame, of } = snuffed();
    const before = made.thing().burned / CHARS;
    made.ticks(30);

    made.burn(0);
    frame();
    expect(of(LONE).charred).toBe(before);
    made.ticks(30);
    const { tongues } = frame();

    expect(of(LONE).charred).toBeCloseTo(before + 30 / CHARS);
    expect(tongues).toBeGreaterThan(0);
  });

  it('is drawn the same by one that did not watch it burn, as of a run taken up', () => {
    const watched = snuffed();
    watched.frame();
    const meshes = ROOM.burnables.map(() => ({ setParameter: vi.fn() }));
    const pieces = watched.pieces.map((piece, i) => ({
      ...piece,
      parts: [{ ...piece.parts[0], mesh: meshes[i] }],
    })) as unknown as DrawnPiece[];
    const fresh = createBurnableView(watched.made.duel, ROOM, boxes, pieces, watched.numbers);

    fresh.add(null, null, watched.made.duel.sim.tick, 1);

    for (const name of ['material_diffuse', 'charAt', 'charWood', 'charGlow']) {
      const drawnFresh = meshes[LONE]?.setParameter.mock.calls.findLast(
        ([which]) => which === name,
      );
      expect(drawnFresh?.[1], name).toEqual(watched.last(LONE, name));
    }
  });
});
