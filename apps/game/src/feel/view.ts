// What of the feel is drawn: a struck figure lights up, and the camera shakes.
import type { Feel } from '@mastema/contracts';
import * as pc from 'playcanvas';

import { glowMaterial } from '../render/materials';
import type { Offset } from './shake';

/** The tag of the entity that draws a character. */
export function figureTag(id: number): string {
  return `figure-${String(id)}`;
}

/**
 * Returns a function that lights up the figure of a character, or puts it back. It lays one
 * material over all its parts, so it changes nothing that they are made of.
 */
export function createFlashView(
  app: pc.AppBase,
  { colour, glow }: Feel['flash'],
): (id: number, lit: boolean) => void {
  const flash = glowMaterial(new pc.Color(...colour), glow);
  /** By id, while a figure is lit: what each of its meshes had. */
  const kept: (readonly (readonly [pc.MeshInstance, pc.Material | null])[] | undefined)[] = [];
  return (id, lit) => {
    const had = kept[id];
    if (lit === (had !== undefined)) return;
    if (had) {
      for (const [mesh, material] of had) mesh.material = material;
      kept[id] = undefined;
      return;
    }
    const figure = app.root.findByTag(figureTag(id))[0] as pc.Entity | undefined;
    if (!figure) return;
    const meshes = figure.findComponents('render').flatMap((render) => render.meshInstances);
    kept[id] = meshes.map((mesh) => [mesh, mesh.material] as const);
    for (const mesh of meshes) mesh.material = flash;
  };
}

/** Moves the camera off its place without turning it. The aim is worked out without it. */
export function shakeCamera(camera: pc.Entity, { x, z }: Offset): void {
  if (x !== 0 || z !== 0) camera.translate(x, 0, z);
}
