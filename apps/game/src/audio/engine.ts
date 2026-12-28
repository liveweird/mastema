// Plays the sounds. The audio is opened on the first key or click, and where there is none the game
// goes on in silence. No more voices play at once than content says, and each frees its nodes when
// it ends. No Web Audio types here, so that tests run it in Node.
import type { Feel } from '@mastema/contracts';

import type { Listening } from '../input/input';
import { type Shape, type SoundName, SOUNDS } from './sounds';
import { type AudioGraph, type Built, buildSound, type Noise, whiteNoise } from './synth';

/** How loud a sound is, from 0 to 1, and how far to a side, from -1 (left) to 1. */
export interface Placed {
  readonly gain: number;
  readonly pan: number;
}

/** Plays the sounds. */
export interface SoundPlayer {
  play(sound: SoundName, place: Placed): void;
  stopAll(): void;
}

export interface SoundContext extends AudioGraph {
  readonly state: string;
  resume(): Promise<unknown>;
  suspend(): Promise<unknown>;
}

export interface SoundEngine extends SoundPlayer {
  /** Opens or wakes the audio. Call it on a key or a click, or the browser refuses. */
  unlock(): void;
  /** Returns whether it is muted now. */
  toggleMute(): boolean;
  /** Call when a halt begins or ends: the audio is suspended for as long as it lasts. */
  follow(): void;
  /** How many sounds play. */
  playing(): number;
}

export interface SoundOptions {
  readonly open: () => SoundContext;
  readonly numbers: Pick<Feel['sound'], 'volume' | 'voices' | 'vary'>;
  /** Only varies the sounds: the simulation never sees it. From 0 to below 1. */
  readonly random?: () => number;
  /** Whether the run is halted: then no key or click wakes the audio, and none mutes it. */
  readonly halted?: () => boolean;
}

interface Voice {
  readonly priority: Shape['priority'];
  readonly built: Built;
}

interface Opened {
  readonly context: SoundContext;
  readonly master: ReturnType<SoundContext['createGain']>;
  readonly noise: Noise;
}

/** The numbers are read on each use, so that a change of them applies at once. */
export function createSoundEngine({
  open,
  numbers,
  random = Math.random,
  halted = () => false,
}: SoundOptions): SoundEngine {
  let audio: Opened | undefined;
  let muted = false;
  /** The oldest first. */
  const playing: Voice[] = [];

  /** Takes a voice off the list and disconnects all of it. */
  const free = (voice: Voice): void => {
    const place = playing.indexOf(voice);
    if (place < 0) return;
    playing.splice(place, 1);
    for (const node of voice.built.nodes) node.disconnect();
  };

  const stop = (voice: Voice): void => {
    for (const source of voice.built.sources) {
      source.onended = null;
      source.stop();
    }
    free(voice);
  };

  /** Makes room for one more, unless all that plays matters more than it. */
  const room = (priority: Shape['priority']): boolean => {
    if (playing.length < numbers.voices) return true;
    let least: Voice | undefined;
    for (const voice of playing) {
      if (!least || voice.priority < least.priority) least = voice;
    }
    if (!least || least.priority > priority) return false;
    stop(least);
    return true;
  };

  const play = (name: SoundName, { gain, pan }: Placed): void => {
    if (!audio || muted || audio.context.state !== 'running') return;
    const { priority, layers }: Shape = SOUNDS[name];
    if (!room(priority)) return;
    const { context, master, noise } = audio;
    const { volume, vary } = numbers;
    master.gain.value = volume;
    const loudness = context.createGain();
    loudness.gain.value = gain * (1 - vary * random());
    const side = context.createStereoPanner();
    side.pan.value = pan;
    loudness.connect(side);
    side.connect(master);
    const built = buildSound(context, layers, {
      noise,
      destination: loudness,
      when: context.currentTime,
      rate: 1 + vary * (2 * random() - 1),
      random,
    });
    const voice = { priority, built: { ...built, nodes: [...built.nodes, loudness, side] } };
    playing.push(voice);
    let going = built.sources.length;
    for (const source of built.sources) {
      source.onended = () => {
        going -= 1;
        if (going === 0) free(voice);
      };
    }
  };

  return {
    unlock: () => {
      if (halted()) return;
      try {
        if (!audio) {
          const context = open();
          const noise = whiteNoise(context, random);
          const master = context.createGain();
          master.gain.value = muted ? 0 : numbers.volume;
          master.connect(context.destination);
          audio = { context, master, noise };
        }
        if (audio.context.state === 'suspended') {
          // Refused until the browser counts the key or click: the next one tries again.
          void audio.context.resume().catch(() => undefined);
        }
      } catch {
        // No audio here: the game goes on in silence.
      }
    },
    toggleMute: () => {
      if (halted()) return muted;
      muted = !muted;
      if (audio) audio.master.gain.value = muted ? 0 : numbers.volume;
      return muted;
    },
    follow: () => {
      // Audio that is not open yet is opened by the next key or click.
      if (!audio) return;
      const { context } = audio;
      // Woken whatever it says: it may still call itself running while it is being suspended.
      // Refused, the next key or click tries again.
      void (halted() ? context.suspend() : context.resume()).catch(() => undefined);
    },
    play,
    stopAll: () => {
      for (const voice of [...playing]) stop(voice);
    },
    playing: () => playing.length,
  };
}

/** The fields of the browser's events that are read here. */
interface Pressed extends Event {
  readonly code: string;
  readonly repeat?: boolean;
  readonly ctrlKey?: boolean;
  readonly metaKey?: boolean;
  readonly altKey?: boolean;
}

/** The first key or click opens the audio, and M mutes it. */
export function listenForSound(keys: Listening, sound: SoundEngine): void {
  keys.addEventListener('keydown', (event) => {
    const { code, repeat, ctrlKey, metaKey, altKey } = event as Pressed;
    sound.unlock();
    // With Ctrl, Alt or Cmd the key belongs to the browser.
    if (code === 'KeyM' && !repeat && !ctrlKey && !metaKey && !altKey) sound.toggleMute();
  });
  keys.addEventListener('pointerdown', () => {
    sound.unlock();
  });
}
