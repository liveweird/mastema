// Puts the camera of the scene where the view says that it stands.
import type { Room } from '@mastema/contracts';
import type { Point } from '@mastema/sim';
import type * as pc from 'playcanvas';

import { cameraAround, cameraPlace, type CameraView, copyView, placeCamera } from './camera';
import type { CameraRig } from './camera-rig';

export interface CameraDraw {
  /** Where the camera stands now. The same object for good. */
  readonly view: CameraView;
  /** Where the run has it stand, whoever holds it. The same object for good. */
  readonly own: CameraView;
  /** Puts it where it belongs, `part` of the way through the last tick. */
  readonly follow: (part: number) => void;
  /** Has it look at a place instead, for the build before the run. */
  readonly warm: (at: Point) => () => void;
  /** Has it stand where this view is from the next `follow` on. `null` gives it back to the run. */
  readonly hold: (held: CameraView | null) => void;
}

/**
 * `follow` runs every frame and allocates nothing. Without a `rig`, in a room without a player, the
 * run has the camera stand still.
 */
export function createCameraDraw(
  camera: pc.Entity,
  room: Room,
  rig: Pick<CameraRig, 'between'> | undefined,
): CameraDraw {
  const own = cameraPlace(room);
  const view = cameraPlace(room);
  placeCamera(camera, view);
  let looks: CameraView | null = null;
  let holds: CameraView | null = null;
  return {
    view,
    own,
    // Placed anew each frame, for the shake moves the camera off its place.
    follow: (part) => {
      rig?.between(part, own);
      copyView(holds ?? own, view);
      placeCamera(camera, looks ?? view);
    },
    warm: (at) => {
      looks = cameraAround(at);
      return () => {
        looks = null;
      };
    },
    hold: (held) => {
      holds = held;
    },
  };
}
