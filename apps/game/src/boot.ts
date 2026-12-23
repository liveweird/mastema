import * as pc from 'playcanvas';
import { createDebugHook } from './debug-hook';
import type { Options } from './options';
import { createGpu } from './render/device';
import { buildRoom } from './scene/room';

/** Starts the game in the canvas. Throws if this browser cannot run it. */
export async function boot(canvas: HTMLCanvasElement, options: Options): Promise<void> {
  const gpu = await createGpu(canvas);

  const setup = new pc.AppOptions();
  setup.graphicsDevice = gpu.device;
  setup.componentSystems = [
    pc.RenderComponentSystem,
    pc.CameraComponentSystem,
    pc.LightComponentSystem,
  ];
  const app = new pc.AppBase(canvas);
  app.init(setup);
  app.setCanvasFillMode(pc.FILLMODE_NONE);
  app.setCanvasResolution(pc.RESOLUTION_FIXED, options.width, options.height);
  // The engine sizes the element to the resolution. It should fill the window instead.
  canvas.style.width = '100vw';
  canvas.style.height = '100vh';
  app.autoRender = !options.paused;

  app.scene.clusteredLightingEnabled = true;
  const lighting = app.scene.lighting;
  lighting.shadowsEnabled = true;
  lighting.shadowType = pc.SHADOW_PCF3_32F;
  lighting.shadowAtlasResolution = 2048;

  buildRoom(app);

  const camera = new pc.Entity();
  camera.addComponent('camera', {
    clearColor: new pc.Color(0, 0, 0),
    fov: 32,
    nearClip: 1,
    farClip: 60,
  });
  camera.setLocalPosition(12, 16, 16);
  camera.lookAt(-0.6, 0, -0.5);
  app.root.addChild(camera);
  if (!camera.camera) throw new Error('The camera component was not created');

  const frame = new pc.CameraFrame(app, camera.camera);
  frame.rendering.toneMapping = pc.TONEMAP_ACES;
  frame.rendering.samples = 4;
  frame.bloom.intensity = 0.01;
  frame.ssao.type = pc.SSAOTYPE_LIGHTING;
  const fog = frame.volumetricFog;
  fog.enabled = true;
  // Only the local lights light the fog: there is no sun underground.
  fog.light = null;
  fog.localOmniLights = true;
  fog.localIntensity = 0.5;
  fog.density = 0.04;
  // Fog must not glow by itself, or the darkness turns grey.
  fog.ambientIntensity = 0;
  fog.heightBase = 0;
  fog.heightFalloff = 0.25;
  fog.maxDistance = 60;
  frame.update();

  let framesDrawn = 0;
  // Not 'frameend': the engine fires that on every tick, even when it draws nothing.
  app.on('postrender', () => {
    framesDrawn += 1;
  });

  app.start();

  const renderFrame = async (): Promise<void> => {
    await new Promise<void>((resolve) => {
      app.once('postrender', () => {
        resolve();
      });
      app.renderNextFrame = true;
    });
    await gpu.finished();
  };
  window.__mastema = createDebugHook(gpu.device.deviceType, renderFrame, () => framesDrawn);
}
