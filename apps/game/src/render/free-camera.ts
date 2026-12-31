// The free camera, which the player moves over a halted run to take a picture: it turns about the
// point that it looks at, comes closer and moves along. How far it goes is content. It decides
// nothing of what is drawn: that stays with the player's place and what he sees. No engine here, so
// that tests run it in Node.
import type { Camera } from '@mastema/contracts';

import { CAMERA_FOV, cameraAround, type CameraView } from './camera';

/** How far a drag as long as the picture is high turns it, in degrees. */
const TURN = { round: 200, down: 110 };
/** How much of the picture's height it walks in a second. */
const WALK = 0.7;
const RADIANS = Math.PI / 180;
/** The height of the picture for each metre that lies between the camera and what it looks at. */
const HIGH = 2 * Math.tan((CAMERA_FOV * RADIANS) / 2);

const within = (value: number, least: number, most: number): number =>
  Math.min(most, Math.max(least, value));

export interface FreeCamera {
  /** Where it stands and looks. The same object for good. */
  readonly view: CameraView;
  /**
   * Begins where this view is, which the run has now. It never looks lower than `floor`, which is as
   * high as what the view looks at if it is not said.
   */
  begin(from: CameraView, floor?: number): void;
  /** Turns about what it looks at, by a drag to the right and up in heights of the picture. */
  turn(right: number, up: number): void;
  /** Moves so that the picture goes along with a drag, in heights of the picture. */
  drag(right: number, up: number): void;
  /** Walks over the floor for so many seconds: to the right, and up the screen, from −1 to 1. */
  walk(right: number, up: number, seconds: number): void;
  /** Goes this many times as far off from what it looks at. */
  further(times: number): void;
}

export function createFreeCamera(numbers: Camera['free']): FreeCamera {
  const view = cameraAround({ x: 0, y: 0, z: 0 });
  /** Where it began: the leash is tied to it, and its height is that of the floor. */
  const start = { x: 0, y: 0, z: 0 };
  /** Which way it stands from what it looks at, how steeply, and how far off. */
  const from = { round: 0, down: 0, far: 1 };

  const place = (): void => {
    const { eye, target } = view;
    const x = target.x - start.x;
    const z = target.z - start.z;
    const out = Math.hypot(x, z);
    if (out > numbers.leash) {
      target.x = start.x + (x * numbers.leash) / out;
      target.z = start.z + (z * numbers.leash) / out;
    }
    const level = from.far * Math.cos(from.down);
    const over = from.far * Math.sin(from.down);
    // Lifted where the camera would come too near to the floor, which it would then cut.
    const least = Math.max(0, numbers.above - over);
    target.y = start.y + within(target.y - start.y, least, Math.max(least, numbers.rise));
    eye.x = target.x + level * Math.sin(from.round);
    eye.y = target.y + over;
    eye.z = target.z + level * Math.cos(from.round);
  };

  return {
    view,
    begin: ({ eye, target }, floor = target.y) => {
      Object.assign(start, target, { y: floor });
      Object.assign(view.target, target);
      const [x, y, z] = [eye.x - target.x, eye.y - target.y, eye.z - target.z];
      from.round = Math.atan2(x, z);
      from.down = Math.atan2(y, Math.hypot(x, z));
      from.far = Math.hypot(x, y, z);
      place();
    },
    turn: (right, up) => {
      from.round -= right * TURN.round * RADIANS;
      from.down = within(
        from.down - up * TURN.down * RADIANS,
        numbers.lowest * RADIANS,
        numbers.highest * RADIANS,
      );
      place();
    },
    drag: (right, up) => {
      const high = from.far * HIGH;
      const sin = Math.sin(from.round);
      const cos = Math.cos(from.round);
      // Up the picture goes partly up and partly away from the camera.
      const away = up * high * Math.sin(from.down);
      view.target.x += -right * high * cos + away * sin;
      view.target.z += right * high * sin + away * cos;
      view.target.y -= up * high * Math.cos(from.down);
      place();
    },
    walk: (right, up, seconds) => {
      const far = (from.far * HIGH * WALK * seconds) / Math.max(1, Math.hypot(right, up));
      const sin = Math.sin(from.round);
      const cos = Math.cos(from.round);
      view.target.x += (right * cos - up * sin) * far;
      view.target.z += (-right * sin - up * cos) * far;
      place();
    },
    further: (times) => {
      from.far = within(from.far * times, numbers.nearest, numbers.farthest);
      place();
    },
  };
}
