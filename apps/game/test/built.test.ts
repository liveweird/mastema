// What is built before a run begins (render/built.ts): the states that the picture is put through, and
// that all that is off is on for each pass and off again after it.
import type { SimLight } from '@mastema/sim';
import * as pc from 'playcanvas';
import { describe, expect, it } from 'vitest';

import { type Buildable, buildAll, placesOf, type State, statesOf } from '../src/render/built';
import { headlessApp } from './headless';

/** A state that notes when it is entered and left. */
const noted =
  (name: string, log: string[]): State =>
  () => {
    log.push(`enter ${name}`);
    return () => {
      log.push(`leave ${name}`);
    };
  };

/** An entity with one mesh, under `parent`. */
function meshUnder(app: pc.AppBase, parent: pc.GraphNode, name: string) {
  const entity = new pc.Entity(name);
  const instance = new pc.MeshInstance(new pc.Mesh(app.graphicsDevice), new pc.StandardMaterial());
  entity.addComponent('render', { meshInstances: [instance] });
  parent.addChild(entity);
  return { entity, instance };
}

describe('the build', () => {
  it('draws and compiles once in each state, and once more as the picture is', async () => {
    const log: string[] = [];
    const app = headlessApp();
    const precompile = (): Promise<void> => {
      log.push('compile');
      return Promise.resolve();
    };

    await buildAll({ root: app.root, precompile }, [noted('one', log), noted('two', log)], () =>
      log.push('draw'),
    );

    expect(log).toEqual([
      ...['enter one', 'draw', 'compile', 'leave one'],
      ...['enter two', 'draw', 'compile', 'leave two'],
      // The last draw puts back what the states moved.
      ...['draw', 'compile'],
    ]);
  });

  it('switches on all that is off for the pass, and leaves everything as it was', async () => {
    const app = headlessApp();
    const off = meshUnder(app, app.root, 'off');
    const under = meshUnder(app, off.entity, 'on, under one that is off');
    const offUnder = meshUnder(app, off.entity, 'off, under one that is off');
    const hidden = meshUnder(app, app.root, 'with a hidden mesh');
    off.entity.enabled = false;
    offUnder.entity.enabled = false;
    hidden.instance.visible = false;
    const all = [off, under, offUnder, hidden];
    const state = (): boolean[] =>
      all.flatMap(({ entity, instance }) => [entity.enabled, instance.visible]);
    const before = state();
    const seen: boolean[][] = [];

    await buildAll(
      {
        root: app.root,
        precompile: () => {
          seen.push(state());
          return Promise.resolve();
        },
      },
      [],
      () => undefined,
    );

    expect(seen).toEqual([all.flatMap(() => [true, true])]);
    expect(state()).toEqual(before);
    // Its own flag, and not only what the one above it makes of it.
    off.entity.enabled = true;
    expect(under.entity.enabled).toBe(true);
    expect(offUnder.entity.enabled).toBe(false);
  });

  it('leaves lights and cameras as they are', async () => {
    const app = headlessApp();
    const light = new pc.Entity('light');
    light.addComponent('light', { type: 'omni' });
    light.enabled = false;
    app.root.addChild(light);
    let during: boolean | undefined;

    await buildAll(
      {
        root: app.root,
        precompile: () => {
          during = light.enabled;
          return Promise.resolve();
        },
      },
      [],
      () => undefined,
    );

    expect(during).toBe(false);
  });
});

/** A light as far as the places to stand go by. */
function light(
  kind: 'sphere' | 'cone',
  position: { x: number; y: number; z: number },
  { lit = true, carried = false, casts = true } = {},
): SimLight {
  return {
    position,
    lit,
    carriedBy: carried ? 0 : null,
    cone: kind === 'cone' ? { axis: { x: 0, y: -1, z: 0 } } : null,
    source: { castsShadows: casts, shape: { kind } },
  } as unknown as SimLight;
}

const HIS = { x: 7, y: 0, z: 7 };

describe('the places to stand', () => {
  it('are one for each shape of light: at the first fixed, lit one that casts', () => {
    const places = placesOf(
      [
        light('sphere', { x: 0, y: 2, z: 0 }, { carried: true }),
        light('sphere', { x: 1, y: 2, z: 0 }, { lit: false }),
        light('sphere', { x: 2, y: 2, z: 0 }, { casts: false }),
        light('sphere', { x: 3, y: 2, z: 0 }),
        light('cone', { x: 4, y: 6, z: 0 }),
        light('sphere', { x: 5, y: 2, z: 0 }),
      ],
      HIS,
    );

    expect(places.map((place) => place.light)).toEqual([3, 4]);
    // Below the light, the way it shines, where its shadow sees them.
    expect(places.map((place) => place.at)).toEqual([
      { x: 3, y: 0.5, z: 0 },
      { x: 4, y: 4.5, z: 0 },
    ]);
  });

  it('take a carried light where no other of its shape casts', () => {
    const places = placesOf([light('sphere', { x: 0, y: 1.5, z: 0 }, { carried: true })], HIS);

    expect(places).toEqual([{ at: { x: 0, y: 0, z: 0 }, light: 0 }]);
  });

  it('are his own where no light casts', () => {
    expect(placesOf([light('sphere', HIS, { lit: false })], HIS)).toEqual([
      { at: HIS, light: null },
    ]);
  });
});

describe('the states', () => {
  /** What is in force: each part says so as it is entered, and takes it back as it is left. */
  const parts = (on: Set<string>): Buildable => {
    const enter = (name: string): (() => void) => {
      on.add(name);
      return () => {
        on.delete(name);
      };
    };
    return {
      fade: { warm: (share) => enter(share < 1 ? 'twins' : 'whole') },
      lights: {
        warmSurfaces: (lit) => enter(lit ? 'burning' : 'out'),
        warmCast: (index) => enter(`light ${String(index)} casts`),
      },
      figures: { warm: (at) => enter(`figures at ${String(at.x)}`) },
      flash: { warm: () => enter('flash') },
      frame: { warm: () => enter('blur') },
      camera: { warm: (at) => enter(`camera at ${String(at.x)}`) },
    };
  };

  it('hold twins and all, burning and out, lit and not, each with the blur and without', () => {
    const on = new Set<string>();
    const places = [
      { at: { x: 1, y: 0, z: 0 }, light: 3 },
      { at: { x: 2, y: 0, z: 0 }, light: null },
    ];

    const seen = statesOf(parts(on), places).map((state) => {
      const leave = state();
      const held = [...on].sort();
      leave();
      expect([...on]).toEqual([]);
      return held;
    });

    const there = ['camera at 1', 'figures at 1', 'light 3 casts', 'whole'];
    const here = ['camera at 2', 'figures at 2', 'whole'];
    const without = [
      ['twins', 'burning'],
      ['twins', 'out'],
      [...there, 'burning'],
      [...there, 'out', 'flash'],
      [...here, 'burning'],
      [...here, 'out', 'flash'],
    ];
    // The blur alone is the picture as it is, with the blur.
    expect(seen).toEqual(
      [...without, ...without.map((held) => [...held, 'blur']), ['blur']].map((held) =>
        held.sort(),
      ),
    );
  });
});
