// What of the feel is drawn: a struck figure lights up, and the camera shakes.
import type { Feel } from '@mastema/contracts';
import * as pc from 'playcanvas';

import { ditherable, drawShare } from '../render/characters/fade';
import { glowMaterial } from '../render/glow';
import type { Offset } from './shake';

/** The tag of the entity that draws a character. */
export function figureTag(id: number): string {
  return `figure-${String(id)}`;
}

export interface FlashView {
  /** Lights up the figure of a character, or puts it back. Only the `share` drawn of it flashes. */
  (id: number, lit: boolean, share: number): void;
  /** Takes the colour and the glow anew, for they may have been changed. */
  readonly retune: () => void;
}

/**
 * It lays one material over all the parts of a figure, so it changes nothing that they are made of.
 * Each figure has one of its own, for they do not fade together.
 */
export function createFlashView(app: pc.AppBase, numbers: Feel['flash']): FlashView {
  /** By id. */
  const flashes: (pc.StandardMaterial | undefined)[] = [];
  /** By id, while a figure is lit: what each of its meshes had. */
  const kept: (readonly (readonly [pc.MeshInstance, pc.Material | null])[] | undefined)[] = [];
  const light = (id: number, lit: boolean, share: number): void => {
    const had = kept[id];
    const flash = flashes[id];
    if (lit && flash) drawShare(flash, share);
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
    const over = (flashes[id] ??= ditherable(
      glowMaterial(new pc.Color(...numbers.colour), numbers.glow),
    ));
    drawShare(over, share);
    for (const mesh of meshes) mesh.material = over;
  };
  return Object.assign(light, {
    retune: () => {
      for (const flash of flashes) {
        if (!flash) continue;
        flash.emissive.set(...numbers.colour);
        flash.emissiveIntensity = numbers.glow;
        flash.update();
      }
    },
  });
}

/** Moves the camera off its place without turning it. The aim is worked out without it. */
export function shakeCamera(camera: pc.Entity, { x, z }: Offset): void {
  if (x !== 0 || z !== 0) camera.translate(x, 0, z);
}
