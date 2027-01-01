// A flask of oil as it is drawn: in the air, as a dark pool, a burning one and a scorch mark. And
// what the cursor finds of a pool.
import type { Feel } from '@mastema/contracts';
import { burnableOf, type Command, hasLitArrow } from '@mastema/sim';
import { FakeWorld } from '@mastema/sim/testing';
import * as pc from 'playcanvas';
import { describe, expect, it, vi } from 'vitest';

import { CLASSES } from '../src/classes';
import { BURNABLES, entry, FEEL, PIECES } from '../src/content';
import { createDuel, type Duel, withClass } from '../src/duel';
import { type Spot, spotOf } from '../src/input/aim';
import { createThingAim } from '../src/input/things';
import { poolsOf } from '../src/oil';
import type { FlameView } from '../src/render/flame-view';
import { CAMERA_FOV, cameraAround } from '../src/render/camera';
import type { DrawnPiece } from '../src/scene/pieces';
import { createPoolView } from '../src/scene/pools';
import { lentStands } from '../src/scene/lights';
import { boxesOf } from '../src/world/pieces';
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

function built({ lit = false } = {}) {
  const room = withFlasks(1, { lit });
  const world = new FakeWorld(boxesOf(room, PIECES, BURNABLES));
  const duel = createDuel({ room, seed: 1, world });
  const app = headlessApp();
  const pieces = poolsOf(duel.sim).map(() => {
    const place = new pc.Entity();
    app.root.addChild(place);
    return { place, setOpacity: vi.fn() };
  }) as unknown as DrawnPiece[];
  const boxes = boxesOf(room, PIECES, BURNABLES);
  const view = createPoolView(app, duel, boxes, room.doorways, pieces, NUMBERS, NO_RISE);
  const flames = { add: vi.fn() };
  const draw = (part = 1): void => {
    flames.add.mockClear();
    view.add(flames as unknown as FlameView, null, duel.sim.tick, part);
  };
  draw();
  return { room, duel, view, pieces, flames, draw };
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

describe('the cursor on a pool', () => {
  it('finds dark oil for an arrow that flies alight', () => {
    const room = withClass(withFlasks(1), entry(CLASSES, 'hunter'));
    const world = new FakeWorld(boxesOf(room, PIECES, BURNABLES));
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
