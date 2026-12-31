// Where the camera of the model browser begins (models/view.ts).
import { describe, expect, it } from 'vitest';

import { CAMERAS, entry } from '../src/content';
import { spotOf } from '../src/input/aim';
import { MODELS } from '../src/models/catalogue';
import { openingView } from '../src/models/view';
import { CAMERA_FOV } from '../src/render/camera';
import { createFreeCamera } from '../src/render/free-camera';

const { free, still } = entry(CAMERAS, 'models');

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
  it.each(MODELS)('gives $id about two thirds of the picture, with room round it', (model) => {
    const { feet, crown } = standing(Math.max(1.35, model.character.height));

    expect(feet - crown).toBeGreaterThan(0.6);
    expect(feet - crown).toBeLessThan(0.68);
    expect(crown).toBeGreaterThan(0.12);
    expect(feet).toBeLessThan(0.88);
  });

  it.each(MODELS)('is where the free camera can be with $id, and nearer yet', (model) => {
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
