// Loads the files of assets/. Content names them by their paths under that folder.
/// <reference types="vite/client" />
import * as pc from 'playcanvas';

/** Where each file is served, by its path from here. */
const SERVED = import.meta.glob<string>(
  ['../../../assets/{pieces,props}/*.glb', '../../../assets/textures/*/*.webp'],
  { eager: true, import: 'default', query: '?url' },
);

/** What the engine needs to load them: hand it to the app when it starts. */
export const HANDLERS = [pc.TextureHandler, pc.ContainerHandler];

let decoder: Promise<void> | undefined;

/**
 * Makes the engine able to read our models. Wait for it before the first one is loaded. It starts
 * WebAssembly as soon as it is imported, so a room without models does without.
 */
export function startDecoder(): Promise<void> {
  decoder ??= import('meshoptimizer/decoder').then(({ MeshoptDecoder }) => {
    pc.meshoptInitialize({ decoder: MeshoptDecoder });
  });
  return decoder;
}

export interface Assets {
  readonly model: (path: string) => Promise<pc.ContainerResource>;
  /** A texture that repeats. `srgb` is for colours, and not for what only holds numbers. */
  readonly texture: (path: string, srgb: boolean) => Promise<pc.Texture>;
}

/** Hands out the files of assets/, each loaded once. A file that fails to load names itself. */
export function createAssets(app: pc.AppBase): Assets {
  const load = async (path: string, type: string, data?: object): Promise<unknown> => {
    const url = SERVED[`../../../assets/${path}`];
    if (url === undefined) throw new Error(`assets/ has no '${path}'`);
    const asset = new pc.Asset(path, type, { url }, data);
    await new Promise<void>((resolve, reject) => {
      asset.once('load', () => {
        resolve();
      });
      asset.once('error', (cause: unknown) => {
        reject(new Error(`Mastema could not load ${path}`, { cause }));
      });
      app.assets.add(asset);
      app.assets.load(asset);
    });
    return asset.resource;
  };

  const loaded = new Map<string, Promise<unknown>>();
  const once = (path: string, start: () => Promise<unknown>): Promise<unknown> => {
    const found = loaded.get(path) ?? start();
    loaded.set(path, found);
    return found;
  };

  return {
    model: async (path) => {
      await startDecoder();
      return (await once(path, () => load(path, 'container'))) as pc.ContainerResource;
    },
    texture: async (path, srgb) =>
      (await once(path, () =>
        load(path, 'texture', { srgb, addressu: 'repeat', addressv: 'repeat', anisotropy: 8 }),
      )) as pc.Texture,
  };
}
