// Counts what a frame draws, from WebGPU itself: a script in the page, added before the game loads.
// It asks nothing of the engine, so it holds through an upgrade. A pass is told by what it draws
// into: no colour is the shadows, `r32float` with a depth is the depth pass, any other colour with a
// depth is the scene, and the rest come after it.
import type { JSHandle, Page } from '@playwright/test';

import type { DebugHook } from '../apps/game/src/debug-hook';

export type Kind = 'shadows' | 'depth' | 'scene' | 'after';

/** What passes of one kind drew. */
export interface Drawn {
  readonly passes: number;
  /** Draw calls. */
  readonly draws: number;
  /** Triangles, those of every instance counted. */
  readonly triangles: number;
  /** Times that a part of a target was chosen to draw into: in the shadows, about once a face. */
  readonly viewports: number;
}

export type Frame = Readonly<Record<Kind | 'all', Drawn>>;

declare global {
  interface Window {
    __draws?: { readonly start: () => void; readonly stop: () => Frame };
  }
}

/** Runs in the page: it may use nothing of this module. */
function count(): void {
  type Tally = { passes: number; draws: number; triangles: number; viewports: number };
  const none = (): Record<Kind | 'all', Tally> => {
    const zero = (): Tally => ({ passes: 0, draws: 0, triangles: 0, viewports: 0 });
    return { shadows: zero(), depth: zero(), scene: zero(), after: zero(), all: zero() };
  };
  let frame = none();
  let on = false;
  /** The texture of each view, and the two tallies that a pass counts into. */
  const textures = new WeakMap<GPUTextureView, GPUTexture>();
  const tallies = new WeakMap<object, readonly Tally[]>();

  type Method = (this: object, ...args: unknown[]) => unknown;
  /** Puts what `make` gives in place of a method of a prototype, which `make` is handed. */
  const replace = (prototype: object, name: string, make: (original: Method) => Method): void => {
    const methods = prototype as Record<string, Method>;
    const original = methods[name];
    if (!original) throw new Error(`WebGPU has no ${name}`);
    methods[name] = make(original);
  };

  replace(GPUTexture.prototype, 'createView', (createView) => {
    return function (...args) {
      const view = createView.apply(this, args) as GPUTextureView;
      textures.set(view, this as GPUTexture);
      return view;
    };
  });

  const kindOf = ({ colorAttachments, depthStencilAttachment }: GPURenderPassDescriptor): Kind => {
    const [colour] = [...colorAttachments];
    if (!colour) return 'shadows';
    if (!depthStencilAttachment) return 'after';
    const format = textures.get(colour.view)?.format;
    return format === 'r32float' ? 'depth' : 'scene';
  };
  replace(GPUCommandEncoder.prototype, 'beginRenderPass', (begin) => {
    return function (...args) {
      const pass = begin.apply(this, args) as object;
      if (on) {
        const both = [frame[kindOf(args[0] as GPURenderPassDescriptor)], frame.all];
        for (const tally of both) tally.passes += 1;
        tallies.set(pass, both);
      }
      return pass;
    };
  });

  const counted = (name: string, add: (tally: Tally, args: unknown[]) => void): void => {
    replace(GPURenderPassEncoder.prototype, name, (original) => {
      return function (...args) {
        for (const tally of tallies.get(this) ?? []) add(tally, args);
        return original.apply(this, args);
      };
    });
  };
  const direct = (tally: Tally, args: unknown[]): void => {
    const [corners = 0, instances = 1] = args as number[];
    tally.draws += 1;
    tally.triangles += (corners / 3) * instances;
  };
  // What an indirect draw draws is not known here, but that it is one.
  const indirect = (tally: Tally): void => {
    tally.draws += 1;
  };
  counted('draw', direct);
  counted('drawIndexed', direct);
  counted('drawIndirect', indirect);
  counted('drawIndexedIndirect', indirect);
  counted('setViewport', (tally) => {
    tally.viewports += 1;
  });

  window.__draws = {
    start: () => {
      frame = none();
      on = true;
    },
    stop: () => {
      on = false;
      // A fan of the engine's has not three corners to a triangle.
      for (const tally of Object.values(frame)) tally.triangles = Math.round(tally.triangles);
      return frame;
    },
  };
}

/** Makes the page count. Call it before the game is opened. */
export async function countDraws(page: Page): Promise<void> {
  await page.addInitScript(count);
}

/** Draws the frame of this tick, and says what was drawn for it. */
export async function countFrame(
  page: Page,
  game: JSHandle<DebugHook>,
  tick: number,
): Promise<Frame> {
  await page.evaluate(() => {
    if (!window.__draws) throw new Error('The page does not count: call countDraws first');
    window.__draws.start();
  });
  await game.evaluate((hook, to) => hook.frame(to), tick);
  const frame = await page.evaluate(() => window.__draws?.stop());
  if (!frame) throw new Error('The page stopped counting');
  return frame;
}
