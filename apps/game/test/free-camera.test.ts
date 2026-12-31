import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { CAMERAS, entry } from '../src/content';
import { spotOf } from '../src/input/aim';
import { CAMERA_FOV, cameraAround, type CameraView } from '../src/render/camera';
import { createFreeCamera } from '../src/render/free-camera';

const { free: NUMBERS } = entry(CAMERAS, 'standard');
const FLOOR = { x: 3, y: -3, z: 5 };
const ASPECT = 16 / 9;

function begun(zoom = 1) {
  const camera = createFreeCamera(NUMBERS);
  camera.begin(cameraAround(FLOOR, undefined, zoom));
  return camera;
}

const farOf = ({ eye, target }: CameraView): number =>
  Math.hypot(eye.x - target.x, eye.y - target.y, eye.z - target.z);
const downOf = ({ eye, target }: CameraView): number =>
  (Math.asin((eye.y - target.y) / farOf({ eye, target })) * 180) / Math.PI;

/** Where a point is in the picture, in heights of it from its middle: to the right and up. */
function seen(view: CameraView, point: { x: number; y: number; z: number }) {
  const spot = { u: 0, v: 0 };
  expect(spotOf(view, CAMERA_FOV, ASPECT, point, spot)).toBe(true);
  return { right: (spot.u - 0.5) * ASPECT, up: 0.5 - spot.v };
}

describe('the free camera', () => {
  it.each([0.4, 1, 1.3])('begins where the run has the camera, at a zoom of %d', (zoom) => {
    const { eye, target } = cameraAround(FLOOR, undefined, zoom);
    const { view } = begun(zoom);

    expect(view.target).toEqual(target);
    for (const axis of ['x', 'y', 'z'] as const) expect(view.eye[axis]).toBeCloseTo(eye[axis], 9);
  });

  it('turns about what it looks at: the scene goes along with the drag', () => {
    const camera = begun();
    const before = farOf(camera.view);
    // Nearer to the camera than what it looks at, so it goes the way of the drag.
    const near = { x: FLOOR.x + 1, y: FLOOR.y, z: FLOOR.z + 1.32 };
    const from = seen(camera.view, near);

    camera.turn(0.1, 0);
    expect(seen(camera.view, near).right).toBeGreaterThan(from.right + 0.01);
    expect(camera.view.target).toEqual(FLOOR);
    expect(farOf(camera.view)).toBeCloseTo(before, 9);

    const { up } = seen(camera.view, near);
    camera.turn(0, 0.1);
    expect(seen(camera.view, near).up).toBeGreaterThan(up);
  });

  it('comes all the way round', () => {
    const camera = begun();
    const { x, z } = camera.view.eye;

    for (let i = 0; i < 9; i++) camera.turn(0.1, 0);

    expect(camera.view.eye.x - FLOOR.x).toBeCloseTo(FLOOR.x - x, 9);
    expect(camera.view.eye.z - FLOOR.z).toBeCloseTo(FLOOR.z - z, 9);
  });

  it('moves so that what was under the cursor stays under it', () => {
    const camera = begun();
    // Towards him, so that nothing holds it: what it looks at may go up from the floor, not down.
    const point = { ...FLOOR };
    const from = seen(camera.view, point);

    camera.drag(0.08, -0.1);

    const to = seen(camera.view, point);
    expect(to.right - from.right).toBeCloseTo(0.08, 2);
    expect(to.up - from.up).toBeCloseTo(-0.1, 2);
  });

  it('walks over the floor to the right and up the screen, as fast across as along', () => {
    for (const [right, up] of [
      [1, 0],
      [0, 1],
      [1, 1],
    ] as const) {
      const camera = begun();
      camera.turn(0.3, 0);
      const from = seen(camera.view, FLOOR);

      camera.walk(right, up, 0.1);

      const { target } = camera.view;
      expect(target.y).toBe(FLOOR.y);
      expect(Math.hypot(target.x - FLOOR.x, target.z - FLOOR.z)).toBeCloseTo(0.923, 2);
      // What stood in the middle is left behind.
      const to = seen(camera.view, FLOOR);
      if (right > 0) expect(to.right).toBeLessThan(from.right - 0.01);
      if (up > 0) expect(to.up).toBeLessThan(from.up - 0.01);
    }
  });

  it('begins anew at each opening', () => {
    const camera = begun();
    camera.turn(0.4, 0.2);
    camera.walk(1, 1, 1);

    camera.begin(cameraAround(FLOOR));

    expect(camera.view.target).toEqual(FLOOR);
    expect(camera.view.eye.x).toBeCloseTo(cameraAround(FLOOR).eye.x, 9);
  });

  it('looks down to the floor, where that is lower than what it begins with', () => {
    const chest = { ...FLOOR, y: FLOOR.y + 0.9 };
    const lowest = (floor?: number): number => {
      const camera = createFreeCamera(NUMBERS);
      camera.begin(cameraAround(chest), floor);
      camera.drag(0, 5);
      return camera.view.target.y;
    };

    expect(lowest()).toBeCloseTo(chest.y, 9);
    expect(lowest(FLOOR.y)).toBeCloseTo(FLOOR.y, 9);
  });

  // It may show no more of the dungeon than a few steps would, and never look from under the floor.
  it('keeps within what content allows, whatever is done with it', async () => {
    const share = fc.double({ min: -1, max: 1, noNaN: true });
    const act = fc.record({
      kind: fc.constantFrom('turn', 'drag', 'walk', 'further'),
      right: share,
      up: share,
    });
    await fc.assert(
      fc.property(fc.array(act, { maxLength: 30 }), (acts) => {
        const camera = begun();
        for (const { kind, right, up } of acts) {
          if (kind === 'further') camera.further(Math.exp(2 * right));
          else if (kind === 'walk') camera.walk(Math.sign(right), Math.sign(up), 0.1);
          else camera[kind](right, up);

          const { eye, target } = camera.view;
          const { nearest, farthest, lowest, highest, above, leash } = NUMBERS;
          expect(farOf(camera.view)).toBeGreaterThanOrEqual(nearest - 1e-9);
          expect(farOf(camera.view)).toBeLessThanOrEqual(farthest + 1e-9);
          expect(downOf(camera.view)).toBeGreaterThanOrEqual(lowest - 1e-6);
          expect(downOf(camera.view)).toBeLessThanOrEqual(highest + 1e-6);
          expect(eye.y - FLOOR.y).toBeGreaterThanOrEqual(above - 1e-9);
          expect(target.y - FLOOR.y).toBeLessThanOrEqual(NUMBERS.rise + 1e-9);
          expect(Math.hypot(target.x - FLOOR.x, target.z - FLOOR.z)).toBeLessThanOrEqual(
            leash + 1e-9,
          );
        }
      }),
    );
  });
});
