// A stand-in for Web Audio that writes down what is built, so that the engine can be tested in Node.
import type { AudioGraph, Param } from '../src/audio/synth';

interface FakeParam extends Param {
  readonly changes: (readonly [string, number, number])[];
}

function param(value = 0): FakeParam {
  const changes: (readonly [string, number, number])[] = [];
  return {
    value,
    changes,
    setValueAtTime: (to, time) => changes.push(['set', to, time]),
    linearRampToValueAtTime: (to, time) => changes.push(['linear', to, time]),
    exponentialRampToValueAtTime: (to, time) => changes.push(['exponential', to, time]),
  };
}

export interface FakeNode {
  readonly kind: string;
  connectedTo: unknown[];
  disconnected: boolean;
  connect(to: unknown): void;
  disconnect(): void;
}

export interface FakeSource extends FakeNode {
  started: number | undefined;
  stops: (number | undefined)[];
  onended: unknown;
  start(when?: number): void;
  stop(when?: number): void;
}

export function fakeAudio() {
  const nodes: FakeNode[] = [];
  const node = <T extends object>(kind: string, extra: T): FakeNode & T => {
    const made: FakeNode = {
      kind,
      connectedTo: [],
      disconnected: false,
      connect(to) {
        this.connectedTo.push(to);
      },
      disconnect() {
        this.disconnected = true;
      },
    };
    const both = Object.assign(made, extra);
    nodes.push(both);
    return both;
  };
  const source = <T extends object>(kind: string, extra: T) =>
    node(kind, {
      ...extra,
      started: undefined as number | undefined,
      stops: [] as (number | undefined)[],
      onended: null,
      start(this: FakeSource, when?: number) {
        this.started = when ?? 0;
      },
      stop(this: FakeSource, when?: number) {
        this.stops.push(when);
      },
    });
  const context = {
    state: 'running',
    currentTime: 0,
    sampleRate: 1000,
    destination: {},
    resumed: 0,
    suspended: 0,
    suspend(): Promise<void> {
      this.suspended += 1;
      this.state = 'suspended';
      return Promise.resolve();
    },
    resume(): Promise<void> {
      this.resumed += 1;
      this.state = 'running';
      return Promise.resolve();
    },
    createGain: () => node('gain', { gain: param(1) }),
    createOscillator: () => source('oscillator', { type: '', frequency: param() }),
    createBufferSource: () => source('buffer', { buffer: null, loop: false }),
    createBiquadFilter: () => node('filter', { type: '', frequency: param(), Q: param() }),
    createStereoPanner: () => node('panner', { pan: param() }),
    createBuffer: (_channels: number, samples: number, rate: number) => {
      const data = new Float32Array(samples);
      return { duration: samples / rate, getChannelData: () => data };
    },
  } satisfies AudioGraph & {
    state: string;
    resume(): Promise<void>;
    suspend(): Promise<void>;
    resumed: number;
    suspended: number;
  };

  const sources = (): FakeSource[] => nodes.filter((made): made is FakeSource => 'start' in made);
  /** Every source that is still going ends, as the browser would say when its time has come. */
  const end = (): void => {
    for (const made of sources()) {
      if (typeof made.onended === 'function') (made.onended as () => void)();
    }
  };
  return { context, nodes, sources, end };
}
