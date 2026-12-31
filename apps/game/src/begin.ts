// How a picture begins: all that it can need is built, two frames are drawn, and only then does the
// run go on. No engine and no DOM here, so that tests run it in Node.
import type { AutoDraw, Start } from './loop';
import type { Loading } from './page/loading';

/** What of the app the beginning uses. */
export interface BeginningApp {
  once(name: 'postrender', drawn: () => void): unknown;
  on(name: 'update', update: (seconds: number) => void): unknown;
  renderNextFrame: boolean;
}

export interface Beginning {
  /** Draws a frame, and resolves when the GPU has done all of it. */
  readonly renderFrame: () => Promise<void>;
  /** Call it once the app runs: the engine builds on its ticks, so the build waits until then. */
  readonly run: () => void;
  /** Resolves when the run has begun, or where it is paused once its first frame is drawn. */
  readonly begun: Promise<void>;
}

export function createBeginning(
  app: BeginningApp,
  {
    finished,
    build,
    start,
    autoDraw,
    told,
  }: {
    /** Resolves when the GPU has finished all the work submitted so far. */
    readonly finished: () => Promise<void>;
    /** Builds all that the picture can need (render/built.ts). */
    readonly build: () => Promise<void>;
    /** The run, held until the frames are drawn. A paused page has none. */
    readonly start: Start | undefined;
    readonly autoDraw: Pick<AutoDraw, 'built'>;
    readonly told: Loading['at'];
  },
): Beginning {
  const renderFrame = async (): Promise<void> => {
    await new Promise<void>((resolve) => {
      app.once('postrender', () => {
        resolve();
      });
      app.renderNextFrame = true;
    });
    await finished();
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
  let run: () => void = () => undefined;
  const begun = new Promise<void>((resolve) => {
    run = resolve;
  }).then(begin);
  return { renderFrame, run, begun };
}
