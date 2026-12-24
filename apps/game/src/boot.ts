import type { Room, RoomBox } from '@mastema/contracts';
import * as pc from 'playcanvas';
import { entry, ROOMS } from './content';
import { createReadout } from './debug';
import { createDebugHook } from './debug-hook';
import { createDuel, type Duel, playerOf, type Pose } from './duel';
import { attachFeel } from './feel/attach';
import { createAim } from './input/aim';
import { createHud } from './hud';
import { createInput, type Input, listen } from './input/input';
import { KEYS } from './input/keys';
import { createUpdate } from './loop';
import type { Options } from './options';
import { calibrate } from './render/calibration';
import {
  CAMERA_FOV,
  cameraAround,
  cameraPlace,
  type CameraView,
  placeCamera,
} from './render/camera';
import { buildCharacters } from './render/characters/shapes';
import { createGpu } from './render/device';
import { fadeAsSimulated } from './render/lights';
import { buildMarkings } from './render/markings';
import { createRestart, otherSeed, type Restart, withSeed } from './restart';
import { buildRoom } from './scene/room';
import { createWorld, type World } from './world/world';

async function createPhysics(boxes: readonly RoomBox[]): Promise<World> {
  try {
    return await createWorld(boxes);
  } catch (cause) {
    // Jolt's own message would mean nothing to the player.
    throw new Error('Mastema could not start its physics', { cause });
  }
}

/** The keys and the mouse, for a room that has a player to take them. */
function createPlayerInput(
  canvas: HTMLCanvasElement,
  room: Room,
  { width, height }: Options,
  restart: (kind: Restart) => void,
): Input | undefined {
  const character = playerOf(room);
  if (character === undefined) return undefined;
  const aimAt = createAim(width / height);
  const input = createInput({ character, bindings: KEYS, aimAt, restart });
  listen(input, { keys: window, canvas, picture: { width, height } });
  return input;
}

/**
 * Moves the camera with the player, if there is one. `follow` runs every frame and allocates
 * nothing. `view` is where the camera stands now.
 */
function followPlayer(
  camera: pc.Entity,
  room: Room,
  duel: Duel,
): { readonly view: CameraView; readonly follow: (part: number) => void } {
  const player = playerOf(room);
  const view = cameraPlace(room);
  placeCamera(camera, view);
  // Placed anew each frame, for the shake moves the camera off its place.
  if (player === undefined) {
    return {
      view,
      follow: () => {
        placeCamera(camera, view);
      },
    };
  }
  const pose: Pose = { x: 0, y: 0, z: 0, facingX: 0, facingZ: 1 };
  return {
    view,
    follow: (part) => {
      placeCamera(camera, cameraAround(duel.poseBetween(player, part, pose), view));
    },
  };
}

/** Restarts that write a new seed into the URL, without a reload. */
function restartsOf(duel: Duel): (kind: Restart) => void {
  const draw = (): number => crypto.getRandomValues(new Uint32Array(1))[0] ?? 0;
  const restart = createRestart({
    duel,
    newSeed: (current) => otherSeed(current, draw),
    showSeed: (seed) => {
      history.replaceState(history.state, '', withSeed(location.href, seed));
    },
  });
  return (kind) => {
    restart(kind);
  };
}

/** The bars, the skill row and the end screen, in a room with a player and when they are wanted. */
function createPlayerHud(
  room: Room,
  { hud, width, height }: Options,
  duel: Duel,
  view: CameraView,
  restart: (kind: Restart) => void,
): (part: number) => void {
  const player = playerOf(room);
  if (!hud || player === undefined) return () => undefined;
  return createHud({ duel, player, bindings: KEYS, aspect: width / height, view, restart });
}

/** Shows the tick and the frame time while the game runs by itself. */
function showReadout(app: pc.AppBase, duel: Duel): void {
  const element = document.querySelector<HTMLElement>('#readout');
  if (!element) throw new Error('The page is missing its readout');
  element.hidden = false;
  const readout = createReadout(element);
  // By the clock: the time that the engine gives stops at a tenth of a second.
  let last = performance.now();
  app.on('update', () => {
    const now = performance.now();
    readout((now - last) / 1000, duel.sim.tick);
    last = now;
  });
}

/** Starts the game in the canvas. Throws if this browser cannot run it. */
export async function boot(canvas: HTMLCanvasElement, options: Options): Promise<void> {
  const room: Room = entry(ROOMS, options.room);
  // Both are needed before the first tick and the first frame.
  const [gpu, world] = await Promise.all([createGpu(canvas), createPhysics(room.boxes)]);
  // The keys can ask only once the duel is there.
  const input = createPlayerInput(canvas, room, options, (kind) => {
    restart(kind);
  });
  const duel = createDuel({ room, seed: options.seed, world, input });
  const restart = restartsOf(duel);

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

  fadeAsSimulated(gpu.device);
  app.scene.clusteredLightingEnabled = true;
  const lighting = app.scene.lighting;
  lighting.shadowsEnabled = true;
  lighting.shadowType = pc.SHADOW_PCF3_32F;
  lighting.shadowAtlasResolution = 2048;

  const followLights = buildRoom(app, room, duel);
  const followCharacters = buildCharacters(app, duel);
  const followAttacks = buildMarkings(app, duel);

  const camera = new pc.Entity();
  camera.addComponent('camera', {
    clearColor: new pc.Color(0, 0, 0),
    fov: CAMERA_FOV,
    nearClip: 1,
    farClip: 60,
  });
  const { view, follow: followCamera } = followPlayer(camera, room, duel);
  app.root.addChild(camera);
  if (!camera.camera) throw new Error('The camera component was not created');
  const feel = attachFeel({ app, camera, duel, listener: playerOf(room), keys: window });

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
  fog.localSpotLights = true;
  fog.localIntensity = 0.5;
  fog.density = 0.04;
  // Fog must not glow by itself, or the darkness turns grey.
  fog.ambientIntensity = 0;
  fog.heightBase = 0;
  fog.heightFalloff = 0.25;
  fog.maxDistance = 60;
  if (options.calibration) calibrate(app, frame);
  frame.update();

  let framesDrawn = 0;
  // Not 'frameend': the engine fires that on every tick, even when it draws nothing.
  app.on('postrender', () => {
    framesDrawn += 1;
  });

  const followHud = createPlayerHud(room, options, duel, view, restart);

  /** Brings the picture up to the fight, `part` of the way through its last tick. */
  const draw = (part: number): void => {
    followLights(part);
    followCharacters(part);
    followAttacks(part);
    followCamera(part);
    feel.draw(part);
    followHud(part);
  };

  // The engine updates before it renders, so a frame shows the ticks run for it. Paused, the run
  // moves only when a frame is asked for.
  if (!options.paused) {
    app.on(
      'update',
      createUpdate(
        () => {
          duel.tick();
        },
        draw,
        feel.pause,
      ),
    );
    showReadout(app, duel);
  }

  // Puts everyone in place for the first frame.
  draw(1);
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
    paused: options.paused,
    duel,
    // Paused, a frame shows each character where it is after the last tick.
    draw: () => {
      draw(1);
    },
    renderFrame,
    framesDrawn: () => framesDrawn,
    sounds: feel.sounds,
  });
}
