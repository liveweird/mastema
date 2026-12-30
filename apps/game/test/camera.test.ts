import { describe, expect, it } from 'vitest';

import { CAMERAS, entry, ROOMS } from '../src/content';
import {
  cameraAround,
  cameraPlace,
  floorShown,
  SCREEN_RIGHT,
  SCREEN_UP,
  zoomWithin,
} from '../src/render/camera';

describe('the camera', () => {
  // Decision 18 of M2: the same side as before, 23 m away and 42 degrees above the floor.
  it('stands a little nearer and steeper than in the first two milestones', () => {
    const { fieldOfView, eye, lookAhead, halfLife } = entry(CAMERAS, 'standard');

    expect({ fieldOfView, lookAhead, halfLife }).toEqual({
      fieldOfView: 32,
      lookAhead: 2.5,
      halfLife: 0.1,
    });
    expect(Math.hypot(eye.x, eye.y, eye.z)).toBeCloseTo(23, 0);
    expect((Math.atan2(eye.y, Math.hypot(eye.x, eye.z)) * 180) / Math.PI).toBeCloseTo(42, 0);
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
    expect(eye.x - target.x).toBeCloseTo(10.3, 9);
    expect(eye.y - target.y).toBeCloseTo(15.4, 9);
    expect(eye.z - target.z).toBeCloseTo(13.6, 9);
  });

  it('follows the player, writing into the view it is given', () => {
    const view = cameraAround({ x: 0, y: 0, z: 0 });

    const moved = cameraAround({ x: -2, y: 0, z: 3 }, view);

    expect(moved).toBe(view);
    expect(view.target).toEqual({ x: -2, y: 0, z: 3 });
    expect(view.eye.x).toBeCloseTo(8.3, 9);
    expect(view.eye.z).toBeCloseTo(16.6, 9);
  });

  it('stands nearer on the same line, and shows as much less of the floor', () => {
    const { eye, target } = cameraAround({ x: 1, y: 2, z: 3 }, undefined, 0.5);
    expect(target).toEqual({ x: 1, y: 2, z: 3 });
    expect(eye.x - target.x).toBeCloseTo(5.15, 9);
    expect(eye.y - target.y).toBeCloseTo(7.7, 9);
    expect(eye.z - target.z).toBeCloseTo(6.8, 9);

    const far = floorShown(16 / 9, 0);
    for (const [i, { x, z }] of floorShown(16 / 9, 0, 0.5).entries()) {
      expect(x).toBeCloseTo((far[i]?.x ?? NaN) / 2, 9);
      expect(z).toBeCloseTo((far[i]?.z ?? NaN) / 2, 9);
    }
  });

  it('goes no nearer and no further off than content allows', () => {
    expect([0, 0.4, 1, 1.3, 9].map(zoomWithin)).toEqual([0.4, 0.4, 1, 1.3, 1.3]);
  });

  // `farClip` of the camera (boot.ts) is 60 m along its look: the floor 6 m under him, at the top of
  // the picture, still lies within it.
  it('never stands so far off that a deep floor is cut from the picture', () => {
    const { zoom, lookAhead } = entry(CAMERAS, 'standard');
    const { eye } = cameraAround({ x: 0, y: 0, z: 0 }, undefined, zoom.farthest);
    const far = Math.hypot(eye.x, eye.y, eye.z);
    for (const { x, z } of floorShown(16 / 9, -6, zoom.farthest)) {
      const along = ((eye.x - x) * eye.x + (eye.y + 6) * eye.y + (eye.z - z) * eye.z) / far;
      expect(along).toBeLessThan(60 - lookAhead);
    }
  });

  it('says which way on the floor is up the screen, and which is right', () => {
    // Up the screen is away from the camera, which stands towards +x and +z.
    expect(SCREEN_UP.x).toBeCloseTo(-10.3 / Math.hypot(10.3, 13.6), 9);
    expect(SCREEN_UP.z).toBeCloseTo(-13.6 / Math.hypot(10.3, 13.6), 9);
    expect(SCREEN_RIGHT).toEqual({ x: -SCREEN_UP.z, z: SCREEN_UP.x });
    expect(SCREEN_RIGHT.x).toBeGreaterThan(0);
    expect(SCREEN_RIGHT.z).toBeLessThan(0);
  });

  it('shows a floor up to four corners, further up the screen than down', () => {
    const corners = floorShown(16 / 9, 0).map(({ x, z }) => ({
      right: (x * SCREEN_RIGHT.x + z * SCREEN_RIGHT.z).toFixed(1),
      up: (x * SCREEN_UP.x + z * SCREEN_UP.z).toFixed(1),
    }));

    expect(corners).toEqual([
      { right: '-8.9', up: '-7.5' },
      { right: '8.9', up: '-7.5' },
      { right: '17.2', up: '14.4' },
      { right: '-17.2', up: '14.4' },
    ]);
  });

  it('shows a floor below further up the screen, and more of it', () => {
    const up = floorShown(16 / 9, -3).map(({ x, z }) =>
      (x * SCREEN_UP.x + z * SCREEN_UP.z).toFixed(1),
    );

    expect(up).toEqual(['-5.6', '-5.6', '20.5', '20.5']);
  });
});
