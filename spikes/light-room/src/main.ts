import * as pc from 'playcanvas';
import { createRecorder, type Measurement } from './measure';
import { readOptions } from './options';
import { buildRoom } from './room';

declare global {
  interface Window { lightRoomResult?: Measurement; }
}

const options = readOptions(location.search);
const canvas = document.querySelector<HTMLCanvasElement>('#view');
const hud = document.querySelector<HTMLPreElement>('#hud');
if (!canvas || !hud) throw new Error('The page is missing its canvas or HUD');

const device = await pc.createGraphicsDevice(canvas, { deviceTypes: [pc.DEVICETYPE_WEBGPU], antialias: false });
if (!device.isWebGPU) throw new Error('WebGPU is not available in this browser');
device.maxPixelRatio = 1;

const setup = new pc.AppOptions();
setup.graphicsDevice = device;
setup.componentSystems = [pc.RenderComponentSystem, pc.CameraComponentSystem, pc.LightComponentSystem];
const app = new pc.AppBase(canvas);
app.init(setup);
app.setCanvasFillMode(pc.FILLMODE_NONE);
app.setCanvasResolution(pc.RESOLUTION_FIXED, options.width, options.height);
canvas.style.width = '100vw';
canvas.style.height = '100vh';

app.scene.ambientLight = new pc.Color(0.012, 0.013, 0.018);
app.scene.clusteredLightingEnabled = true;
const lighting = app.scene.lighting;
lighting.shadowsEnabled = true;
lighting.shadowType = pc.SHADOW_PCF3_32F;
lighting.shadowAtlasResolution = 4096;
// A fixed split keeps shadow resolution equal when comparing different flame counts.
if (options.shadowSplit > 0) lighting.atlasSplit = [options.shadowSplit];
lighting.maxLightsPerCell = 32;
lighting.cells = new pc.Vec3(24, 6, 18);

const room = buildRoom(app, options);

const camera = new pc.Entity();
camera.addComponent('camera', { clearColor: new pc.Color(0, 0, 0), fov: 32, nearClip: 1, farClip: 90 });
camera.setLocalPosition(19, 24, 24);
camera.lookAt(0, 0, 0);
app.root.addChild(camera);
if (!camera.camera) throw new Error('The camera component was not created');

const frame = new pc.CameraFrame(app, camera.camera);
frame.rendering.toneMapping = pc.TONEMAP_ACES;
frame.rendering.samples = 4;
frame.bloom.intensity = 0.02;
frame.ssao.type = options.ssao ? pc.SSAOTYPE_LIGHTING : pc.SSAOTYPE_NONE;
const fog = frame.volumetricFog;
fog.enabled = options.fog;
fog.light = null;
fog.localOmniLights = true;
fog.localIntensity = 0.6;
fog.density = 0.02;
fog.heightBase = 0;
fog.heightFalloff = 0.25;
fog.maxDistance = 80;
frame.update();

app.start();

const describe = `${canvas.width}x${canvas.height}, ${options.flames} shadowed flames, ${options.glows} glows, fog ${options.fog ? 'on' : 'off'}`;
hud.textContent = `${describe}\nmeasuring`;
const record = createRecorder(device, options.seconds, (result) => {
  window.lightRoomResult = result;
  hud.textContent = `${describe}\n${result.fps} fps   median ${result.medianMs} ms   p99 ${result.p99Ms} ms   worst ${result.worstMs} ms\nGPU finished ${result.gpuFinishedFps} fps   lag median ${result.gpuLagMedianMs} ms   p99 ${result.gpuLagP99Ms} ms${result.wasHidden ? '\nINVALID: the tab was hidden' : ''}`;
});
let time = 0;
app.on('update', (dt: number) => {
  time += dt;
  room.update(time);
});
app.on('frameend', () => record(performance.now()));
