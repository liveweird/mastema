// A PlayCanvas app that draws nothing, so that tests in Node can build and read what the game puts
// into the scene.
import * as pc from 'playcanvas';

export function headlessApp(): pc.AppBase {
  // As much of a canvas as an app and a device that draws nothing ask for. The tests are typed
  // without the DOM, so no type of an element is named here.
  const canvas = {
    width: 1,
    height: 1,
    style: {},
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  } as never;
  const options = new pc.AppOptions();
  options.graphicsDevice = new pc.NullGraphicsDevice(canvas);
  options.componentSystems = [pc.RenderComponentSystem, pc.LightComponentSystem];
  const app = new pc.AppBase(canvas);
  app.init(options);
  return app;
}
