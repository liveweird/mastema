// The app of the engine in the canvas, and a camera for it: what every page that draws begins with.
import * as pc from 'playcanvas';

import { HANDLERS } from '../assets';
import type { Options } from '../options';
import { CAMERA_FOV } from './camera';

/** An app that draws in the canvas, at this resolution and as large as the window. */
export function createApp(
  canvas: HTMLCanvasElement,
  device: pc.GraphicsDevice,
  { width, height }: Pick<Options, 'width' | 'height'>,
): pc.AppBase {
  const setup = new pc.AppOptions();
  setup.graphicsDevice = device;
  setup.componentSystems = [
    pc.RenderComponentSystem,
    pc.CameraComponentSystem,
    pc.LightComponentSystem,
  ];
  setup.resourceHandlers = HANDLERS;
  const app = new pc.AppBase(canvas);
  app.init(setup);
  app.setCanvasFillMode(pc.FILLMODE_NONE);
  app.setCanvasResolution(pc.RESOLUTION_FIXED, width, height);
  // The engine sizes the element to the resolution. It should fill the window instead.
  canvas.style.width = '100vw';
  canvas.style.height = '100vh';
  return app;
}

/**
 * Adds a camera that sees from `near` to `far` metres along its look. Where it stands is for
 * camera-draw.ts. `lens` is its camera component.
 */
export function addCamera(
  app: pc.AppBase,
  { near, far }: { readonly near: number; readonly far: number },
): { readonly camera: pc.Entity; readonly lens: pc.CameraComponent } {
  const camera = new pc.Entity();
  camera.addComponent('camera', {
    clearColor: new pc.Color(0, 0, 0),
    fov: CAMERA_FOV,
    nearClip: near,
    farClip: far,
  });
  app.root.addChild(camera);
  if (!camera.camera) throw new Error('The camera component was not created');
  return { camera, lens: camera.camera };
}
