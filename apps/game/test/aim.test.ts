import * as fc from 'fast-check';
import * as pc from 'playcanvas';
import { describe, expect, it } from 'vitest';

import { createAim, floorUnder, spotInPicture } from '../src/input/aim';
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

          expect(createAim(aspect)(at, spot, out)).toBe(true);

          const seen = engineSpot(at, new pc.Vec3(out.x, 0, out.z), aspect);
          expect(seen.u).toBeCloseTo(spot.u, 4);
          expect(seen.v).toBeCloseTo(spot.v, 4);
        },
      ),
    );
  });

  it('is nowhere for a ray that does not come down', () => {
    const out = { x: 1, z: 2 };

    expect(
      floorUnder(cameraAround({ x: 0, y: 0, z: 0 }), CAMERA_FOV, 1, { u: 0.5, v: -2 }, out),
    ).toBe(false);
    expect(out).toEqual({ x: 1, z: 2 });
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
