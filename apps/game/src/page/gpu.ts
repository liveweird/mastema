// Whether the browser can draw the game, asked before a run is started. An adapter is asked for and
// no device made of it. No DOM, so that tests run it in Node.

/** As much of `navigator.gpu` as is asked. */
export interface AdapterSource {
  requestAdapter(): Promise<unknown>;
}

/** What the player is told where the game cannot be drawn. */
export const NEEDS_WEBGPU =
  'Mastema needs WebGPU and a mouse: use a current Chrome or Edge on macOS or Windows.';

/** `NEEDS_WEBGPU` where the game cannot be drawn, or `null` where it can. */
export async function gpuComplaint(gpu: AdapterSource | undefined): Promise<string | null> {
  try {
    return ((await gpu?.requestAdapter()) ?? null) === null ? NEEDS_WEBGPU : null;
  } catch {
    return NEEDS_WEBGPU;
  }
}
