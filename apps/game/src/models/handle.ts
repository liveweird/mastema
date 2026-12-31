// What the page of the model browser can ask of the stage that it shows (boot.ts): its lights, the
// act of the figure or the state of the thing, and the camera. No DOM and no engine, so that tests
// run it in Node.
import type { Camera } from '@mastema/contracts';

import type { Switch } from '../debug/picture';
import type { Duel } from '../duel';
import type { Frame } from '../render/frame';
import type { FreeCamera } from '../render/free-camera';
import { type Act, actNamed } from './acts';
import type { ModelsState } from './address';
import type { Lights } from './built';
import { type Model, type State, stateNamed } from './catalogue';
import type { ActClock } from './clock';
import { type Lamp, presetNamed } from './lighting';
import { STAGE_FLOOR } from './stage';

/** What is shown, written as the player changes it. The run takes its lights from it (stage.ts). */
export type Shown = { -readonly [K in keyof ModelsState]: ModelsState[K] };

/** How far the turntable turns in a second, as a drag to the side in heights of the picture. */
const TURNS = 0.1;

export interface StageControls {
  readonly model: Model;
  /** The acts of its figure, in the order of the list; none for a thing. */
  readonly acts: readonly Act[];
  /** The states of its thing; none for a figure, and for a thing that is only ever one way. */
  readonly states: readonly State[];
  /** What is shown, as the address names it. A copy. */
  readonly state: () => ModelsState;
  /** Lights the stage as the preset of this id says. */
  readonly light: (preset: string) => void;
  /** Lights the lamp as it is set, or puts it out with `null`. */
  readonly lamp: (lamp: Lamp | null) => void;
  /** Has the figure do the act of this id from its start, or shows the thing in this state. */
  readonly act: (id: string) => void;
  /** Whether the act goes on with the run. */
  readonly playing: () => boolean;
  /** How far into the act it is, in ticks. */
  readonly at: () => number;
  readonly play: () => void;
  readonly pause: () => void;
  /** Stops the act and goes on by so many ticks, or back. */
  readonly step: (by: number) => void;
  /** Turns the camera by a drag to the right and up, in heights of the picture. */
  readonly turn: (right: number, up: number) => void;
  /** Takes the camera this many times as far off. */
  readonly zoom: (times: number) => void;
  /** Puts the camera back where it began. */
  readonly reset: () => void;
  readonly turntable: (on: boolean) => void;
  readonly turning: () => boolean;
}

/** The handle that the page is given. */
export interface ModelsStage extends StageControls {
  /** Resolves once it can be seen: paused, with its first frame, or else as it begins to move. */
  readonly begun: Promise<void>;
  /** Has it stand for good, as after a failure. */
  readonly stop: () => void;
  /** The tick of the stage's run. */
  readonly tick: () => number;
}

/**
 * Takes what is set at the next frame, and only the last of it: a change of light begins the run
 * anew, which a slider would otherwise do at each step.
 */
export function lastPerFrame<T>(
  take: (value: T) => void,
  atNextFrame: (run: () => void) => void,
): (value: T) => void {
  let waiting: { value: T } | null = null;
  return (value) => {
    const asked = waiting !== null;
    waiting = { value };
    if (asked) return;
    atNextFrame(() => {
      const last = waiting;
      waiting = null;
      if (last) take(last.value);
    });
  };
}

export function createStageHandle({
  shown,
  model,
  acts,
  duel,
  clock,
  camera,
  still,
  frame,
  off,
  leftOut: begun,
  redraw,
}: {
  readonly shown: Shown;
  readonly model: Model;
  readonly acts: readonly Act[];
  readonly duel: Pick<Duel, 'restart'>;
  /** That of the figure's act, or `null` for a thing. */
  readonly clock: ActClock | null;
  readonly camera: FreeCamera;
  /** Where the camera begins. */
  readonly still: Camera['still'];
  readonly frame: Pick<Frame, 'set'>;
  /** The effects that the page leaves out, whatever the light. */
  readonly off: readonly Switch[];
  /** What the frame leaves out beside them as it is given: that of the preset it was made with. */
  readonly leftOut: readonly Switch[];
  /** Shows a change on a page that does not draw of itself. */
  readonly redraw: () => void;
}): {
  readonly controls: StageControls;
  /** As `light`, `lamp` and `act` of a thing at once, without a picture: for the build. */
  readonly enter: (lights: Lights) => void;
  /** Call with the seconds of each frame: the turntable goes by them. */
  readonly passed: (seconds: number) => void;
} {
  /** What the preset leaves out, as the frame has it now. */
  let leftOut = begun.join();
  let turning = false;

  const states = model.kind === 'thing' ? model.states : [];

  const enter = ({ light, lamp, clip }: Lights): void => {
    const preset = presetNamed(light);
    shown.light = preset.id;
    shown.lamp = lamp;
    // A figure's act is its clock's.
    if (model.kind === 'thing') shown.clip = stateNamed(model, clip);
    // Only when it changes: the engine builds the frame's passes anew.
    if (preset.off.join() !== leftOut) {
      leftOut = preset.off.join();
      frame.set([...off, ...preset.off]);
    }
    const refused = duel.restart();
    if (refused !== null) throw new Error(refused);
  };
  /** Does it, and shows what has changed. */
  const seen = (change: () => void): void => {
    change();
    redraw();
  };

  return {
    enter,
    passed: (seconds) => {
      if (turning) camera.turn(seconds * TURNS, 0);
    },
    controls: {
      model,
      acts,
      states,
      state: () => ({ ...shown }),
      light: (preset) => {
        seen(() => {
          enter({ ...shown, light: preset });
        });
      },
      lamp: (lamp) => {
        seen(() => {
          enter({ ...shown, lamp });
        });
      },
      act: (id) => {
        seen(() => {
          if (!clock) {
            enter({ ...shown, clip: id });
            return;
          }
          clock.pick(actNamed(acts, id));
          shown.clip = clock.act.id;
        });
      },
      playing: () => clock?.playing ?? false,
      at: () => clock?.at ?? 0,
      play: () => {
        clock?.play();
      },
      pause: () => {
        seen(() => {
          clock?.pause();
        });
      },
      step: (by) => {
        seen(() => {
          clock?.step(by);
        });
      },
      turn: (right, up) => {
        seen(() => {
          camera.turn(right, up);
        });
      },
      zoom: (times) => {
        seen(() => {
          camera.further(times);
        });
      },
      reset: () => {
        seen(() => {
          camera.begin(still, STAGE_FLOOR);
        });
      },
      turntable: (on) => {
        turning = on;
      },
      turning: () => turning,
    },
  };
}
