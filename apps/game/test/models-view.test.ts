// Where the camera of the model browser begins (models/view.ts).
import { describe, expect, it } from 'vitest';

import { CAMERAS, entry } from '../src/content';
import { spotOf } from '../src/input/aim';
import { MODELS, type Thing } from '../src/models/catalogue';
import { thingStage } from '../src/models/things';
import { framingOf, limitsOf, openingView } from '../src/models/view';
import { CAMERA_FOV } from '../src/render/camera';
import { createFreeCamera } from '../src/render/free-camera';

const { free, still } = entry(CAMERAS, 'models');

const FIGURES = MODELS.filter((model) => model.kind === 'figure');
const THINGS: readonly Thing[] = MODELS.filter((model) => model.kind === 'thing');
const WIDE = 16 / 9;

/** How high up the picture the middle of the floor and the point so high over it lie, from its top. */
function standing(height: number): { feet: number; crown: number } {
  const view = openingView(still, height);
  const at = (y: number): number => {
    const spot = { u: 0, v: 0 };
    expect(spotOf(view, CAMERA_FOV, 16 / 9, { x: 0, y, z: 0 }, spot)).toBe(true);
    expect(spot.u).toBeCloseTo(0.5);
    return spot.v;
  };
  return { feet: at(0), crown: at(height) };
}

const far = ({ eye, target }: ReturnType<typeof openingView>): number =>
  Math.hypot(eye.x - target.x, eye.y - target.y, eye.z - target.z);

describe('the opening view of the model browser', () => {
  it('is that of content for a body of 1.8 m', () => {
    expect(openingView(still, 1.8)).toEqual(still);
  });

  // A goblin is drawn taller than its body: the view comes no nearer than for 1.35 m.
  it('comes no nearer for a body under 1.35 m than for one of that height', () => {
    expect(openingView(still, 1.2)).toEqual(openingView(still, 1.35));
  });

  // A body is drawn a little under its height, for it stoops: about 60 % is then seen.
  it.each(FIGURES)('gives $id about two thirds of the picture, with room round it', (model) => {
    const { feet, crown } = standing(Math.max(1.35, model.character.height));

    expect(feet - crown).toBeGreaterThan(0.6);
    expect(feet - crown).toBeLessThan(0.68);
    expect(crown).toBeGreaterThan(0.12);
    expect(feet).toBeLessThan(0.88);
  });

  it.each(FIGURES)('is where the free camera can be with $id, and nearer yet', (model) => {
    const view = openingView(still, model.character.height);
    const camera = createFreeCamera(free);

    camera.begin(view);
    for (const axis of ['x', 'y', 'z'] as const) {
      expect(camera.view.eye[axis]).toBeCloseTo(view.eye[axis]);
      expect(camera.view.target[axis]).toBeCloseTo(view.target[axis]);
    }
    camera.further(0.01);
    expect(far(camera.view)).toBeLessThan(0.6 * far(view));
  });
});

/** The share of the picture that the box about a thing takes, across and down, and its edges. */
function taken(thing: Thing) {
  const { bounds } = thingStage(thing);
  const view = framingOf(still, bounds, WIDE);
  const spots = [bounds.min, bounds.max].flatMap(({ x }) =>
    [bounds.min, bounds.max].flatMap(({ y }) =>
      [bounds.min, bounds.max].map(({ z }) => {
        const spot = { u: 0, v: 0 };
        expect(spotOf(view, CAMERA_FOV, WIDE, { x, y, z }, spot)).toBe(true);
        return spot;
      }),
    ),
  );
  const us = spots.map(({ u }) => u);
  const vs = spots.map(({ v }) => v);
  return {
    view,
    across: Math.max(...us) - Math.min(...us),
    down: Math.max(...vs) - Math.min(...vs),
    edges: [Math.min(...us), Math.min(...vs), 1 - Math.max(...us), 1 - Math.max(...vs)],
  };
}

const thingNamed = (id: string): Thing => THINGS.find((thing) => thing.id === id) ?? expect.fail();

describe('the opening view of a thing', () => {
  it.each(THINGS)('gives $id about 60 % of the picture, and all of it', (thing) => {
    const { across, down, edges } = taken(thing);

    expect(Math.max(across, down)).toBeGreaterThan(0.58);
    expect(Math.max(across, down)).toBeLessThan(0.62);
    for (const edge of edges) expect(edge).toBeGreaterThan(0.05);
  });

  it('looks down on what is flat more steeply than on what stands', () => {
    const steep = (id: string): number => {
      const { eye, target } = taken(thingNamed(id)).view;
      return (eye.y - target.y) / far({ eye, target });
    };

    expect(steep('floor-slab-a')).toBeGreaterThan(steep('pier-a') + 0.2);
  });

  it.each(THINGS)('lets the free camera come close to $id and go far from it', (thing) => {
    const { view } = taken(thing);
    const camera = createFreeCamera(limitsOf(free, view));

    camera.begin(view, 0);
    for (const axis of ['x', 'y', 'z'] as const) {
      expect(camera.view.eye[axis]).toBeCloseTo(view.eye[axis]);
      expect(camera.view.target[axis]).toBeCloseTo(view.target[axis]);
    }
    camera.further(0.001);
    expect(far(camera.view)).toBeLessThan(0.5 * far(view));
    camera.further(10_000);
    expect(far(camera.view)).toBeGreaterThan(2 * far(view));
  });

  it('comes to within half a metre of a flask', () => {
    expect(limitsOf(free, taken(thingNamed('healing-potion')).view).nearest).toBeLessThan(0.5);
  });
});
