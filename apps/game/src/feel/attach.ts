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
import { createSlowAim, isReady } from './slow-aim';
import { createSparkView } from './spark-view';
import { createSparks } from './sparks';
import { createFlashView, shakeCamera } from './view';

export interface AttachedFeel {
  /** For the loop to hold by. */
  readonly pause: HitPause;
  /** For the loop: how much of these seconds the game gets, for it runs slower while he aims. */
  readonly slowed: (seconds: number) => number;
  /** Call once the figures and the camera are where they belong for this frame. */
  readonly draw: (part: number) => void;
  readonly sounds: () => readonly string[];
  /** Call when a halt begins or ends, for the sounds. */
  readonly followHalt: () => void;
  /** Call when the numbers of content/feel have been changed. */
  readonly retune: () => void;
  /** Lights up every figure for the build before the run (`feel/view.ts`). */
  readonly warm: () => () => void;
}

export interface AttachOptions {
  readonly app: pc.AppBase;
  readonly camera: pc.Entity;
  readonly duel: Duel;
  /** What of each character shows. The player's own is the one who listens. */
  readonly view: PlayerView;
  /** The window: it gives the first key or click. */
  readonly keys: Listening;
  /** The skill that the player holds a key for, to place it, or `null`. */
  readonly placing: () => string | null;
  /** Whether the run is halted. */
  readonly halted: () => boolean;
}

export function attachFeel({
  app,
  camera,
  duel,
  view,
  keys,
  placing,
  halted,
}: AttachOptions): AttachedFeel {
  const numbers = entry(FEEL, 'standard');
  const pause = createHitPause();
  const slowAim = createSlowAim(() => numbers.slowAim);
  duel.listen({
    restarted: () => {
      slowAim.clear();
    },
  });
  const open = (): AudioContext => new AudioContext();
  const player = createSoundEngine({ open, numbers: numbers.sound, halted });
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
    slowed: (seconds) => {
      const skill = placing();
      const { player: id } = view;
      const ready = id !== undefined && skill !== null && isReady(duel, id, skill);
      return slowAim.pass(seconds, skill, ready);
    },
    sounds: feel.sounds,
    followHalt: () => {
      player.follow();
    },
    warm: flash.warm,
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
