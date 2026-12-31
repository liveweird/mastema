import type { Room } from '@mastema/contracts';
import * as pc from 'playcanvas';
import { HANDLERS } from './assets';
import { CLASSES } from './classes';
import {
  ATMOSPHERES,
  BURNABLES,
  CAMERAS,
  entry,
  FEEL,
  FIGHTS,
  PIECES,
  ROOMS,
  SKILLS,
} from './content';
import { createDebugHook } from './debug-hook';
import { attachDebugTools, attachReadoutLine, showReadout } from './debug/attach';
import { attachBench } from './debug/bench';
import { createBenchPage } from './debug/bench-page';
import { crowdOf } from './debug/crowd';
import { createSwitches, type Switch } from './debug/picture';
import { scripted, setupOfShot } from './debug/shots';
import { createTrialFires, withSpareFires } from './debug/trial-fires';
import { createDuel, type Duel, hasFire, playerOf, roomOf, withClass } from './duel';
import { dungeonOf } from './dungeon';
import { attachFeel } from './feel/attach';
import { createAim } from './input/aim';
import { createHud, type HudOptions } from './hud';
import { carriedFor, skillAt } from './input/carried';
import { createInput, type Input, listen } from './input/input';
import { createThingAim, type ThingAimOptions } from './input/things';
import { createAutoDraw, createStart, createUpdate, type Start, stepTo } from './loop';
import type { Options } from './options';
import type { Game } from './page/game';
import type { Loading } from './page/loading';
import { buildArrows } from './render/arrow-view';
import { buildAll, placesOf, statesOf } from './render/built';
import { plainSurfaces } from './render/calibration';
import { CAMERA_FOV, type CameraView } from './render/camera';
import { createCameraDraw } from './render/camera-draw';
import { type CameraRig, createCameraRig, followWithRig } from './render/camera-rig';
import { buildCharacters } from './render/characters';
import { BodyFires } from './render/characters/body-fire';
import { Hands } from './render/characters/torch';
import { createGpu } from './render/device';
import { createFrame, setUpLighting } from './render/frame';
import { createRoomFade } from './render/hidden';
import { fadeAsSimulated } from './render/lights';
import { buildMarkings } from './render/markings';
import { isPlaced, type Placing } from './render/markings/placing';
import { createPlayerView, type PlayerView } from './render/view';
import { buildSight } from './render/view/sight';
import { followWound } from './render/wound';
import { createRestart, drawSeed, otherSeed, type Restart, withDungeon, withSeed } from './restart';
import type { Rise } from './scene/drawn-stone';
import { buildRoom } from './scene/room';
import { castingBoxes } from './scene/shadow-proxies';
import { boxesOf } from './world/pieces';
import { startWorld } from './world/world';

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
  { width, height, shot, bench, bindings, zoom }: Options,
  restart: (kind: Restart) => void,
  things: Pick<ThingAimOptions, 'running' | 'drawn' | 'rise' | 'shown'>,
  halted: () => boolean,
): Player | undefined {
  const id = playerOf(room);
  const spawn = id === undefined ? undefined : room.spawns[id];
  if (id === undefined || !spawn) return undefined;
  const rig = createCameraRig(entry(CAMERAS, 'standard'), spawn.position, zoom / 100);
  if (shot || bench) {
    return { id, rig, input: undefined, placing: { skill: () => null, at: () => false } };
  }
  const aspect = width / height;
  const aimAt = createAim(aspect, rig.now);
  const aimAtThing = createThingAim({ ...things, player: id, view: rig.now, aspect });
  const input = createInput({
    character: id,
    bindings,
    skillAt: (place) => skillAt(things.running(), id, place),
    elixir: () => carriedFor(things.running(), id, 'elixir'),
    weapon: () => carriedFor(things.running(), id, 'weapon'),
    aimAt,
    aimAtThing,
    isPlaced: (skill) => isPlaced(entry(SKILLS, skill)),
    isShot: (skill) => entry(SKILLS, skill).ammunition !== null,
    restart,
    halted,
  });
  listen(input, { keys: window, canvas, picture: { width, height } });
  return { id, rig, input, placing: { skill: input.placing, at: input.aimFrom } };
}

/** Restarts that write a new seed into the URL, or in a dungeon open the page of another. */
function restartsOf(
  duel: Duel,
  { dungeon }: Options,
  refused: (reason: string | null) => void,
): (kind: Restart, byPanel?: boolean) => void {
  const restart = createRestart({
    duel,
    newSeed: (current) => otherSeed(current, drawSeed),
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
            location.assign(withDungeon(location.href, otherSeed(dungeon, drawSeed)));
          },
  });
  return (kind, byPanel) => {
    restart(kind, byPanel);
  };
}

/** The bars, the skill row and the end screen, in a room with a player and when they are wanted. */
function createPlayerHud(
  { hud, width, height, paused, dungeon, level, bindings }: Options,
  duel: Duel,
  view: CameraView,
  limited: PlayerView,
  restarts: Pick<HudOptions, 'restart' | 'refusal'>,
): (part: number) => void {
  const { player } = limited;
  if (!hud || player === undefined) return () => undefined;
  const aspect = width / height;
  const running = !paused;
  const place = { aspect, running, dungeon, level };
  return createHud({ duel, player, bindings, view, limited, ...place, ...restarts });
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
 * Starts the game in the canvas, halted for as long as `halted` says so, and tells `told` of each
 * step of the loading. Throws if this browser cannot run it.
 */
export async function boot(
  canvas: HTMLCanvasElement,
  options: Options,
  halted: () => boolean,
  told: Loading['at'],
): Promise<Game> {
  const chosen = chosenRoom(options);
  const crowded =
    options.crowd === null
      ? chosen
      : crowdOf(chosen, options.crowd, boxesOf(chosen, PIECES, BURNABLES));
  const room = withSpareFires(crowded, options.fires);
  const atmosphere = entry(ATMOSPHERES, options.calibration ? 'calibration' : room.atmosphere);
  told('device');
  // Both are needed before the first tick and the first frame.
  const [gpu, world] = await Promise.all([
    createGpu(canvas),
    startWorld(boxesOf(room, PIECES, BURNABLES)),
  ]);
  // Set once the room is built, and no tick runs before that.
  let lightDrawn: (light: number) => boolean = () => false;
  let rise: Rise = () => 0;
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
      rise: (at, under) => rise(at, under),
      // The view is made below, before the first tick.
      shown: (character) => limited.live(character),
    },
    halted,
  );
  const duel = createDuel({
    ...options, // for its seed and its level
    room,
    world,
    input: player?.input,
    adapt: options.shot ? setupOfShot(options.shot) : undefined,
  });
  const fires =
    options.fires > 0 ? createTrialFires(duel, options.fires, room.lights.length) : undefined;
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
  const autoDraw = createAutoDraw(app, options.paused, halted);

  fadeAsSimulated(gpu.device);
  // Fire, specks and a wound's blur and fan would lie over what is measured.
  const off: readonly Switch[] = options.calibration
    ? [...options.off, 'flames', 'specks', 'blur', 'blind', 'noticed']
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
    built.instances.set(!left.includes('instanced'));
    // What `skipped` changes is done as a thing is told its share, so all are told anew.
    roomFade.refresh();
    characters.retune();
    frame.set(left);
    redraw();
  });

  const { shadows } = atmosphere;
  const hands = new Hands();
  const bodyFires = new BodyFires(duel, hasFire(room));
  told('room');
  const built = await buildRoom(app, room, duel, {
    shadows,
    isOn: switches.isOn,
    hands,
    bodyFires,
    door: entry(FEEL, 'standard').door,
    web: entry(FEEL, 'standard').web,
    burnable: entry(FEEL, 'standard').burnable,
    player: player?.id,
    spares: options.fires,
  });
  const { followLights, warmLights, doors, webs, treasures, finds, mergeShadows } = built;
  ({ lightDrawn, rise } = built);
  if (options.calibration) plainSurfaces(app.root);
  const { glow } = entry(FEEL, 'standard').view;
  told('figures');
  const characters = await buildCharacters(
    {
      app,
      duel,
      view: limited,
      glow,
      casts: !options.calibration,
      hands,
      fires: bodyFires,
      isOn: switches.isOn,
    },
    options.figures,
  );
  // All that lies in the room for the player alone to read hangs under one entity.
  const marks = new pc.Entity('marks');
  app.root.addChild(marks);
  const under = { graphicsDevice: gpu.device, root: marks };
  const followAttacks = buildMarkings(under, duel, limited, switches.isOn, player?.placing);
  const arrows = buildArrows(app, duel, player?.id, switches.isOn, rise);
  // After the figures and the arrows, which it takes, and hears a restart after they do.
  const roomFade = createRoomFade({
    room: built,
    loose: [() => characters.loose, () => built.loose, arrows.loose],
    areas: room.areas,
    doorways: room.doorways,
    numbers: entry(FEEL, 'standard').view,
    duel,
    view: limited,
    player,
    isOn: switches.isOn,
    calibration: options.calibration,
  });

  const camera = new pc.Entity();
  camera.addComponent('camera', {
    clearColor: new pc.Color(0, 0, 0),
    fov: CAMERA_FOV,
    nearClip: 1,
    farClip: 60,
  });
  const cameraDraw = createCameraDraw(camera, room, player?.rig);
  const { view } = cameraDraw;
  app.root.addChild(camera);
  if (!camera.camera) throw new Error('The camera component was not created');
  const feel = attachFeel({
    app,
    camera,
    duel,
    view: limited,
    keys: { window, bindings: options.bindings },
    placing: () => player?.placing.skill() ?? null,
    halted,
    zoom: () => player?.rig.zoom() ?? 1,
  });

  const { lostSight } = entry(FEEL, 'standard').view;
  const frame = createFrame(app, camera.camera, atmosphere, off, lostSight);
  const followHead = followWound(duel, player?.id, frame, view, switches.isOn);
  const sight = buildSight(under, duel, limited, characters, switches, lostSight);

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
    closes: (code) => options.bindings[code]?.act === 'panel',
    canSave: import.meta.env.DEV,
    ...(fires && { fires }),
  });

  /** Brings the picture up to the fight, `part` of the way through its last tick. */
  const draw = (part: number): void => {
    // Before the figures and the lights: a cut body is not drawn, and what is cut has no flame.
    roomFade.draw(part);
    // By what the fade has just told its parts.
    built.instances.follow();
    characters.draw(part);
    // Before the lights, which draw the flames of a web that burns.
    webs.follow(part);
    // After the hands that hold a torch, or its flame would trail behind.
    followLights(part);
    doors.follow(part);
    treasures.follow();
    finds.follow();
    followAttacks(part);
    arrows.draw(part);
    sight.draw(part);
    cameraDraw.follow(part);
    frame.fogBase(cameraDraw.own.target.y);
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
    const timed = attachReadoutLine(app, duel, tick);
    const update = createUpdate(timed, draw, feel.pause, feel.slowed);
    start = createStart(update, halted);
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
      camera: cameraDraw,
    };
    const states = statesOf(parts, placesOf(duel.sim.lights, stands));
    return buildAll(app, states, draw.bind(null, 1), told.bind(null, 'shaders'));
  };
  const begin = async (): Promise<void> => {
    told('shaders');
    await build();
    told('frames');
    // Only now: its drawing would switch things off again between two passes of the build.
    if (start) app.on('update', start.update);
    autoDraw.built();
    await renderFrame();
    if (!start) return;
    told('frames', 0.5);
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
    ...(fires && { fires }),
    camera: { view, aspect: options.width / options.height },
    reports: {
      casting: () => castingBoxes(app),
      shown: sight.shown,
      arrows: arrows.shown,
      doors: doors.shown,
      webs: webs.shown,
      websOver: webs.over,
      burnables: built.burnables,
      bodyFires: () => bodyFires.shown(),
      treasures: treasures.shown,
      finds: finds.shown,
      blurred: frame.blurred,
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
  return {
    duel,
    followHalt: () => {
      if (halted()) player?.input?.releaseAll();
      feel.followHalt();
      autoDraw.follow();
    },
    apply: (live) => {
      feel.apply(live);
      if (live.zoom !== undefined) player?.rig.zoomTo(live.zoom / 100);
      if (live.readout !== undefined) showReadout(live.readout);
    },
    whenMuted: feel.whenMuted,
    // As the panel does: what R does waits for the end of a fight.
    again: () => {
      restart('same', true);
    },
    begun: start ? begun : Promise.resolve(),
    bare: (on) => {
      marks.enabled = !on;
      redraw();
      autoDraw.follow();
    },
    camera: {
      view,
      hold: (held) => {
        cameraDraw.hold(held);
        roomFade.look(held && held.eye);
        autoDraw.follow();
      },
    },
  };
}
