// What can be said of a sound by numbers, and how to write it down as a WAV file.

export interface Measures {
  /** The farthest a sample goes from 0: 1 is all there is. */
  readonly peak: number;
  /** Until it falls under a hundredth of its peak for good, in seconds. */
  readonly length: number;
  /** The mean frequency of its spectrum, weighted by magnitude, in hertz: its brightness. */
  readonly centroid: number;
  /** When the loudest stretch of 5 ms comes, in seconds. */
  readonly loudestAt: number;
  /** By when half, and nine tenths, of its energy have arrived, in seconds. */
  readonly half: number;
  readonly most: number;
  /** How often its loudness rises past 35 % of the loudest, having fallen under 15 %. */
  readonly bursts: number;
}

/** The magnitudes of the spectrum: the radix-2 transform of the samples, padded with silence. */
function spectrum(samples: readonly number[]): Float64Array {
  let size = 1;
  while (size < samples.length) size *= 2;
  const real = new Float64Array(size);
  const imaginary = new Float64Array(size);
  real.set(samples);
  for (let i = 1, j = 0; i < size; i++) {
    let bit = size >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      const swap = real[i] ?? 0;
      real[i] = real[j] ?? 0;
      real[j] = swap;
    }
  }
  for (let width = 2; width <= size; width *= 2) {
    for (let start = 0; start < size; start += width) {
      for (let k = 0; k < width / 2; k++) {
        const angle = (-2 * Math.PI * k) / width;
        const cos = Math.cos(angle);
        const sin = Math.sin(angle);
        const a = start + k;
        const b = a + width / 2;
        const re = (real[b] ?? 0) * cos - (imaginary[b] ?? 0) * sin;
        const im = (real[b] ?? 0) * sin + (imaginary[b] ?? 0) * cos;
        real[b] = (real[a] ?? 0) - re;
        imaginary[b] = (imaginary[a] ?? 0) - im;
        real[a] = (real[a] ?? 0) + re;
        imaginary[a] = (imaginary[a] ?? 0) + im;
      }
    }
  }
  return real.slice(0, size / 2).map((re, i) => Math.hypot(re, imaginary[i] ?? 0));
}

export function measure(samples: readonly number[], rate: number): Measures {
  const peak = samples.reduce((most, sample) => Math.max(most, Math.abs(sample)), 0);
  const last = samples.findLastIndex((sample) => Math.abs(sample) > peak / 100);

  const magnitudes = spectrum(samples);
  const perBin = rate / 2 / magnitudes.length;
  let weighted = 0;
  let total = 0;
  for (const [bin, magnitude] of magnitudes.entries()) {
    weighted += bin * perBin * magnitude;
    total += magnitude;
  }

  const width = Math.round(rate * 0.005);
  const energies: number[] = [];
  for (let start = 0; start < samples.length; start += width) {
    energies.push(samples.slice(start, start + width).reduce((sum, x) => sum + x * x, 0));
  }
  const loudness = energies.map((energy) => Math.sqrt(energy / width));
  const loudest = Math.max(...loudness);
  const all = energies.reduce((sum, energy) => sum + energy, 0);
  const by = (share: number): number => {
    let sum = 0;
    const window = energies.findIndex((energy) => (sum += energy) >= all * share);
    return ((window + 1) * width) / rate;
  };
  let bursts = 0;
  let quiet = true;
  for (const level of loudness) {
    if (quiet && level > loudest * 0.35) {
      bursts += 1;
      quiet = false;
    } else if (level < loudest * 0.15) quiet = true;
  }

  return {
    peak,
    length: (last + 1) / rate,
    centroid: total > 0 ? weighted / total : 0,
    loudestAt: (loudness.indexOf(loudest) * width) / rate,
    half: by(0.5),
    most: by(0.9),
    bursts,
  };
}

/** One channel of 16 bit PCM. */
export function wavOf(samples: readonly number[], rate: number): Buffer {
  const data = samples.length * 2;
  const file = Buffer.alloc(44 + data);
  file.write('RIFF', 0);
  file.writeUInt32LE(36 + data, 4);
  file.write('WAVEfmt ', 8);
  file.writeUInt32LE(16, 16);
  file.writeUInt16LE(1, 20);
  file.writeUInt16LE(1, 22);
  file.writeUInt32LE(rate, 24);
  file.writeUInt32LE(rate * 2, 28);
  file.writeUInt16LE(2, 32);
  file.writeUInt16LE(16, 34);
  file.write('data', 36);
  file.writeUInt32LE(data, 40);
  for (const [i, sample] of samples.entries()) {
    file.writeInt16LE(Math.round(Math.max(-1, Math.min(1, sample)) * 32767), 44 + i * 2);
  }
  return file;
}
