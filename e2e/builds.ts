// Counts the shaders and pipelines that the page makes, from WebGPU itself: a script in the page,
// added before the game loads. It asks nothing of the engine, so it holds through an upgrade.
import type { Page } from '@playwright/test';

/** One shader module or render pipeline, and when it was asked for, in the page's milliseconds. */
export interface Built {
  readonly at: number;
  /** `shader`, or what a pipeline draws into and with, to tell what it may be. */
  readonly what: string;
}

declare global {
  interface Window {
    __builds?: Built[];
  }
}

/** Runs in the page: it may use nothing of this module. */
function count(): void {
  const made: Built[] = [];
  window.__builds = made;
  const note = (what: string): void => {
    made.push({ at: performance.now(), what });
  };
  /** The source of each module, to tell the pipelines apart. */
  const sources = new WeakMap<GPUShaderModule, string>();

  /** What a pipeline draws into and with, as far as its descriptor and its shaders say. */
  const describe = ({
    vertex,
    fragment,
    multisample,
    depthStencil,
    primitive,
  }: GPURenderPipelineDescriptor): string => {
    const targets = [...(fragment?.targets ?? [])].map((target) => target?.format ?? '-');
    const attributes = [...(vertex.buffers ?? [])].flatMap((buffer) =>
      buffer ? [...buffer.attributes].map(({ shaderLocation }) => shaderLocation) : [],
    );
    const code = `${sources.get(vertex.module) ?? ''}${fragment ? (sources.get(fragment.module) ?? '') : ''}`;
    const marks = [
      ['skinned', /matrix_pose|texture_pose/],
      ['dithered', /alphaDither|opacity_dither|bayer/i],
      ['lit', /clusterLight|evaluateLight/i],
    ] as const;
    return [
      `into ${targets.join('+') || 'no colour'}`,
      `x${String(multisample?.count ?? 1)}`,
      depthStencil?.format ?? 'no depth',
      `cull ${primitive?.cullMode ?? 'none'}`,
      `attributes ${attributes.join(',') || 'none'}`,
      ...marks.filter(([, pattern]) => pattern.test(code)).map(([name]) => name),
    ].join(' ');
  };

  type Method = (this: object, ...args: unknown[]) => unknown;
  /** Puts what `make` gives in place of a method of the device, which `make` is handed. */
  const replace = (name: string, make: (original: Method) => Method): void => {
    const methods = GPUDevice.prototype as unknown as Record<string, Method>;
    const original = methods[name];
    if (!original) throw new Error(`WebGPU has no ${name}`);
    methods[name] = make(original);
  };
  replace('createShaderModule', (create) => {
    return function (...args) {
      const module = create.apply(this, args) as GPUShaderModule;
      sources.set(module, (args[0] as GPUShaderModuleDescriptor).code);
      note('shader');
      return module;
    };
  });
  for (const name of ['createRenderPipeline', 'createRenderPipelineAsync']) {
    replace(name, (create) => {
      return function (...args) {
        note(describe(args[0] as GPURenderPipelineDescriptor));
        return create.apply(this, args);
      };
    });
  }
  for (const name of ['createComputePipeline', 'createComputePipelineAsync']) {
    replace(name, (create) => {
      return function (...args) {
        note('a compute pipeline');
        return create.apply(this, args);
      };
    });
  }
}

/** Makes the page note what it builds. Call it before the game is opened. */
export async function countBuilds(page: Page): Promise<void> {
  await page.addInitScript(count);
}
