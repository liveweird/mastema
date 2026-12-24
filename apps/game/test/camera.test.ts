import { describe, expect, it } from 'vitest';

import { CAMERAS, entry, ROOMS } from '../src/content';
import { cameraAround, cameraPlace, SCREEN_RIGHT, SCREEN_UP } from '../src/render/camera';

describe('the camera', () => {
  it('stands where it did in the first two milestones', () => {
    expect(entry(CAMERAS, 'standard')).toMatchObject({
      fieldOfView: 32,
      eye: { x: 12.6, y: 16, z: 16.5 },
      lookAhead: 0,
      halfLife: 0,
    });
  });

  it("keeps M0's view in a room without a player", () => {
    expect(cameraPlace(entry(ROOMS, 'torch-room'))).toEqual({
      eye: { x: 12, y: 16, z: 16 },
      target: { x: -0.6, y: 0, z: -0.5 },
    });
  });

  it('looks at the player from the same angle', () => {
    const { eye, target } = cameraPlace(entry(ROOMS, 'duel'));

    expect(target).toEqual({ x: 7, y: 0, z: 0 });
    expect(eye.x - target.x).toBeCloseTo(12.6, 9);
    expect(eye.y - target.y).toBeCloseTo(16, 9);
    expect(eye.z - target.z).toBeCloseTo(16.5, 9);
  });

  it('follows the player, writing into the view it is given', () => {
    const view = cameraAround({ x: 0, y: 0, z: 0 });

    const moved = cameraAround({ x: -2, y: 0, z: 3 }, view);

    expect(moved).toBe(view);
    expect(view.target).toEqual({ x: -2, y: 0, z: 3 });
    expect(view.eye.x).toBeCloseTo(10.6, 9);
    expect(view.eye.z).toBeCloseTo(19.5, 9);
  });

  it('says which way on the floor is up the screen, and which is right', () => {
    // Up the screen is away from the camera, which stands towards +x and +z.
    expect(SCREEN_UP.x).toBeCloseTo(-12.6 / Math.hypot(12.6, 16.5), 9);
    expect(SCREEN_UP.z).toBeCloseTo(-16.5 / Math.hypot(12.6, 16.5), 9);
    expect(SCREEN_RIGHT).toEqual({ x: -SCREEN_UP.z, z: SCREEN_UP.x });
    expect(SCREEN_RIGHT.x).toBeGreaterThan(0);
    expect(SCREEN_RIGHT.z).toBeLessThan(0);
  });
});
