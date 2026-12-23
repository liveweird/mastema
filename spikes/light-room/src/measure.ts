import type * as pc from 'playcanvas';

export interface Measurement {
  readonly frames: number;
  readonly fps: number;
  readonly medianMs: number;
  readonly p95Ms: number;
  readonly p99Ms: number;
  readonly worstMs: number;
  readonly over16_7ms: number;
  /** Frames the GPU finished during the measured window, per second, whenever they were submitted. */
  readonly gpuFinishedFps: number;
  /** Time from submitting a frame to the GPU finishing it. Grows when frames pile up. */
  readonly gpuLagMedianMs: number;
  readonly gpuLagP99Ms: number;
  readonly wasHidden: boolean;
}

const WARM_UP_SECONDS = 3;

/** The one part of the browser's GPUDevice used here. PlayCanvas keeps it on `wgpu`. */
interface HasGpuQueue {
  readonly wgpu: { readonly queue: { onSubmittedWorkDone(): Promise<unknown> } };
}

const percentile = (sorted: readonly number[], share: number): number =>
  sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * share))] ?? 0;
const round = (value: number): number => Math.round(value * 100) / 100;

/**
 * Records frame intervals and GPU completion after a warm-up. Call it right after each frame is submitted.
 * Every frame is tracked, warm-up included, so draining an early backlog still counts as finished work.
 * Per-pass GPU timestamps are not summed: passes overlap on Apple GPUs, so the sum is far too high.
 */
export function createRecorder(device: pc.GraphicsDevice, seconds: number, done: (result: Measurement) => void): (now: number) => void {
  const frameTimes: number[] = [];
  const gpuLags: number[] = [];
  const queue = (device as unknown as HasGpuQueue).wgpu.queue;
  let started: number | null = null;
  let previous: number | null = null;
  let finished = false;
  let wasHidden = document.hidden;
  let measuring = false;
  document.addEventListener('visibilitychange', () => { wasHidden ||= document.hidden; });

  return (now) => {
    if (finished) return;
    const submitted = performance.now();
    void queue.onSubmittedWorkDone().then(() => { if (measuring) gpuLags.push(performance.now() - submitted); });
    started ??= now;
    const elapsed = (now - started) / 1000;
    if (previous !== null && elapsed > WARM_UP_SECONDS) {
      frameTimes.push(now - previous);
    }
    previous = now;
    measuring = elapsed >= WARM_UP_SECONDS;
    if (elapsed < WARM_UP_SECONDS + seconds) return;
    finished = true;
    measuring = false;
    const sorted = [...frameTimes].sort((a, b) => a - b);
    const lagSorted = [...gpuLags].sort((a, b) => a - b);
    const total = frameTimes.reduce((sum, value) => sum + value, 0);
    done({
      frames: frameTimes.length,
      fps: round((frameTimes.length / total) * 1000),
      medianMs: round(percentile(sorted, 0.5)),
      p95Ms: round(percentile(sorted, 0.95)),
      p99Ms: round(percentile(sorted, 0.99)),
      worstMs: round(sorted.at(-1) ?? 0),
      over16_7ms: frameTimes.filter((value) => value > 17.5).length,
      gpuFinishedFps: round((gpuLags.length / total) * 1000),
      gpuLagMedianMs: round(percentile(lagSorted, 0.5)),
      gpuLagP99Ms: round(percentile(lagSorted, 0.99)),
      wasHidden,
    });
  };
}
