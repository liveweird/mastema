import * as pc from 'playcanvas';

/**
 * How bright the picture is for measuring, as a share of the usual. A light of brightness 1 then
 * stays under what the screen can show in each of its colours.
 */
const EXPOSURE = 0.5;

/** What every textured surface gives back of each colour for measuring, as the engine counts it. */
const PLAIN = new pc.Color(0.6, 0.6, 0.6);

/** Makes every textured surface plain, so that the grain of the stone does not blur a measurement. */
function plainSurfaces(root: pc.Entity): void {
  for (const { material } of root.findComponents('render').flatMap((r) => r.meshInstances)) {
    if (!(material instanceof pc.StandardMaterial) || !material.diffuseMap) continue;
    material.diffuseMap = null;
    material.normalMap = null;
    material.diffuse = PLAIN;
    material.gloss = 0;
    material.update();
  }
}

/**
 * Sets the picture up for measuring: what the screen shows is in proportion to the light that falls
 * on a surface. So no fog, no bloom, no shade in corners, no tone curve and no grain. Call it when
 * the room is built.
 */
export function calibrate(app: pc.AppBase, frame: pc.CameraFrame): void {
  plainSurfaces(app.root);
  app.scene.exposure = EXPOSURE;
  frame.rendering.toneMapping = pc.TONEMAP_LINEAR;
  frame.bloom.intensity = 0;
  frame.ssao.type = pc.SSAOTYPE_NONE;
  frame.volumetricFog.enabled = false;
}
