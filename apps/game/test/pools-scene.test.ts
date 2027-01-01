// A flask of oil as it is drawn: in the air, as a dark pool, a burning one and a scorch mark. And
// what the cursor finds of a pool.
import type { Feel, Room } from '@mastema/contracts';
import { burnableOf, type Command, doorOf, hasLitArrow } from '@mastema/sim';
import { FakeWorld } from '@mastema/sim/testing';
import * as pc from 'playcanvas';
import { describe, expect, it, vi } from 'vitest';

import type { RunningSim } from '../../../packages/sim/src/sim';
import { CLASSES } from '../src/classes';
import { BURNABLES, entry, FEEL, PIECES } from '../src/content';
import { createDuel, type Duel, withClass } from '../src/duel';
import { type Spot, spotOf } from '../src/input/aim';
import { createThingAim } from '../src/input/things';
import { burnRadiusOf, poolsOf } from '../src/oil';
import type { FlameView } from '../src/render/flame-view';
import type { SpeckView } from '../src/render/speck-view';
import { CAMERA_FOV, cameraAround } from '../src/render/camera';
import type { DrawnPiece } from '../src/scene/pieces';
import { createPoolView } from '../src/scene/pools';
import { lentStands } from '../src/scene/lights';
import { worldBoxesOf } from '../src/world/pieces';
import { headlessApp } from './headless';
import { withFlasks } from './oil';
import { NO_RISE } from './rooms';

const WARRIOR = 0;
const NUMBERS: Feel['burnable'] = entry(FEEL, 'standard').burnable;
const interact: Command = { kind: 'interact', character: WARRIOR };
const toss: Command = { kind: 'use', character: WARRIOR, skill: 'oil-flask' };
/** Two metres from him, towards the open floor. */
const THERE = { x: 1, z: -4.3 };
const aim: Command = { kind: 'aim', character: WARRIOR, ...THERE };

function run(duel: Duel, ticks: number, ...commands: Command[]): void {
  duel.play(commands);
  for (let tick = 0; tick < ticks; tick++) duel.tick();
}

function built({
  lit = false,
  room = withFlasks(1, { lit }),
}: { lit?: boolean; room?: Room } = {}) {
  const world = new FakeWorld(worldBoxesOf(room, PIECES, BURNABLES));
  const duel = createDuel({ room, seed: 1, world });
  const app = headlessApp();
  const pieces = poolsOf(duel.sim).map(() => {
    const place = new pc.Entity();
    app.root.addChild(place);
    return { place, setOpacity: vi.fn() };
  }) as unknown as DrawnPiece[];
  const view = createPoolView(app, duel, room, pieces, NUMBERS, NO_RISE);
  const flames = { add: vi.fn() };
  const draw = (part = 1): void => {
    flames.add.mockClear();
    view.add(flames as unknown as FlameView, null, duel.sim.tick, part);
  };
  draw();
  /** The four shapes of each pool in turn: wet, burning, scorched and its ash. */
  const shapes = app.root
    .find(({ name }) => name === 'pool')
    .filter((node): node is pc.Entity => node instanceof pc.Entity);
  return { app, room, duel, view, pieces, flames, draw, shapes };
}

/** The corners of the outline of a shape, as places on the floor. */
function cornersOf(shape: pc.Entity): { x: number; z: number }[] {
  const mesh = shape.render?.meshInstances[0]?.mesh;
  if (!mesh) throw new Error('No mesh');
  const flat: number[] = [];
  mesh.getPositions(flat);
  const { x, z } = shape.getLocalPosition();
  return Array.from({ length: flat.length / 3 }, (_, i) => ({
    x: x + (flat[3 * i] ?? 0),
    z: z + (flat[3 * i + 2] ?? 0),
  }));
}

const poolThing = (duel: Duel): number => poolsOf(duel.sim)[0] ?? -1;

describe('a flask as it is drawn', () => {
  it('is nothing while it lies to be picked up or is carried', () => {
    const { view, pieces } = built();

    expect(view.shown()).toEqual([{ flask: false, pool: 'none' }]);
    expect(pieces[0]?.place.enabled).toBe(false);
  });

  it('is in the air, then a dark pool without flames', () => {
    const { duel, view, pieces, flames, draw } = built();
    run(duel, 60, interact);

    run(duel, 25, aim, toss);
    draw();
    expect(view.shown()).toEqual([{ flask: true, pool: 'none' }]);
    expect(pieces[0]?.place.getLocalPosition().y).toBeGreaterThan(0.5);

    run(duel, 40);
    draw();
    expect(view.shown()).toEqual([{ flask: false, pool: 'dark' }]);
    expect(flames.add).not.toHaveBeenCalled();
    expect(view.drawnThing(poolThing(duel))).toBe(true);
  });

  it('burns where it lands from a lit torch, and leaves a scorch mark', () => {
    const { duel, view, flames, draw } = built({ lit: true });
    run(duel, 60, interact);

    run(duel, 90, aim, toss);
    draw();
    expect(view.shown()).toEqual([{ flask: false, pool: 'burning' }]);
    expect(flames.add).toHaveBeenCalled();

    run(duel, 400);
    draw();
    expect(view.shown()).toEqual([{ flask: false, pool: 'burnt' }]);
    expect(flames.add).not.toHaveBeenCalled();
  });

  it('is nothing again in a run that is started anew', () => {
    const { duel, view, draw } = built({ lit: true });
    run(duel, 60, interact);
    run(duel, 90, aim, toss);
    draw();

    duel.restart();
    draw();

    expect(view.shown()).toEqual([{ flask: false, pool: 'none' }]);
  });

  it('lies a millimetre higher than one before it, so that two on one spot do not flicker', () => {
    const { duel, shapes, draw } = built({ room: withFlasks(2) });
    run(duel, 60, interact);
    run(duel, 60, interact);

    run(duel, 60, aim, toss);
    run(duel, 60, aim, toss);
    draw();

    const [first, second] = [shapes[0], shapes[4]].map((shape) => shape?.getLocalPosition());
    expect(first?.y).toBeGreaterThan(0);
    expect(second?.y).toBeCloseTo((first?.y ?? 0) + 0.001, 6);
    expect(second?.x).toBeCloseTo(first?.x ?? 0, 6);
  });

  it('has its outline laid again as a door beside it opens', () => {
    /** A shut door along the near side of where the flask lands, by which he stands. */
    const door: Room['doorways'][number] = {
      centre: { x: 1.7, y: 1.5, z: -3.6 },
      size: { x: 2.4, y: 3, z: 0.3 },
      between: [0, 1],
      door: 'shut',
    };
    const { duel, shapes, draw } = built({ room: { ...withFlasks(1), doorways: [door] } });
    const furthest = (): number => Math.max(...cornersOf(shapes[0] as pc.Entity).map(({ z }) => z));
    run(duel, 60, interact);
    run(duel, 60, aim, toss);
    draw();
    expect(furthest()).toBeLessThanOrEqual(-3.75 + 1e-6);

    run(duel, 90, { kind: 'aim', character: WARRIOR, x: 2.5, z: -3.6 }, interact);
    expect(doorOf(duel.sim, 0)?.shut).toBe(false);
    draw();

    expect(furthest()).toBeGreaterThan(-3.75);
  });

  it('keeps its embers under a low ceiling', () => {
    const room = withFlasks(1, { lit: true });
    /** The underside of a floor, 1.25 m up, over where the flask lands: under its embers' top. */
    const slab: Room['boxes'][number] = {
      stone: 'floor',
      centre: { x: THERE.x, y: 1.35, z: THERE.z },
      size: { x: 1.6, y: 0.2, z: 1.6 },
    };
    const { duel, view, draw } = built({ room: { ...room, boxes: [...room.boxes, slab] } });
    run(duel, 60, interact);
    run(duel, 90, aim, toss);
    draw();
    expect(view.shown()).toEqual([{ flask: false, pool: 'burning' }]);

    let highest = 0;
    const specks = { add: (_x: number, y: number) => void (highest = Math.max(highest, y)) };
    for (let frame = 0; frame < 200; frame++) {
      run(duel, 1);
      view.add(null, specks as unknown as SpeckView, duel.sim.tick, 1);
    }

    expect(highest).toBeGreaterThan(0.6);
    expect(highest).toBeLessThanOrEqual(1.25);
  });

  it('has the light that is lent to its fire over the floor on which it lies', () => {
    const { room, duel } = built({ lit: true });
    run(duel, 60, interact);
    run(duel, 90, aim, toss);
    const light = burnableOf(duel.sim, poolThing(duel))?.light ?? -1;
    const under = { x: 0, y: 5, z: 0 };

    expect(lentStands(light, room)(duel.sim, under)).toBe('lies');
    expect(under.y).toBe(0);
  });
});

describe('a pool by a thing that leaves remains', () => {
  /** A crate `off` metres along z from where the flask lands. */
  const byACrate = (off: number): Room => ({
    ...withFlasks(1),
    burnables: [{ kind: 'crate', position: { x: THERE.x, y: 0, z: THERE.z + off }, turn: 0 }],
  });
  const radius = burnRadiusOf('oil');

  /** As if it had burnt for its fuel: on the next tick it falls apart. */
  function burnOut(duel: Duel): void {
    const { burnables } = duel.sim as RunningSim;
    if (!burnables) throw new Error('Nothing burns here');
    burnables.stage[0] = 'burnt';
    run(duel, 1);
  }

  /** A dark pool laid on `THERE`, with the crate burnt before or standing. */
  function thrown(off: number, { burnt }: { burnt: boolean }) {
    const made = built({ room: byACrate(off) });
    run(made.duel, 60, interact);
    if (burnt) burnOut(made.duel);
    run(made.duel, 90, aim, toss);
    made.draw();
    expect(made.view.shown()).toEqual([{ flask: false, pool: 'dark' }]);
    return made;
  }

  /** How near the corners of the wet shape come to its middle. */
  function narrowest(shape: pc.Entity): number {
    const [middle, ...corners] = cornersOf(shape);
    return Math.min(
      ...corners.map(({ x, z }) => Math.hypot(x - (middle?.x ?? 0), z - (middle?.z ?? 0))),
    );
  }

  /** How far towards the crate it goes, across the crate's own width. */
  const towards = (shape: pc.Entity): number =>
    Math.max(
      ...cornersOf(shape)
        .filter(({ x }) => Math.abs(x - THERE.x) <= 0.35)
        .map(({ z }) => z),
    );

  it('is whole on the place of a burnt one', () => {
    const { shapes } = thrown(0, { burnt: true });

    expect(narrowest(shapes[0] as pc.Entity)).toBeGreaterThan(0.7 * radius);
  });

  it('is not cut short by a burnt one beside it', () => {
    const { shapes } = thrown(0.8, { burnt: true });

    expect(towards(shapes[0] as pc.Entity)).toBeGreaterThan(THERE.z + 0.6);
  });

  it('is laid anew as the one beside it falls apart', () => {
    const { duel, shapes, draw } = thrown(0.8, { burnt: false });
    const near = THERE.z + 0.8 - 0.35;
    expect(towards(shapes[0] as pc.Entity)).toBeLessThanOrEqual(near + 1e-6);

    burnOut(duel);
    draw();

    expect(towards(shapes[0] as pc.Entity)).toBeGreaterThan(THERE.z + 0.6);
  });
});

describe('the cursor on a pool', () => {
  it('finds dark oil for an arrow that flies alight', () => {
    const room = withClass(withFlasks(1), entry(CLASSES, 'hunter'));
    const world = new FakeWorld(worldBoxesOf(room, PIECES, BURNABLES));
    const duel = createDuel({ room, seed: 1, world });
    run(duel, 60, interact);
    run(duel, 90, aim, toss);
    run(duel, 70, { kind: 'drop', character: WARRIOR });
    run(duel, 10, { kind: 'aim', character: WARRIOR, x: 3, z: -5.5 });
    run(duel, 150, interact);
    expect(hasLitArrow(duel.sim, WARRIOR)).toBe(true);
    const at = duel.sim.characters[WARRIOR]?.position ?? { x: 0, y: 0, z: 0 };
    const view = cameraAround(at);
    const spot: Spot = { u: 0, v: 0 };
    const pool = burnableOf(duel.sim, poolThing(duel));
    const middle = { x: pool?.flame.x ?? 0, y: 0.05, z: pool?.flame.z ?? 0 };
    if (!spotOf(view, CAMERA_FOV, 16 / 9, middle, spot)) throw new Error('Behind the camera');
    const aimAt = createThingAim({
      running: () => duel.sim,
      player: WARRIOR,
      view,
      aspect: 16 / 9,
      drawn: () => true,
      drawnThing: () => true,
      rise: NO_RISE,
      shown: () => true,
    });
    const out = { x: 0, z: 0 };

    expect(aimAt('aimed-shot', spot, at, out)).toBe(true);
    expect(out.x).toBeCloseTo(middle.x, 5);
    expect(out.z).toBeCloseTo(middle.z, 5);
  });
});
