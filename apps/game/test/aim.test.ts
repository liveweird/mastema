import * as fc from 'fast-check';
import * as pc from 'playcanvas';
import { describe, expect, it } from 'vitest';

import { createAim, floorUnder, spotInPicture, spotOf } from '../src/input/aim';
import { CAMERA_FOV, cameraAround } from '../src/render/camera';

/** Where the engine's own matrices put a point of the floor, as fractions of the picture. */
function engineSpot(at: { x: number; y: number; z: number }, point: pc.Vec3, aspect: number) {
  const { eye, target } = cameraAround(at);
  const camera = new pc.Mat4().setLookAt(
    new pc.Vec3(eye.x, eye.y, eye.z),
    new pc.Vec3(target.x, target.y, target.z),
    pc.Vec3.UP,
  );
  const projection = new pc.Mat4().setPerspective(CAMERA_FOV, aspect, 1, 60);
  const both = new pc.Mat4().mul2(projection, camera.invert());
  const clip = both.transformVec4(new pc.Vec4(point.x, point.y, point.z, 1));
  return { u: (clip.x / clip.w + 1) / 2, v: (1 - clip.y / clip.w) / 2 };
}

describe('the point under the cursor', () => {
  it('is what the camera looks at, in the middle of the picture', () => {
    const out = { x: 0, z: 0 };

    expect(
      floorUnder(cameraAround({ x: 3, y: 0, z: -2 }), CAMERA_FOV, 16 / 9, { u: 0.5, v: 0.5 }, out),
    ).toBe(true);

    expect(out.x).toBeCloseTo(3, 9);
    expect(out.z).toBeCloseTo(-2, 9);
  });

  it('is seen by the engine at the very spot it was asked for', async () => {
    const share = fc.double({ min: 0, max: 1, noNaN: true });
    const metres = fc.double({ min: -9, max: 9, noNaN: true });
    await fc.assert(
      fc.property(
        fc.record({ u: share, v: share }),
        fc.record({ x: metres, z: metres }),
        fc.constantFrom(16 / 9, 4 / 3, 1),
        (spot, { x, z }, aspect) => {
          const at = { x, y: 0, z };
          const out = { x: 0, z: 0 };

          expect(createAim(aspect, cameraAround(at))(spot, out, 0)).toBe(true);

          const seen = engineSpot(at, new pc.Vec3(out.x, 0, out.z), aspect);
          expect(seen.u).toBeCloseTo(spot.u, 4);
          expect(seen.v).toBeCloseTo(spot.v, 4);
        },
      ),
    );
  });

  it('lies at the height of the player’s feet, and the engine sees it there', async () => {
    const share = fc.double({ min: 0, max: 1, noNaN: true });
    const height = fc.double({ min: -2, max: 9, noNaN: true });
    await fc.assert(
      fc.property(fc.record({ u: share, v: share }), height, (spot, y) => {
        const at = { x: 1, y, z: -3 };
        const out = { x: 0, z: 0 };

        expect(createAim(16 / 9, cameraAround(at))(spot, out, y)).toBe(true);

        const seen = engineSpot(at, new pc.Vec3(out.x, y, out.z), 16 / 9);
        expect(seen.u).toBeCloseTo(spot.u, 4);
        expect(seen.v).toBeCloseTo(spot.v, 4);
      }),
    );
  });

  it('is nowhere on a floor that is higher than the camera', () => {
    const view = cameraAround({ x: 0, y: 0, z: 0 });
    const out = { x: 1, z: 2 };

    expect(floorUnder(view, CAMERA_FOV, 1, { u: 0.5, v: 0.5 }, out, view.eye.y + 1)).toBe(false);
    expect(out).toEqual({ x: 1, z: 2 });
  });

  it('is nowhere for a ray that does not come down', () => {
    const out = { x: 1, z: 2 };

    expect(
      floorUnder(cameraAround({ x: 0, y: 0, z: 0 }), CAMERA_FOV, 1, { u: 0.5, v: -2 }, out),
    ).toBe(false);
    expect(out).toEqual({ x: 1, z: 2 });
  });
});

describe('the spot of the picture where a point of the world is seen', () => {
  it('is where the engine draws it, above the floor too', async () => {
    const metres = fc.double({ min: -5, max: 5, noNaN: true });
    await fc.assert(
      fc.property(
        fc.record({ x: metres, z: metres }),
        fc.record({ x: metres, y: fc.double({ min: 0, max: 3, noNaN: true }), z: metres }),
        fc.constantFrom(16 / 9, 4 / 3, 1),
        ({ x, z }, point, aspect) => {
          const at = { x, y: 0, z };
          const out = { u: 0, v: 0 };

          expect(spotOf(cameraAround(at), CAMERA_FOV, aspect, point, out)).toBe(true);

          const seen = engineSpot(at, new pc.Vec3(point.x, point.y, point.z), aspect);
          expect(out.u).toBeCloseTo(seen.u, 4);
          expect(out.v).toBeCloseTo(seen.v, 4);
        },
      ),
    );
  });

  it('is nowhere for a point behind the camera', () => {
    const view = cameraAround({ x: 0, y: 0, z: 0 });
    const behind = { x: view.eye.x * 2, y: view.eye.y * 2, z: view.eye.z * 2 };
    const out = { u: 1, v: 2 };

    expect(spotOf(view, CAMERA_FOV, 1, behind, out)).toBe(false);
    expect(out).toEqual({ u: 1, v: 2 });
  });
});

describe('the spot of the picture under a point of the canvas', () => {
  const picture = { width: 1600, height: 900 };
  const at = (x: number, y: number, width: number, height: number) =>
    spotInPicture(x, y, { width, height }, picture, { u: 0, v: 0 });

  it('is the same share of a canvas of the same shape', () => {
    expect(at(200, 225, 800, 450)).toEqual({ u: 0.25, v: 0.5 });
  });

  it('leaves out the bars at the sides of a wider canvas', () => {
    expect(at(200, 0, 2000, 900)).toEqual({ u: 0, v: 0 });
    expect(at(1800, 900, 2000, 900)).toEqual({ u: 1, v: 1 });
  });

  it('leaves out the bars above and below a taller canvas', () => {
    expect(at(800, 50, 1600, 1000)).toEqual({ u: 0.5, v: 0 });
  });

  it('keeps a point in a bar at the edge of the picture', () => {
    expect(at(0, 1000, 2000, 900)).toEqual({ u: 0, v: 1 });
  });
});
