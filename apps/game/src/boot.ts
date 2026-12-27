import type { Feel, Room, RoomArea, RoomBox } from '@mastema/contracts';
import type { Point } from '@mastema/sim';
import * as pc from 'playcanvas';
import { HANDLERS } from './assets';
import { CLASSES } from './classes';
import {
  ATMOSPHERES,
  CAMERAS,
  CHARACTERS,
  entry,
  FEEL,
  FIGHTS,
  PIECES,
  ROOMS,
  SKILLS,
} from './content';
import type { DebugTools, DebugToolsOptions } from './debug';
import { createDebugHook } from './debug-hook';
import { attachBench } from './debug/bench';
import { createBenchPage } from './debug/bench-page';
import { crowdOf } from './debug/crowd';
import { createSwitches, type Switch } from './debug/picture';
import { attachReadout } from './debug/readout';
import { scripted, setupOfShot } from './debug/shots';
import { createDuel, type Duel, playerOf, roomOf, withClass } from './duel';
import { dungeonOf } from './dungeon';
import { attachFeel } from './feel/attach';
import { createAim } from './input/aim';
import { createHud, type HudOptions } from './hud';
import { createInput, type Input, listen, listenForPanel } from './input/input';
import { byKey, KEYS } from './input/keys';
import { createThingAim, type ThingAimOptions } from './input/things';
import { createStart, createUpdate, type Start, stepTo } from './loop';
import type { Options } from './options';
import { buildArrows } from './render/arrow-view';
import { buildAll, placesOf, statesOf } from './render/built';
import { plainSurfaces } from './render/calibration';
import {
  CAMERA_FOV,
  cameraAround,
  cameraPlace,
  type CameraView,
  placeCamera,
} from './render/camera';
import { type CameraRig, createCameraRig, followWithRig } from './render/camera-rig';
import { buildCharacters } from './render/characters';
import { Hands } from './render/characters/torch';
import { createGpu } from './render/device';
import { createCut, type Thing } from './render/cut';
import { createFrame, setUpLighting } from './render/frame';
import { fadeAsSimulated } from './render/lights';
import { buildMarkings } from './render/markings';
import { isPlaced, type Placing } from './render/markings/placing';
import { createPlayerView, type PlayerView } from './render/view';
import { buildSight } from './render/view/sight';
import { followWound } from './render/wound';
import { attachWallFade, createWallFade, type WallFade } from './render/wall-fade';
import { createRestart, otherSeed, type Restart, withDungeon, withSeed } from './restart';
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

/** What a room with a player has for him. */
interface Player {
  readonly id: number;
  /** The camera that follows him. */
  readonly rig: CameraRig;
  /** The keys and the mouse. A shot and the benchmark walk him by script, which nothing may disturb. */
  readonly input: Input | undefined;
  /** The skill that he holds a key for, and where he aims it. */
  readonly placing: Placing;
}

function createPlayer(
  canvas: HTMLCanvasElement,
  room: Room,
  { width, height, shot, bench }: Options,
  restart: (kind: Restart) => void,
  things: Pick<ThingAimOptions, 'running' | 'drawn' | 'shown'>,
): Player | undefined {
  const id = playerOf(room);
  const spawn = id === undefined ? undefined : room.spawns[id];
  if (id === undefined || !spawn) return undefined;
  const rig = createCameraRig(entry(CAMERAS, 'standard'), spawn.position);
  if (shot || bench) {
    return { id, rig, input: undefined, placing: { skill: () => null, at: () => false } };
  }
  const aspect = width / height;
  const aimAt = createAim(aspect, rig.now);
  const aimAtThing = createThingAim({ ...things, player: id, view: rig.now, aspect });
  const input = createInput({
    character: id,
    bindings: KEYS,
    skills: byKey(entry(CHARACTERS, spawn.character).skills),
    aimAt,
    aimAtThing,
    isPlaced: (skill) => isPlaced(entry(SKILLS, skill)),
    isShot: (skill) => entry(SKILLS, skill).ammunition !== null,
    restart,
  });
  listen(input, { keys: window, canvas, picture: { width, height } });
  return { id, rig, input, placing: { skill: input.placing, at: input.aimFrom } };
}

/**
 * Puts the camera where it belongs, `part` of the way through the last tick. It runs every frame and
 * allocates nothing but for the build. `view` is where the camera stands now. Without a player it
 * stands still.
 */
function createCameraDraw(
  camera: pc.Entity,
  room: Room,
  player: Player | undefined,
): {
  readonly view: CameraView;
  readonly follow: (part: number) => void;
  /** Has it look at a place instead, for the build before the run. */
  readonly warm: (at: Point) => () => void;
} {
  const view = cameraPlace(room);
  placeCamera(camera, view);
  let looks: CameraView | null = null;
  return {
    view,
    // Placed anew each frame, for the shake moves the camera off its place.
    follow: (part) => {
      player?.rig.between(part, view);
      placeCamera(camera, looks ?? view);
    },
    warm: (at) => {
      looks = cameraAround(at);
      return () => {
        looks = null;
      };
    },
  };
}

/**
 * Fades what hides the player or whom he sees, and leaves out what is in the way of his room, each
 * while its switch is on. Not when the picture is for measuring: a thing drawn in part is drawn with
 * a twin of its material, which keeps the grain.
 */
function createRoomFade(
  { calibration }: Options,
  { things, areas }: { readonly things: readonly Thing[]; readonly areas: readonly RoomArea[] },
  numbers: Feel['view'],
  duel: Duel,
  view: PlayerView,
  player: Player | undefined,
  isOn: (name: Switch) => boolean,
): Pick<WallFade, 'draw' | 'refresh' | 'warm'> {
  if (!player || calibration) {
    const nothing = (): void => undefined;
    return { draw: nothing, refresh: nothing, warm: () => nothing };
  }
  const fade = createWallFade(
    things,
    numbers.wallFade,
    () => isOn('fade'),
    () => isOn('cut'),
  );
  const cut = createCut(things, areas, numbers);
  attachWallFade(fade, { duel, view, rig: player.rig, player: player.id, cut });
  return fade;
}

/** Restarts that write a new seed into the URL, or in a dungeon open the page of another. */
function restartsOf(
  duel: Duel,
  { dungeon }: Options,
  refused: (reason: string | null) => void,
): (kind: Restart, byPanel?: boolean) => void {
  const draw = (): number => crypto.getRandomValues(new Uint32Array(1))[0] ?? 0;
  const restart = createRestart({
    duel,
    newSeed: (current) => otherSeed(current, draw),
    showSeed: (seed) => {
      history.replaceState(history.state, '', withSeed(location.href, seed));
    },
    refused,
    anyTime: dungeon !== null,
    // Jolt frees nothing by itself, and a new page is the sure way to another dungeon.
    elsewhere:
      dungeon === null
        ? undefined
        : () => {
            location.assign(withDungeon(location.href, otherSeed(dungeon, draw)));
          },
  });
  return (kind, byPanel) => {
    restart(kind, byPanel);
  };
}

/** The bars, the skill row and the end screen, in a room with a player and when they are wanted. */
function createPlayerHud(
  { hud, width, height, paused, dungeon }: Options,
  duel: Duel,
  view: CameraView,
  limited: PlayerView,
  restarts: Pick<HudOptions, 'restart' | 'refusal'>,
): (part: number) => void {
  const { player } = limited;
  if (!hud || player === undefined) return () => undefined;
  const aspect = width / height;
  const running = !paused;
  const place = { aspect, running, dungeon };
  return createHud({ duel, player, bindings: KEYS, view, limited, ...place, ...restarts });
}

/**
 * Shows what a frame costs while the game runs by itself. Returns what runs a tick in place of
 * `tick`, which the readout times.
 */
function showReadout(app: pc.AppBase, duel: Duel, tick: () => void): () => void {
  const element = document.querySelector<HTMLElement>('#readout');
  if (!element) throw new Error('The page is missing its readout');
  element.hidden = false;
  return attachReadout(element, app, duel, tick);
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

/**
 * The room that the options ask for: a dungeon of a seed, that of a fight, or one of content, with
 * the player of their class in it.
 */
function chosenRoom({ dungeon, fight, room, playerClass }: Options): Room {
  const played = entry(CLASSES, playerClass);
  if (dungeon !== null) return dungeonOf(dungeon, played).room;
  return withClass(fight === null ? entry(ROOMS, room) : roomOf(entry(FIGHTS, fight)), played);
}

/**
 * Starts the game in the canvas, and resolves as the fight begins, or paused, before the first frame.
 * Throws if this browser cannot run it.
 */
export async function boot(canvas: HTMLCanvasElement, options: Options): Promise<void> {
  const chosen = chosenRoom(options);
  const room =
    options.crowd === null ? chosen : crowdOf(chosen, options.crowd, boxesOf(chosen, PIECES));
  const atmosphere = entry(ATMOSPHERES, options.calibration ? 'calibration' : room.atmosphere);
  // Both are needed before the first tick and the first frame.
  const [gpu, world] = await Promise.all([createGpu(canvas), createPhysics(boxesOf(room, PIECES))]);
  // Set once the room is built, and no tick runs before that.
  let lightDrawn: (light: number) => boolean = () => false;
  // The keys can ask only once the duel is there.
  const player = createPlayer(
    canvas,
    room,
    options,
    (kind) => {
      restart(kind);
    },
    {
      running: () => duel.sim,
      drawn: (light) => lightDrawn(light),
      // The view is made below, before the first tick.
      shown: (character) => limited.live(character),
    },
  );
  const duel = createDuel({
    room,
    seed: options.seed,
    world,
    input: player?.input,
    adapt: options.shot ? setupOfShot(options.shot) : undefined,
  });
  /** Why the last restart that was asked for could not be made. */
  let refusal: string | null = null;
  const restart = restartsOf(duel, options, (reason) => {
    refusal = reason;
  });
  // Before all that asks it: it has to hear of a tick first.
  const limited = createPlayerView(duel, player?.id, entry(FEEL, 'standard').view);
  // After the view, and before what fades by where the camera stands.
  if (player) followWithRig(player.rig, duel, player.id, player.input?.cursor ?? (() => null));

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
  // Not before the build is done: see `begin`.
  app.autoRender = false;

  fadeAsSimulated(gpu.device);
  // Fire, specks and a wound's blur and fan would lie over what is measured.
  const off: readonly Switch[] = options.calibration
    ? [...options.off, 'flames', 'specks', 'blur', 'blind']
    : options.off;
  const setLighting = (left: readonly Switch[]): void => {
    setUpLighting(app, atmosphere, {
      atlas: options.atlas,
      casters: duel.sim.lights.filter(({ source }) => source.castsShadows).length,
      off: left,
    });
  };
  setLighting(off);
  // Set anew when the panel switches an effect or changes a number of the atmosphere.
  const switches = createSwitches(off, (left) => {
    setLighting(left);
    mergeShadows(!left.includes('merged'));
    // What `skipped` changes is done as a thing is told its share, so all are told anew.
    roomFade.refresh();
    characters.retune();
    frame.set(left);
    redraw();
  });

  const { shadows } = atmosphere;
  const hands = new Hands();
  const built = await buildRoom(app, room, duel, {
    shadows,
    isOn: switches.isOn,
    hands,
    door: entry(FEEL, 'standard').door,
  });
  const { followLights, warmLights, things, doors, treasures, mergeShadows } = built;
  ({ lightDrawn } = built);
  const roomFade = createRoomFade(
    options,
    { things, areas: room.areas },
    entry(FEEL, 'standard').view,
    duel,
    limited,
    player,
    switches.isOn,
  );
  if (options.calibration) plainSurfaces(app.root);
  const { glow } = entry(FEEL, 'standard').view;
  const characters = await buildCharacters(
    { app, duel, view: limited, glow, casts: !options.calibration, hands },
    options.figures,
  );
  const followAttacks = buildMarkings(app, duel, limited, switches.isOn, player?.placing);
  const arrows = buildArrows(app, duel, player?.id, switches.isOn);

  const camera = new pc.Entity();
  camera.addComponent('camera', {
    clearColor: new pc.Color(0, 0, 0),
    fov: CAMERA_FOV,
    nearClip: 1,
    farClip: 60,
  });
  const { view, follow: followCamera, warm: warmCamera } = createCameraDraw(camera, room, player);
  app.root.addChild(camera);
  if (!camera.camera) throw new Error('The camera component was not created');
  const feel = attachFeel({
    app,
    camera,
    duel,
    view: limited,
    keys: window,
    placing: () => player?.placing.skill() ?? null,
  });

  const { lostSight } = entry(FEEL, 'standard').view;
  const frame = createFrame(app, camera.camera, atmosphere, off, lostSight);
  const followHead = followWound(duel, player?.id, frame, view, switches.isOn);
  const sight = buildSight(app, duel, limited, characters, switches, lostSight);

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
      redraw();
      return refusal;
    },
    retune: (kind) => {
      if (kind === 'feel') {
        feel.retune();
        // The frame holds the numbers of a head wound.
        switches.apply();
      } else if (kind === 'atmospheres') switches.apply();
      else redraw();
    },
    switches,
    releaseKeys: () => player?.input?.releaseAll(),
    closes: (code) => KEYS[code]?.act === 'panel',
    canSave: import.meta.env.DEV,
  });

  /** Brings the picture up to the fight, `part` of the way through its last tick. */
  const draw = (part: number): void => {
    characters.draw(part);
    // Before the lights: what is cut of them has no flame.
    roomFade.draw(part);
    // After the hands that hold a torch, or its flame would trail behind.
    followLights(part);
    doors.follow(part);
    treasures.follow();
    followAttacks(part);
    arrows.draw(part);
    sight.draw(part);
    followCamera(part);
    frame.fogBase(view.target.y);
    // By where the camera now stands.
    followHead(part);
    feel.draw(part);
    followHud(part);
    drawDebugTools(part);
  };

  /** Shows what has changed, for while the game is paused nothing else would. */
  const redraw = (): void => {
    if (!options.paused) return;
    draw(1);
    app.renderNextFrame = true;
  };

  // The engine updates before it renders, so a frame shows the ticks run for it. Paused, the run
  // moves only when a frame is asked for.
  let start: Start | undefined;
  if (!options.paused) {
    // A shot that runs is being measured, and its script walks him.
    const tick = options.shot
      ? scripted(duel, options.shot)
      : () => {
          duel.tick();
        };
    start = createStart(createUpdate(showReadout(app, duel, tick), draw, feel.pause, feel.slowed));
  }

  const renderFrame = async (): Promise<void> => {
    await new Promise<void>((resolve) => {
      app.once('postrender', () => {
        resolve();
      });
      app.renderNextFrame = true;
    });
    await gpu.finished();
  };
  /** Builds all that the picture can need, so that nothing has to be built once the run begins. */
  const build = (): Promise<void> => {
    const stands = (player && duel.sim.characters[player.id]?.position) ?? view.target;
    const parts = {
      fade: roomFade,
      lights: warmLights,
      figures: characters,
      flash: feel,
      frame,
      camera: { warm: warmCamera },
    };
    return buildAll(app, statesOf(parts, placesOf(duel.sim.lights, stands)), () => {
      draw(1);
    });
  };
  const begin = async (): Promise<void> => {
    await build();
    // Only now: its drawing would switch things off again between two passes of the build.
    if (start) app.on('update', start.update);
    app.autoRender = !options.paused;
    await renderFrame();
    if (!start) return;
    // The first drawing of a frame still takes its time, such as for the shadow maps, and the
    // second too: the fight begins when both are done.
    await renderFrame();
    start.begin();
  };
  // The engine builds on its ticks, so the build waits until the app runs.
  let run: () => void = () => undefined;
  const begun = new Promise<void>((resolve) => {
    run = resolve;
  }).then(begin);
  const bench = options.bench
    ? attachBench({
        app,
        duel,
        player: playerOf(room),
        shot: options.shot,
        begun,
        finished: gpu.finished,
        page: createBenchPage(),
      })
    : undefined;
  window.__mastema = createDebugHook({
    backend: gpu.device.deviceType,
    paused: options.paused,
    duel,
    // Paused, a frame shows each character where it is after the last tick.
    draw: () => {
      draw(1);
    },
    renderFrame,
    begun,
    framesDrawn: () => framesDrawn,
    sounds: feel.sounds,
    camera: { view, aspect: options.width / options.height },
    reports: {
      casting: () => castingBoxes(app),
      shown: sight.shown,
      arrows: arrows.shown,
      doors: doors.shown,
      treasures: treasures.shown,
      torches: () =>
        duel.sim.lights.flatMap(({ carriedBy, lastCarrier, position }) => {
          if (lastCarrier === null) return [];
          const hand = carriedBy === null ? null : hands.of(carriedBy);
          return [
            {
              carriedBy,
              light: { ...position },
              hand: hand && { x: hand.x, y: hand.y, z: hand.z },
            },
          ];
        }),
      ...(bench && { bench }),
    },
  });
  // Everything that listens to the ticks is there by now, the hook among them.
  if (options.shot && options.paused) {
    stepTo(duel.sim, options.shot.tick, scripted(duel, options.shot));
  }

  // Puts everyone in place. What is built, and the first frame, wait for the app to run (`begin`).
  draw(1);
  app.start();
  run();
  if (start) await begun;
}
