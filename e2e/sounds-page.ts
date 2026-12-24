// Renders one sound offline, in a page of its own. `sounds.spec.ts` builds this into a script.
import { lengthOf, type SoundName, SOUNDS } from '../apps/game/src/audio/sounds';
import { buildSound, whiteNoise } from '../apps/game/src/audio/synth';

export const SAMPLE_RATE = 48_000;

/** The same noise every time, so that the numbers of a sound hold from run to run. */
function seeded(): () => number {
  let state = 1;
  return () => {
    state = (Math.imul(state, 0x19660d) + 0x3c6ef35f) >>> 0;
    return state / 0x1_0000_0000;
  };
}

/** The samples of a sound as it is shaped: at full loudness, straight ahead, not varied. */
export async function renderSound(name: SoundName): Promise<number[]> {
  // A little longer than the sound, so that a tail that ran over would show.
  const samples = Math.ceil((lengthOf(SOUNDS[name]) + 0.3) * SAMPLE_RATE);
  const context = new OfflineAudioContext(1, samples, SAMPLE_RATE);
  const random = seeded();
  buildSound(context, SOUNDS[name].layers, {
    noise: whiteNoise(context, random),
    destination: context.destination,
    when: 0,
    rate: 1,
    random,
  });
  const rendered = await context.startRendering();
  return Array.from(rendered.getChannelData(0));
}
