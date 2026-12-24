import type { Room, RoomBox } from '@mastema/contracts';
import * as pc from 'playcanvas';
import { HANDLERS } from './assets';
import { ATMOSPHERES, entry, FEEL, PIECES, ROOMS } from './content';
import type { DebugTools, DebugToolsOptions } from './debug';
import { createDebugHook } from './debug-hook';
import { attachBench } from './debug/bench';
import { createBenchPage } from './debug/bench-page';
import { createSwitches } from './debug/picture';
import { createReadout } from './debug/readout';
import { scripted } from './debug/shots';
import { createDuel, type Duel, playerOf, type Pose } from './duel';
import { attachFeel } from './feel/attach';
import { createAim } from './input/aim';
import { createHud, type HudOptions } from './hud';
import { createInput, type Input, listen, listenForPanel } from './input/input';
import { KEYS } from './input/keys';
import { createUpdate, stepTo } from './loop';
import type { Options } from './options';
import { plainSurfaces } from './render/calibration';
import {
  CAMERA_FOV,
  cameraAround,
  cameraPlace,
  type CameraView,
  placeCamera,
} from './render/camera';
import { buildCharacters } from './render/characters';
import { createGpu } from './render/device';
import { createFrame, setUpLighting } from './render/frame';
import { fadeAsSimulated } from './render/lights';
import { buildMarkings } from './render/markings';
import { createPlayerView, type PlayerView } from './render/view';
import { buildSight } from './render/view/sight';
import { createRestart, otherSeed, type Restart, withSeed } from './restart';
import { buildRoom } from './scene/room';
import { castingBoxes } from './scene/shadow-proxies';
import { boxesOf } from './world/pieces';
import { createWorld, type World } from './world/world';

async function createPhysics(boxes: readonly RoomBox[]): Promise<World> {
  try {
    return await createWorld(boxes);
  } catch (cause) {
    // Jolt's own message would mean nothing to the player.
    throw new Error('Mastema could not start its physics', { cause });
  }
}

/**
 * The keys and the mouse, for a room that has a player to take them. A shot and the benchmark walk
 * him by script, which nothing may disturb.
 */
function createPlayerInput(
  canvas: HTMLCanvasElement,
  room: Room,
  { width, height, shot, bench }: Options,
  restart: (kind: Restart) => void,
): Input | undefined {
  const character = playerOf(room);
  if (character === undefined || shot || bench) return undefined;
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
function restartsOf(
  duel: Duel,
  refused: (reason: string | null) => void,
): (kind: Restart, anyTime?: boolean) => void {
  const draw = (): number => crypto.getRandomValues(new Uint32Array(1))[0] ?? 0;
  const restart = createRestart({
    duel,
    newSeed: (current) => otherSeed(current, draw),
    showSeed: (seed) => {
      history.replaceState(history.state, '', withSeed(location.href, seed));
    },
    refused,
  });
  return (kind, anyTime) => {
    restart(kind, anyTime);
  };
}

/** The bars, the skill row and the end screen, in a room with a player and when they are wanted. */
function createPlayerHud(
  { hud, width, height }: Options,
  duel: Duel,
  view: CameraView,
  limited: PlayerView,
  restarts: Pick<HudOptions, 'restart' | 'refusal'>,
): (part: number) => void {
  const { player } = limited;
  if (!hud || player === undefined) return () => undefined;
  const aspect = width / height;
  return createHud({ duel, player, bindings: KEYS, aspect, view, limited, ...restarts });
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

/**
 * The debug panel and its overlay, loaded on the first press of their key, so that the game does not
 * carry them. Returns a function that draws the overlay, to call once a frame.
 */
function attachDebugTools(options: DebugToolsOptions): (part: number) => void {
  let tools: DebugTools | undefined;
  let loading = false;
  listenForPanel(window, KEYS, () => {
    if (tools) {
      tools.toggle();
      return;
    }
    if (loading) return;
    loading = true;
    void import('./debug')
      .then(({ openDebugTools }) => {
        tools = openDebugTools(options);
      })
      .catch((error: unknown) => {
        // The next press tries again.
        loading = false;
        console.error(error);
      });
  });
  return (part) => {
    tools?.draw(part);
  };
}

/** Starts the game in the canvas. Throws if this browser cannot run it. */
export async function boot(canvas: HTMLCanvasElement, options: Options): Promise<void> {
  const room: Room = entry(ROOMS, options.room);
  const atmosphere = entry(ATMOSPHERES, options.calibration ? 'calibration' : room.atmosphere);
  // Both are needed before the first tick and the first frame.
  const [gpu, world] = await Promise.all([createGpu(canvas), createPhysics(boxesOf(room, PIECES))]);
  // The keys can ask only once the duel is there.
  const input = createPlayerInput(canvas, room, options, (kind) => {
    restart(kind);
  });
  const duel = createDuel({ room, seed: options.seed, world, input });
  /** Why the last restart that was asked for could not be made. */
  let refusal: string | null = null;
  const restart = restartsOf(duel, (reason) => {
    refusal = reason;
  });
  // Before all that asks it: it has to hear of a tick first.
  const limited = createPlayerView(duel, playerOf(room), entry(FEEL, 'standard').view);

  const setup = new pc.AppOptions();
  setup.graphicsDevice = gpu.device;
  setup.componentSystems = [
    pc.RenderComponentSystem,
    pc.CameraComponentSystem,
    pc.LightComponentSystem,
  ];
  setup.resourceHandlers = HANDLERS;
  const app = new pc.AppBase(canvas);
  app.init(setup);
  app.setCanvasFillMode(pc.FILLMODE_NONE);
  app.setCanvasResolution(pc.RESOLUTION_FIXED, options.width, options.height);
  // The engine sizes the element to the resolution. It should fill the window instead.
  canvas.style.width = '100vw';
  canvas.style.height = '100vh';
  app.autoRender = !options.paused;

  fadeAsSimulated(gpu.device);
  setUpLighting(app, atmosphere, options.atlas);

  const followLights = await buildRoom(app, room, duel);
  if (options.calibration) plainSurfaces(app.root);
  const { glow } = entry(FEEL, 'standard').view;
  const characters = await buildCharacters({ app, duel, view: limited, glow }, options.figures);
  const followAttacks = buildMarkings(app, duel, limited);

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
  const feel = attachFeel({ app, camera, duel, view: limited, keys: window });

  const setFrame = createFrame(app, camera.camera, atmosphere, options.off);
  // Set anew when the panel switches an effect or changes a number of the atmosphere.
  const switches = createSwitches(options.off, (off) => {
    setUpLighting(app, atmosphere, options.atlas);
    setFrame(off);
    // Paused, nothing else would show it.
    if (options.paused) {
      draw(1);
      app.renderNextFrame = true;
    }
  });
  const sight = buildSight(app, duel, limited, characters, switches);

  let framesDrawn = 0;
  // Not 'frameend': the engine fires that on every tick, even when it draws nothing.
  app.on('postrender', () => {
    framesDrawn += 1;
  });

  const followHud = createPlayerHud(options, duel, view, limited, {
    restart,
    refusal: () => refusal,
  });

  const drawDebugTools = attachDebugTools({
    duel,
    view,
    aspect: options.width / options.height,
    restart: (kind) => {
      restart(kind, true);
      // Paused, nothing else would show the new fight.
      if (options.paused) {
        draw(1);
        app.renderNextFrame = true;
      }
      return refusal;
    },
    retune: (kind) => {
      if (kind === 'feel') feel.retune();
      else if (kind === 'atmospheres') switches.apply();
    },
    switches,
    releaseKeys: () => input?.releaseAll(),
    closes: (code) => KEYS[code]?.act === 'panel',
    canSave: import.meta.env.DEV,
  });

  /** Brings the picture up to the fight, `part` of the way through its last tick. */
  const draw = (part: number): void => {
    followLights(part);
    characters.draw(part);
    followAttacks(part);
    sight.draw(part);
    followCamera(part);
    feel.draw(part);
    followHud(part);
    drawDebugTools(part);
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

  const bench = options.bench
    ? attachBench({
        app,
        duel,
        player: playerOf(room),
        finished: gpu.finished,
        page: createBenchPage(),
      })
    : undefined;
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
    camera: { view, aspect: options.width / options.height },
    reports: {
      casting: () => castingBoxes(app),
      shown: sight.shown,
      ...(bench && { bench }),
    },
  });
  // Everything that listens to the ticks is there by now, the hook among them.
  if (options.shot) stepTo(duel.sim, options.shot.tick, scripted(duel, options.shot));

  // Puts everyone in place for the first frame, which the hook has asked for.
  draw(1);
  app.start();
}
