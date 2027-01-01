// Puts the model browser into the canvas: a small composition of its own beside the game's (boot.ts),
// with the stage's run, the figure or the thing, its lights and a free camera. There is no player, no
// input of a run, no HUD and no feel.
import { createBeginning } from '../begin';
import { ATMOSPHERES, BURNABLES, CAMERAS, entry, FEEL, PIECES } from '../content';
import { createDebugHook } from '../debug-hook';
import type { Switch } from '../debug/picture';
import { createDuel, type Duel, hasFire } from '../duel';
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
import { worldBoxesOf } from '../world/pieces';
import { startWorld } from '../world/world';
import { actNamed, actsOf } from './acts';
import type { ModelsState } from './address';
import { buildStage } from './built';
import { type Figure, modelNamed, stateNamed } from './catalogue';
import { createActClock } from './clock';
import { createStageHandle, type ModelsStage, type Shown } from './handle';
import { presetNamed } from './lighting';
import { adaptOf, STAGE_FLOOR, stageOf } from './stage';
import { readsOf } from './states';
import { OWN_LIGHT, thingStage } from './things';
import { framingOf, limitsOf, openingView } from './view';

/** What a figure has and a thing has not: its acts, their clock and the view that shows it. */
function posedOn(figure: Figure, duel: Duel, asked: string) {
  // A class is drawn as the player's own figure is. Before all that asks it.
  const view = createPlayerView(duel, figure.own ? 0 : undefined, entry(FEEL, 'standard').view);
  const acts = actsOf(figure.look, figure.character);
  const clock = createActClock(actNamed(acts, asked));
  duel.listen(clock);
  return { view, acts, clock, player: figure.own ? 0 : undefined };
}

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
  // Before the run, which is begun in that state.
  if (model.kind === 'thing') shown.clip = stateNamed(model, shown.clip);
  const [gpu, world] = await Promise.all([
    createGpu(canvas),
    startWorld(worldBoxesOf(room, PIECES, BURNABLES)),
  ]);
  const duel = createDuel({
    room,
    seed: options.seed,
    world,
    adapt: (setup) => adaptOf(model, shown)(setup),
  });
  const figure = model.kind === 'figure' ? posedOn(model, duel, shown.clip) : null;
  if (figure) shown.clip = figure.clock.act.id;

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
    player: figure?.player,
    reads: readsOf(() => shown.clip, OWN_LIGHT),
  });
  told('figures');
  const characters =
    figure &&
    (await buildCharacters(
      {
        app,
        duel,
        view: figure.view,
        glow: numbers.glow,
        casts: true,
        hands,
        fires: bodyFires,
        isOn,
        posed: figure.clock.posed,
        gaitOf: figure.clock.gaitOf,
      },
      options.figures,
    ));

  const { camera, lens } = addCamera(app, { near: 0.1, far: 60 });
  const cameraDraw = createCameraDraw(camera, room, undefined);
  const { free, still } = entry(CAMERAS, 'models');
  const aspect = options.width / options.height;
  const opening =
    model.kind === 'figure'
      ? openingView(still, model.character.height)
      : framingOf(still, thingStage(model).bounds, aspect);
  // Closer to a small thing and farther from a large one than about a figure.
  const freeCamera = createFreeCamera(model.kind === 'figure' ? free : limitsOf(free, opening));
  freeCamera.begin(opening, STAGE_FLOOR);
  // For good: the free camera writes to the one view that is held.
  cameraDraw.hold(freeCamera.view);
  const frame = createFrame(app, lens, atmosphere, off, numbers.lostSight);
  let framesDrawn = 0;
  app.on('postrender', () => {
    framesDrawn += 1;
  });

  // In the order of the game's (boot.ts).
  const draw = (part: number): void => {
    built.instances.follow();
    characters?.draw(part);
    // Before the lights, which draw the flames of a web that burns.
    built.webs.follow(part);
    // After the hands that hold a torch.
    built.followLights(part);
    built.doors.follow(part);
    built.treasures.follow();
    built.finds.follow();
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
    acts: figure?.acts ?? [],
    duel,
    clock: figure?.clock ?? null,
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
        states:
          model.kind === 'thing' && model.states.length > 0
            ? model.states.map(({ id }) => id)
            : [shown.clip],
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
    camera: { view: cameraDraw.view, aspect },
    reports: { casting: () => castingBoxes(app) },
    models: stage,
  });

  draw(1);
  app.start();
  run();
  return stage;
}
