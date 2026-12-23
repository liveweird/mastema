import { createSim, lightLevelAt, step } from '@mastema/sim';
import * as pc from 'playcanvas';
import { TORCH } from './content';
import { createDebugHook } from './debug-hook';
import { createAccumulator, stepTo } from './loop';
import type { Options } from './options';
import { createGpu } from './render/device';
import { buildRoom } from './scene/room';
import { ROOM_BOXES, TORCH_POSITION } from './scene/room-boxes';
import { createJoltWorld, type JoltWorld } from './world/jolt-world';

async function createPhysics(): Promise<JoltWorld> {
  try {
    return await createJoltWorld(ROOM_BOXES);
  } catch (cause) {
    // Jolt's own message would mean nothing to the player.
    throw new Error('Mastema could not start its physics', { cause });
  }
}

/** Starts the game in the canvas. Throws if this browser cannot run it. */
export async function boot(canvas: HTMLCanvasElement, options: Options): Promise<void> {
  // Both are needed before the first tick and the first frame.
  const [gpu, world] = await Promise.all([createGpu(canvas), createPhysics()]);
  const sim = createSim({
    seed: options.seed,
    lights: [{ source: TORCH, position: TORCH_POSITION }],
  });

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

  const followSim = buildRoom(app, sim.lights);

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

  // The engine updates before it renders, so a frame shows the ticks run for it. Paused, the run
  // moves only when a frame is asked for.
  if (!options.paused) {
    const ticksDue = createAccumulator();
    app.on('update', (seconds: number) => {
      const ticks = ticksDue(seconds);
      for (let i = 0; i < ticks; i++) step(sim);
      followSim();
    });
  }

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
  window.__mastema = createDebugHook({
    backend: gpu.device.deviceType,
    renderFrame,
    framesDrawn: () => framesDrawn,
    tick: () => sim.tick,
    advanceTo: (tick) => {
      stepTo(sim, tick);
      followSim();
    },
    lightLevelAt: (x, y, z) => lightLevelAt(sim, { x, y, z }, world),
  });
}
