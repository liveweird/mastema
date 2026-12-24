// Drawing for measuring, with `calibration=1`: the atmosphere `calibration`, and no grain.
import * as pc from 'playcanvas';

/** What every textured surface gives back of each colour for measuring, as the engine counts it. */
const PLAIN = new pc.Color(0.6, 0.6, 0.6);

/** Makes every textured surface plain, so that the grain of the stone does not blur a measurement. */
export function plainSurfaces(root: pc.Entity): void {
  for (const { material } of root.findComponents('render').flatMap((r) => r.meshInstances)) {
    if (!(material instanceof pc.StandardMaterial) || !material.diffuseMap) continue;
    material.diffuseMap = null;
    material.normalMap = null;
    material.aoMap = null;
    material.glossMap = null;
    material.metalnessMap = null;
    material.diffuse = PLAIN;
    material.glossInvert = false;
    material.gloss = 0;
    material.update();
  }
}
