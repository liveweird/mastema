// A spider in the picture: one skin over bones that are set from a pose each frame. It is lit, lifted
// off the floor and marked as the figures of the characters are. Nothing about it is decided here.
import * as pc from 'playcanvas';

import { startDecoder } from '../../assets';
import { castShadows } from '../characters/casting';
import { eyeGlint } from '../characters/glow';
import { liftable, liftBy } from '../characters/lift';
import { markAsFigure } from '../fire-mark';
import type { Bone, SpiderPose } from './pose';
import { BONES } from './shape';
import url from './spider-url';

/**
 * The lift of a figure, as many times over: it is low and dark, and a floor is what it is seen
 * against. It still goes by the light level, so in the dark there is none.
 */
const EDGE = 1.8;
/** What the eyes give off in the light, and what they add in the dark, in a room of exposure 1. */
const EYES = { lit: 0.14, dark: 1.1, colour: new pc.Color(1, 0.42, 0.1) };

export interface SpiderView {
  /**
   * Stands the spider in this pose, where the light level is `level`, from 0 to 1. It allocates
   * nothing.
   */
  readonly draw: (pose: SpiderPose, level: number) => void;
  /** Where the tip of a leg is, as the engine has its bones: for measuring the slide of a foot. */
  readonly tipOf: (leg: number, length: number, out: pc.Vec3) => pc.Vec3;
  readonly root: pc.Entity;
}

async function loadContainer(app: pc.AppBase): Promise<pc.ContainerResource> {
  await startDecoder();
  const asset = new pc.Asset('spider', 'container', { url, filename: 'spider.glb' });
  await new Promise<void>((resolve, reject) => {
    asset.once('load', () => {
      resolve();
    });
    asset.once('error', (cause: unknown) => {
      reject(new Error('Mastema could not load the spider', { cause }));
    });
    app.assets.add(asset);
    app.assets.load(asset);
  });
  return asset.resource as pc.ContainerResource;
}

/** Adds a spider to the scene, which gives off `glow` of its colours, as every enemy does. */
export async function buildSpider(app: pc.AppBase, glow: number): Promise<SpiderView> {
  const container = await loadContainer(app);
  const root = container.instantiateRenderEntity({ castShadows: false });
  app.root.addChild(root);
  const bone = (name: string): pc.GraphNode => {
    const found = root.findByName(name);
    if (!found) throw new Error(`The spider has no bone '${name}'`);
    return found;
  };
  const body = bone(BONES.body);
  const abdomen = bone(BONES.abdomen);
  const fangs = BONES.fangs.map(bone);
  const palps = BONES.palps.map(bone);
  const legs = BONES.legs.map((names) => names.map(bone));

  const meshes = root.findComponents('render').flatMap((each) => each.meshInstances);
  const hides: pc.StandardMaterial[] = [];
  let eyes: pc.StandardMaterial | undefined;
  for (const mesh of meshes) {
    const material = (mesh.material as pc.StandardMaterial).clone();
    const glassy = material.name === 'eyes';
    markAsFigure(app.graphicsDevice, material);
    if (glassy) {
      material.emissive = EYES.colour.clone();
      eyes = material;
    } else {
      // The exposure of a room is for its lights, as for the sculpts of the characters.
      const { exposure } = app.scene;
      material.diffuse = material.diffuse.clone().mulScalar(1 / Math.sqrt(Math.max(1, exposure)));
      material.emissiveIntensity = glow / exposure;
      material.opacityShadowDither = pc.DITHER_BAYER8;
      liftable(app.graphicsDevice, material);
      hides.push(material);
    }
    material.update();
    mesh.material = material;
    // Its bounds follow its bones late, and it is the one thing on show.
    mesh.cull = false;
  }
  if (!eyes || hides.length === 0) throw new Error('The spider lacks its hide or its eyes');
  // The eyes lie on the head, whose shadow is theirs too.
  castShadows(
    meshes.filter(({ material }) => material !== eyes),
    false,
  );

  const set = (node: pc.GraphNode, { at, turn }: Bone): void => {
    node.setPosition(at.x, at.y, at.z);
    node.setRotation(turn.x, turn.y, turn.z, turn.w);
  };
  const glass = eyes;
  let shown = -1;

  return {
    root,
    draw: (pose, level) => {
      set(body, pose.body);
      set(abdomen, pose.abdomen);
      abdomen.setLocalScale(1 + pose.swell, 1 + pose.swell, 1 + pose.swell * 0.4);
      for (let i = 0; i < 2; i++) {
        const fang = fangs[i];
        const palp = palps[i];
        const from = i === 0 ? 0 : 1;
        if (fang) set(fang, pose.fangs[from]);
        if (palp) set(palp, pose.palps[from]);
      }
      for (let i = 0; i < legs.length; i++) {
        const parts = legs[i];
        const posed = pose.legs[i];
        if (!parts || !posed) continue;
        for (let part = 0; part < 3; part++) {
          const node = parts[part];
          const to = posed.bones[part as 0 | 1 | 2];
          if (node) set(node, to);
        }
      }
      liftBy(hides, level * EDGE);
      const intensity = (EYES.lit + eyeGlint(level) * EYES.dark) / app.scene.exposure;
      if (Math.abs(intensity - shown) > 0.01) {
        shown = intensity;
        glass.emissiveIntensity = intensity;
        glass.update();
      }
    },
    tipOf: (leg, length, out) => {
      const node = legs[leg]?.[2];
      if (!node) throw new Error(`The spider has no leg ${String(leg)}`);
      return node.getWorldTransform().transformPoint(out.set(length, 0, 0), out);
    },
  };
}
