// Builds the nodes of one sound, from its shape. The interfaces name no more of Web Audio than is
// used here, so that tests run it in Node.
import type { Layer } from './sounds';

export interface Param {
  value: number;
  setValueAtTime(value: number, time: number): unknown;
  linearRampToValueAtTime(value: number, time: number): unknown;
  exponentialRampToValueAtTime(value: number, time: number): unknown;
}

export interface AudioPart {
  connect(to: unknown): unknown;
  disconnect(): void;
}

export interface SoundSource extends AudioPart {
  onended: unknown;
  stop(when?: number): void;
}

interface Oscillator extends SoundSource {
  type: string;
  readonly frequency: Param;
  start(when?: number): void;
}

interface NoisePlayer extends SoundSource {
  buffer: unknown;
  loop: boolean;
  start(when?: number, offset?: number): void;
}

export interface Noise {
  readonly duration: number;
}

export interface AudioGraph {
  readonly currentTime: number;
  readonly sampleRate: number;
  readonly destination: unknown;
  createGain(): AudioPart & { readonly gain: Param };
  createOscillator(): Oscillator;
  createBufferSource(): NoisePlayer;
  createBiquadFilter(): AudioPart & { type: string; readonly frequency: Param; readonly Q: Param };
  createStereoPanner(): AudioPart & { readonly pan: Param };
  createBuffer(
    channels: number,
    length: number,
    sampleRate: number,
  ): Noise & { getChannelData(channel: number): Float32Array };
}

/** The share of its loudest to which a layer dies away before it is cut. */
const SILENT = 0.001;
/** In seconds. Every sound takes its noise from a different place of these. */
const NOISE_SECONDS = 2;

/** White noise to take from. `random` gives numbers from 0 to below 1. */
export function whiteNoise(graph: AudioGraph, random: () => number): Noise {
  const buffer = graph.createBuffer(1, NOISE_SECONDS * graph.sampleRate, graph.sampleRate);
  const samples = buffer.getChannelData(0);
  for (let i = 0; i < samples.length; i++) samples[i] = random() * 2 - 1;
  return buffer;
}

export interface Built {
  readonly sources: readonly SoundSource[];
  /** Every node, the sources among them: all are to be disconnected once it has ended. */
  readonly nodes: readonly AudioPart[];
}

function glide(param: Param, [from, to]: readonly [number, number], at: number, end: number): void {
  param.setValueAtTime(from, at);
  param.exponentialRampToValueAtTime(to, end);
}

export interface BuildOptions {
  readonly noise: Noise;
  readonly destination: unknown;
  /** When it starts, in the time of the audio. */
  readonly when: number;
  /** Scales every pitch and filter: 1 leaves the sound as it is shaped. */
  readonly rate: number;
  readonly random: () => number;
}

/** Schedules the layers of a sound. Each source is told when to stop. */
export function buildSound(
  graph: AudioGraph,
  layers: readonly Layer[],
  { noise, destination, when, rate, random }: BuildOptions,
): Built {
  const sources: SoundSource[] = [];
  const nodes: AudioPart[] = [];
  const pitched = ([from, to]: readonly [number, number]): [number, number] => [
    from * rate,
    to * rate,
  ];

  for (const { wave, at, attack, length, gain, pitch, filter, ceiling, flutter } of layers) {
    const start = when + at;
    const end = start + length;
    const chain: AudioPart[] = [];

    if (wave === 'noise') {
      const source = graph.createBufferSource();
      source.buffer = noise;
      source.loop = true;
      source.start(start, random() * noise.duration);
      source.stop(end);
      sources.push(source);
      chain.push(source);
    } else {
      const source = graph.createOscillator();
      source.type = wave;
      if (pitch) glide(source.frequency, pitched(pitch), start, end);
      source.start(start);
      source.stop(end);
      sources.push(source);
      chain.push(source);
    }

    if (filter) {
      const node = graph.createBiquadFilter();
      node.type = filter.type;
      node.Q.value = filter.q;
      glide(node.frequency, pitched(filter.sweep), start, end);
      chain.push(node);
    }
    if (ceiling !== undefined) {
      const node = graph.createBiquadFilter();
      node.type = 'lowpass';
      node.Q.value = 0;
      node.frequency.value = ceiling * rate;
      chain.push(node);
    }

    const envelope = graph.createGain();
    envelope.gain.setValueAtTime(0, start);
    envelope.gain.linearRampToValueAtTime(gain, start + attack);
    envelope.gain.exponentialRampToValueAtTime(gain * SILENT, end);
    chain.push(envelope);

    if (flutter) {
      // The loudness swings between 1 − depth and 1.
      const tremble = graph.createGain();
      tremble.gain.value = 1 - flutter.depth / 2;
      const swing = graph.createOscillator();
      swing.type = 'sine';
      swing.frequency.value = flutter.rate;
      const depth = graph.createGain();
      depth.gain.value = flutter.depth / 2;
      swing.connect(depth);
      depth.connect(tremble.gain);
      swing.start(start);
      swing.stop(end);
      sources.push(swing);
      nodes.push(swing, depth);
      chain.push(tremble);
    }

    chain.forEach((node, i) => node.connect(chain[i + 1] ?? destination));
    nodes.push(...chain);
  }
  return { sources, nodes };
}
