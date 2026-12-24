// How much of a figure is drawn. A figure that comes or goes loses some of its pixels instead of
// turning into glass, so nothing has to be sorted, and what is left is lit as before.
import * as pc from 'playcanvas';

/** Lets a material be drawn in part. The shadow of what has it loses as much. */
export function ditherable(material: pc.StandardMaterial): pc.StandardMaterial {
  material.opacityDither = pc.DITHER_BAYER8;
  material.opacityShadowDither = pc.DITHER_BAYER8;
  material.update();
  return material;
}

/** Draws this share of whatever has the material, from 0 to 1, if it is not what it has. */
export function drawShare(material: pc.StandardMaterial, share: number): void {
  if (material.alphaDither === share) return;
  material.alphaDither = share;
  material.update();
}
