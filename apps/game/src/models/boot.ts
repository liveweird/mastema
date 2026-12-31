// Puts the model browser into the canvas: a small composition of its own beside the game's (boot.ts),
// with the stage's run, the figure, its lights and a free camera. There is no player, no input of a
// run, no HUD and no feel.
import { createBeginning } from '../begin';
import { ATMOSPHERES, CAMERAS, entry, FEEL, PIECES } from '../content';
import { createDebugHook } from '../debug-hook';
import type { Switch } from '../debug/picture';
import { createDuel, hasFire } from '../duel';
import { createAutoDraw, createStart, createUpdate, type Start } from '../loop';
import type { Options } from '../options';
import { attachCameraDrag } from '../page/camera-drag';
import type { Loading } from '../page/loading';
import { addCamera, createApp } from '../render/app';
import { createCameraDraw } from '../render/camera-draw';
import { buildCharacters } from '../render/characters';
import { BodyFires } from '../render/characters/body-fire';
import { Hands } from '../render/characters/torch';
import { createGpu } from '../render/device';
import { createFrame, setUpLighting } from '../render/frame';
import { createFreeCamera } from '../render/free-camera';
import { fadeAsSimulated } from '../render/lights';
import { createPlayerView } from '../render/view';
import { buildRoom } from '../scene/room';
import { castingBoxes } from '../scene/shadow-proxies';
import { boxesOf } from '../world/pieces';
import { startWorld } from '../world/world';
import { actNamed, actsOf } from './acts';
import type { ModelsState } from './address';
import { buildStage } from './built';
import { modelNamed } from './catalogue';
import { createActClock } from './clock';
import { createStageHandle, type ModelsStage, type Shown } from './handle';
import { presetNamed } from './lighting';
import { adaptOf, STAGE_FLOOR, stageOf } from './stage';
import { openingView } from './view';

/**
 * Shows what `asked` names in the canvas, and tells `told` of each step of the loading. Throws if
 * this browser cannot run it.
 */
export async function bootModels(
  canvas: HTMLCanvasElement,
  options: Options,
  asked: ModelsState,
  told: Loading['at'],
): Promise<ModelsStage> {
  const shown: Shown = { ...asked };
  const model = modelNamed(shown.model);
  const room = stageOf(model);
  const atmosphere = entry(ATMOSPHERES, room.atmosphere);
  told('device');
  const [gpu, world] = await Promise.all([createGpu(canvas), startWorld(boxesOf(room, PIECES))]);
  const duel = createDuel({
    room,
    seed: options.seed,
    world,
    adapt: (setup) => adaptOf(shown)(setup),
  });
  // A class is drawn as the player's own figure is. Before all that asks it.
  const player = model.own ? 0 : undefined;
  const view = createPlayerView(duel, player, entry(FEEL, 'standard').view);
  const acts = actsOf(model.look, model.character);
  const clock = createActClock(actNamed(acts, shown.clip));
  shown.clip = clock.act.id;
  duel.listen(clock);

  const app = createApp(canvas, gpu.device, options);
  let stopped = false;
  const autoDraw = createAutoDraw(app, options.paused, () => stopped);
  fadeAsSimulated(gpu.device);
  const preset = presetNamed(shown.light);
  const off = [...options.off, ...preset.off];
  setUpLighting(app, atmosphere, {
    atlas: options.atlas,
    casters: duel.sim.lights.filter(({ source }) => source.castsShadows).length,
    off,
  });
  // Of a preset only the frame leaves something out, so this holds for all that is built.
  const isOn = (name: Switch): boolean => !options.off.includes(name);

  const hands = new Hands();
  const bodyFires = new BodyFires(duel, hasFire(room));
  const { door, web, burnable, view: numbers } = entry(FEEL, 'standard');
  told('room');
  const built = await buildRoom(app, room, duel, {
    shadows: atmosphere.shadows,
    isOn,
    hands,
    bodyFires,
    door,
    web,
    burnable,
    player,
  });
  told('figures');
  const characters = await buildCharacters(
    {
      app,
      duel,
      view,
      glow: numbers.glow,
      casts: true,
      hands,
      fires: bodyFires,
      isOn,
      posed: clock.posed,
      gaitOf: clock.gaitOf,
    },
    options.figures,
  );

  const { camera, lens } = addCamera(app, { near: 0.1, far: 60 });
  const cameraDraw = createCameraDraw(camera, room, undefined);
  const { free, still } = entry(CAMERAS, 'models');
  const opening = openingView(still, model.character.height);
  const freeCamera = createFreeCamera(free);
  freeCamera.begin(opening, STAGE_FLOOR);
  // For good: the free camera writes to the one view that is held.
  cameraDraw.hold(freeCamera.view);
  const frame = createFrame(app, lens, atmosphere, off, numbers.lostSight);
  let framesDrawn = 0;
  app.on('postrender', () => {
    framesDrawn += 1;
  });

  const draw = (part: number): void => {
    characters.draw(part);
    // After the hands that hold a torch.
    built.followLights(part);
    cameraDraw.follow(part);
    frame.fogBase(cameraDraw.own.target.y);
  };
  const redraw = (): void => {
    if (!options.paused) return;
    draw(1);
    app.renderNextFrame = true;
  };
  const { controls, enter, passed } = createStageHandle({
    shown,
    model,
    acts,
    duel,
    clock,
    camera: freeCamera,
    still: opening,
    frame,
    off: options.off,
    leftOut: preset.off,
    redraw,
  });
  attachCameraDrag(canvas, freeCamera, redraw);

  let start: Start | undefined;
  if (!options.paused) {
    const update = createUpdate(() => {
      duel.tick();
    }, draw);
    start = createStart(
      (seconds) => {
        passed(seconds);
        update(seconds);
      },
      () => stopped,
    );
  }
  const { renderFrame, run, begun } = createBeginning(app, {
    finished: gpu.finished,
    build: () =>
      buildStage({
        app,
        enter,
        draw: () => {
          draw(1);
        },
        asked: shown,
        told: told.bind(null, 'shaders'),
      }),
    start,
    autoDraw,
    told,
  });
  const stage: ModelsStage = {
    ...controls,
    begun,
    stop: () => {
      stopped = true;
      autoDraw.follow();
    },
    tick: () => duel.sim.tick,
  };
  window.__mastema = createDebugHook({
    backend: gpu.device.deviceType,
    paused: options.paused,
    duel,
    draw: () => {
      draw(1);
    },
    renderFrame,
    begun,
    framesDrawn: () => framesDrawn,
    camera: { view: cameraDraw.view, aspect: options.width / options.height },
    reports: { casting: () => castingBoxes(app) },
    models: stage,
  });

  draw(1);
  app.start();
  run();
  return stage;
}
