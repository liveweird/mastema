import * as pc from 'playcanvas';

/** The parts of the browser's GPUDevice used here. PlayCanvas keeps it on `wgpu`. */
interface GpuDevice {
  readonly queue: { onSubmittedWorkDone(): Promise<unknown> };
  addEventListener(
    type: 'uncapturederror',
    listener: (event: { readonly error: { readonly message: string } }) => void,
  ): void;
}

export interface Gpu {
  readonly device: pc.GraphicsDevice;
  /** Resolves when the GPU has finished all the work submitted so far. */
  readonly finished: () => Promise<void>;
}

export async function createGpu(canvas: HTMLCanvasElement): Promise<Gpu> {
  const device = await pc.createGraphicsDevice(canvas, {
    deviceTypes: [pc.DEVICETYPE_WEBGPU],
    antialias: false,
  });
  // The engine falls back to WebGL 2 by itself. The game does not support it.
  if (!device.isWebGPU) throw new Error('Mastema needs WebGPU: use a current Chrome');
  device.maxPixelRatio = 1;
  const { wgpu } = device as unknown as { readonly wgpu: GpuDevice };
  // The engine's release build drops GPU errors. Report them, so the browser test fails on them.
  wgpu.addEventListener('uncapturederror', (event) => {
    console.error(`WebGPU: ${event.error.message}`);
  });
  return {
    device,
    finished: async () => {
      await wgpu.queue.onSubmittedWorkDone();
    },
  };
}
