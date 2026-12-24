// Puts the feel of a fight together in the browser: the pause for the loop, the flashes, the shake
// and the sparks for the picture, and the sound.
import type * as pc from 'playcanvas';

import { createSoundEngine, listenForSound } from '../audio/engine';
import { entry, FEEL, SENSES_RULES } from '../content';
import type { Duel } from '../duel';
import type { Listening } from '../input/input';
import type { PlayerView } from '../render/view';
import { createFeel } from './index';
import { createHitPause, type HitPause } from './hit-pause';
import { createSparkView } from './spark-view';
import { createSparks } from './sparks';
import { createFlashView, shakeCamera } from './view';

export interface AttachedFeel {
  /** For the loop to hold by. */
  readonly pause: HitPause;
  /** Call once the figures and the camera are where they belong for this frame. */
  readonly draw: (part: number) => void;
  readonly sounds: () => readonly string[];
  /** Call when the numbers of content/feel have been changed. */
  readonly retune: () => void;
}

export interface AttachOptions {
  readonly app: pc.AppBase;
  readonly camera: pc.Entity;
  readonly duel: Duel;
  /** What of each character shows. The player's own is the one who listens. */
  readonly view: PlayerView;
  /** The window: it gives the first key or click. */
  readonly keys: Listening;
}

export function attachFeel({ app, camera, duel, view, keys }: AttachOptions): AttachedFeel {
  const numbers = entry(FEEL, 'standard');
  const pause = createHitPause();
  const player = createSoundEngine({ open: () => new AudioContext(), numbers: numbers.sound });
  listenForSound(keys, player);
  const feel = createFeel({
    duel,
    listener: view.player,
    feel: numbers,
    noise: entry(SENSES_RULES, 'rules').noise,
    pause,
    player,
  });
  const flash = createFlashView(app, numbers.flash);
  const struck = createSparks(duel, numbers.sparks, view.share);
  const sparks = createSparkView(app, camera, numbers.sparks, struck);
  const offset = { x: 0, z: 0 };
  return {
    pause,
    sounds: feel.sounds,
    retune: () => {
      // The rest of the numbers are read where they are used.
      flash.retune();
      sparks.retune();
    },
    draw: (part) => {
      for (let id = 0; id < duel.sim.characters.length; id++) {
        flash(id, feel.flashing(id), view.share(id, part));
      }
      shakeCamera(camera, feel.shake(part, offset));
      sparks(part);
    },
  };
}
