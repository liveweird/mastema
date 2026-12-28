import { describe, expect, it, vi } from 'vitest';

import { createSoundEngine, listenForSound } from '../src/audio/engine';
import { lengthOf, SOUND_NAMES, SOUNDS } from '../src/audio/sounds';
import { buildSound, whiteNoise } from '../src/audio/synth';
import { COMBAT_RULES, entry, FEEL } from '../src/content';
import { listenForMute } from '../src/input/input';
import { KEYS } from '../src/input/keys';
import { fakeAudio } from './fake-audio';

const NUMBERS = { volume: 0.5, voices: 3, vary: 0.1 };
const HERE = { gain: 1, pan: 0 };

function engine(random: () => number = () => 0.5) {
  const audio = fakeAudio();
  const open = vi.fn(() => audio.context);
  const made = createSoundEngine({ open, numbers: NUMBERS, random });
  const voices = () => audio.nodes.filter(({ kind }) => kind === 'panner');
  return { ...audio, open, voices, engine: made };
}

describe('the sounds', () => {
  it.each(SOUND_NAMES)('gives %s a shape that starts at once and ends within 1.2 s', (name) => {
    const { layers } = SOUNDS[name];

    expect(Math.min(...layers.map(({ at }) => at))).toBe(0);
    expect(lengthOf(SOUNDS[name])).toBeGreaterThan(0);
    expect(lengthOf(SOUNDS[name])).toBeLessThanOrEqual(1.2);
    for (const layer of layers) {
      expect(layer.attack).toBeGreaterThan(0);
      expect(layer.attack).toBeLessThan(layer.length);
      expect(layer.gain).toBeGreaterThan(0);
      expect(layer.wave === 'noise').toBe(layer.pitch === undefined);
    }
  });

  it.each(SOUND_NAMES)('builds %s so that every source starts and stops', (name) => {
    const { context, sources } = fakeAudio();
    const noise = whiteNoise(context, () => 0.5);

    const { destination } = context;

    const built = buildSound(context, SOUNDS[name].layers, {
      noise,
      destination,
      when: 2,
      rate: 1.1,
      random: () => 0,
    });

    expect(built.sources).toEqual(sources());
    expect(built.nodes).toEqual(expect.arrayContaining(sources()));
    for (const source of sources()) {
      expect(source.started).toBeGreaterThanOrEqual(2);
      expect(source.stops).toHaveLength(1);
      expect(source.stops[0]).toBeGreaterThan(source.started ?? Number.NaN);
      expect(source.stops[0]).toBeLessThanOrEqual(2 + lengthOf(SOUNDS[name]) + 1e-9);
    }
  });
});

describe('the sounds of a door', () => {
  // The next thing that can be heard of a door is the end of the next work at one.
  const over = entry(FEEL, 'standard').door.slide + entry(COMBAT_RULES, 'rules').door.seconds;

  it.each(['doorOpen', 'doorShut', 'doorForced'] as const)(
    'gives %s the time of the slide, and ends it before the next work can be done',
    (name) => {
      expect(lengthOf(SOUNDS[name])).toBeGreaterThan(entry(FEEL, 'standard').door.slide);
      expect(lengthOf(SOUNDS[name])).toBeLessThanOrEqual(over);
    },
  );
});

describe('the sound engine', () => {
  it('is silent until the first key or click, and then opens the audio once', () => {
    const { engine: sound, open, nodes, context } = engine();

    sound.play('hit', HERE);
    expect(open).not.toHaveBeenCalled();
    expect(nodes).toEqual([]);

    context.state = 'suspended';
    sound.unlock();
    sound.unlock();

    expect(open).toHaveBeenCalledOnce();
    expect(context.resumed).toBe(1);
  });

  it.each([
    [
      'cannot be opened',
      () => {
        throw new ReferenceError('AudioContext is not defined');
      },
    ],
    ['has no device', () => ({}) as never],
  ])('never throws when the audio %s', (_why, open) => {
    const sound = createSoundEngine({ open, numbers: NUMBERS });

    expect(() => {
      sound.unlock();
      sound.play('hit', HERE);
      sound.toggleMute();
      sound.stopAll();
    }).not.toThrow();
    expect(sound.playing()).toBe(0);
  });

  it('takes a changed volume and number of voices at once', () => {
    const audio = fakeAudio();
    const numbers = { ...NUMBERS };
    const sound = createSoundEngine({ open: () => audio.context, numbers, random: () => 0.5 });
    sound.unlock();
    const [master] = audio.nodes.filter(({ kind }) => kind === 'gain');

    numbers.volume = 0.9;
    numbers.voices = 1;
    sound.play('hit', HERE);
    sound.play('hit', HERE);

    expect((master as unknown as { gain: { value: number } }).gain.value).toBe(0.9);
    expect(sound.playing()).toBe(1);
  });

  it('places a sound by its loudness and its side', () => {
    const { engine: sound, voices, nodes } = engine(() => 0.5);
    sound.unlock();

    sound.play('hit', { gain: 0.4, pan: -0.7 });

    expect(voices()[0]).toHaveProperty('pan.value', -0.7);
    // With the middle of the range, nothing varies but by half of it.
    const voice = nodes.find((made) => made.connectedTo.includes(voices()[0]));
    expect(voice).toHaveProperty('gain.value', 0.4 * (1 - NUMBERS.vary / 2));
  });

  it('plays each time a little differently, within its bounds', () => {
    const pitch = (random: number): number => {
      const { engine: sound, nodes } = engine(() => random);
      sound.unlock();
      sound.play('parry', HERE);
      const oscillator = nodes.find(({ kind }) => kind === 'oscillator') as unknown as {
        frequency: { changes: [string, number, number][] };
      };
      return oscillator.frequency.changes[0]?.[1] ?? Number.NaN;
    };

    expect(pitch(0) / pitch(0.5)).toBeCloseTo(1 - NUMBERS.vary, 9);
    expect(pitch(1) / pitch(0.5)).toBeCloseTo(1 + NUMBERS.vary, 9);
  });

  it('frees every node of a sound once it has ended', () => {
    const { engine: sound, nodes, end } = engine();
    sound.unlock();
    sound.play('guardBreak', HERE);
    expect(sound.playing()).toBe(1);
    const [master] = nodes;

    end();

    expect(sound.playing()).toBe(0);
    expect(nodes.filter((made) => made !== master && !made.disconnected)).toEqual([]);
  });

  it('plays no more at once than content says, and drops the oldest of the least first', () => {
    const { engine: sound, voices } = engine();
    sound.unlock();

    sound.play('stepWalk', HERE);
    sound.play('hit', HERE);
    sound.play('swing', HERE);
    sound.play('parry', HERE);

    expect(sound.playing()).toBe(NUMBERS.voices);
    expect(voices().map(({ disconnected }) => disconnected)).toEqual([true, false, false, false]);

    // Nothing that matters less than all that plays gets a voice.
    sound.play('stepRun', HERE);
    expect(voices()).toHaveLength(4);
    expect(sound.playing()).toBe(NUMBERS.voices);

    // Of the two that matter most, the older goes first, after the one that matters less.
    sound.play('callStab', HERE);
    sound.play('callLunge', HERE);
    expect(voices().map(({ disconnected }) => disconnected)).toEqual([
      true,
      true,
      true,
      false,
      false,
      false,
    ]);
  });

  it('stops everything that plays', () => {
    const { engine: sound, sources, nodes } = engine();
    sound.unlock();
    sound.play('callLunge', HERE);
    sound.play('death', HERE);

    sound.stopAll();

    expect(sound.playing()).toBe(0);
    for (const source of sources()) {
      // Once as it was built, and once now.
      expect(source.stops).toHaveLength(2);
      expect(source.onended).toBeNull();
    }
    expect(nodes.slice(1).filter((made) => !made.disconnected)).toEqual([]);
  });

  it('plays nothing while the audio is not running', () => {
    const { engine: sound, context } = engine();
    sound.unlock();
    context.state = 'suspended';

    sound.play('hit', HERE);

    expect(sound.playing()).toBe(0);
  });

  it('is silenced and heard again by muting', () => {
    const { engine: sound, nodes } = engine();
    sound.unlock();
    const master = nodes[0];
    expect(master).toHaveProperty('gain.value', NUMBERS.volume);

    expect(sound.toggleMute()).toBe(true);
    expect(master).toHaveProperty('gain.value', 0);
    sound.play('hit', HERE);
    expect(sound.playing()).toBe(0);

    expect(sound.toggleMute()).toBe(false);
    expect(master).toHaveProperty('gain.value', NUMBERS.volume);
  });

  it('keeps a mute chosen before the audio was opened', () => {
    const { engine: sound, nodes } = engine();
    sound.toggleMute();
    sound.unlock();

    expect(nodes[0]).toHaveProperty('gain.value', 0);
  });
});

describe('the loudness that the player chooses', () => {
  /** The gain that all sounds go through. */
  const master = (nodes: readonly { kind: string }[]): number =>
    (nodes.find(({ kind }) => kind === 'gain') as unknown as { gain: { value: number } }).gain
      .value;

  it('is a share of the loudness of content, at once and at each sound after', () => {
    const { engine: sound, nodes } = engine();
    sound.unlock();

    sound.setLoudness(0.4);
    expect(master(nodes)).toBeCloseTo(NUMBERS.volume * 0.4, 12);
    sound.play('hit', HERE);
    expect(master(nodes)).toBeCloseTo(NUMBERS.volume * 0.4, 12);
    sound.setLoudness(1);
    expect(master(nodes)).toBe(NUMBERS.volume);
  });

  it('is silent at 0', () => {
    const { engine: sound, nodes } = engine();
    sound.unlock();

    sound.setLoudness(0);
    sound.play('hit', HERE);

    expect(master(nodes)).toBe(0);
  });

  it('holds for audio that is opened later', () => {
    const { engine: sound, nodes } = engine();

    sound.setLoudness(0.5);
    sound.unlock();

    expect(master(nodes)).toBe(NUMBERS.volume * 0.5);
  });

  it('lies under the mute: M silences it, and M brings it back', () => {
    const { engine: sound, nodes } = engine();
    sound.unlock();
    sound.toggleMute();

    sound.setLoudness(0.5);
    expect(master(nodes)).toBe(0);
    sound.toggleMute();

    expect(master(nodes)).toBe(NUMBERS.volume * 0.5);
  });

  // The menu of the halt changes it, and it is heard once the run goes on.
  it('is taken while halted, without waking the audio', () => {
    let halted = false;
    const audio = fakeAudio();
    const sound = createSoundEngine({
      open: () => audio.context,
      numbers: NUMBERS,
      halted: () => halted,
    });
    sound.unlock();
    halted = true;
    sound.follow();

    sound.setLoudness(0.2);

    expect(master(audio.nodes)).toBeCloseTo(NUMBERS.volume * 0.2, 12);
    expect(audio.context.state).toBe('suspended');
    halted = false;
    sound.follow();
    expect(master(audio.nodes)).toBeCloseTo(NUMBERS.volume * 0.2, 12);
  });
});

describe('the sound of a halted run', () => {
  function halting() {
    const audio = fakeAudio();
    const open = vi.fn(() => audio.context);
    let halted = false;
    const sound = createSoundEngine({ open, numbers: NUMBERS, halted: () => halted });
    const halt = (now: boolean): void => {
      halted = now;
      sound.follow();
    };
    return { ...audio, open, sound, halt };
  }

  it('is suspended, and wakes as the run goes on', () => {
    const { sound, context, halt } = halting();
    sound.unlock();

    halt(true);
    expect([context.state, context.suspended]).toEqual(['suspended', 1]);

    halt(false);
    expect([context.state, context.resumed]).toEqual(['running', 1]);
  });

  it('is not woken by a key or a click, and M does nothing', () => {
    const { sound, context, halt, nodes } = halting();
    sound.unlock();
    halt(true);

    sound.unlock();

    expect(sound.toggleMute()).toBe(false);
    expect([context.state, context.resumed]).toEqual(['suspended', 0]);
    expect(nodes[0]).toHaveProperty('gain.value', NUMBERS.volume);
  });

  it('is opened by no key while halted, and by the next one after', () => {
    const { sound, open, halt } = halting();
    halt(true);

    sound.unlock();
    expect(open).not.toHaveBeenCalled();
    halt(false);
    sound.unlock();

    expect(open).toHaveBeenCalledOnce();
  });

  // A saved run is run again while the game stands halted.
  it('plays nothing while halted, though the audio is open and not yet suspended', () => {
    const { sound, context, halt } = halting();
    sound.unlock();
    halt(true);
    context.state = 'running';

    sound.play('hit', HERE);

    expect(sound.playing()).toBe(0);
  });

  // The browser may still call it running while it is being suspended.
  it('is woken even where it does not yet say that it is suspended', () => {
    const { sound, context, halt } = halting();
    sound.unlock();
    halt(true);
    context.state = 'running';

    halt(false);

    expect(context.resumed).toBe(1);
  });
});

describe('the keys and clicks', () => {
  function listened() {
    const keys = new EventTarget();
    const sound = { unlock: vi.fn(), toggleMute: vi.fn(() => true) };
    listenForSound(keys, sound);
    listenForMute(keys, KEYS, sound.toggleMute);
    const send = (type: string, fields: object = {}) =>
      keys.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), fields));
    return { sound, send };
  }

  it('start the audio', () => {
    const { sound, send } = listened();

    send('keydown', { code: 'KeyW' });
    send('pointerdown');

    expect(sound.unlock).toHaveBeenCalledTimes(2);
    expect(sound.toggleMute).not.toHaveBeenCalled();
  });

  it('mute with M, but not with a key that belongs to the browser, nor while it is held', () => {
    const { sound, send } = listened();

    send('keydown', { code: 'KeyM' });
    send('keydown', { code: 'KeyM', repeat: true });
    send('keydown', { code: 'KeyM', ctrlKey: true });
    send('keydown', { code: 'KeyM', metaKey: true });
    send('keydown', { code: 'KeyM', altKey: true });

    expect(sound.toggleMute).toHaveBeenCalledOnce();
  });
});
