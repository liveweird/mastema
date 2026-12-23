import { describe, expect, it } from 'vitest';

import { entry, ROOMS } from '../src/content';
import { cameraPlace } from '../src/render/camera';

describe('the camera', () => {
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
});
