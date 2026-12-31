import { bindingsOf } from './input/bindings';
import { ignoreHeldKeys } from './input/held';
import type { ModelsState } from './models/address';
import { type Options, readOptions } from './options';
import { createCrash } from './page/crash';
import { attachCrashScreen } from './page/crash-screen';
import type { HaltMenu } from './page/halt-menu';
import { createLoading, litOf } from './page/loading';
import { attachSettings } from './page/settings';
import { CRASHED, showsTitle, titleAddress } from './page/start';
import { showTitle } from './page/title';
import { savedRunOfTitle } from './page/title-saved';
import { version } from './page/version';
import { withResume } from './restart';
import { hasSavedRun } from './save/stored';
import { createPageSettings } from './store/settings';
import { createStore, sealable } from './store/store';

const canvas = document.querySelector<HTMLCanvasElement>('#view');
const title = document.querySelector<HTMLElement>('#title');
const models = document.querySelector<HTMLElement>('#models');
const menu = document.querySelector<HTMLDialogElement>('#halt');
const panel = document.querySelector<HTMLDialogElement>('#settings');
const question = document.querySelector<HTMLDialogElement>('#give-up');
const howTo = document.querySelector<HTMLDialogElement>('#how');
const camera = document.querySelector<HTMLDialogElement>('#camera');
const hint = document.querySelector<HTMLElement>('#hint');
const muted = document.querySelector<HTMLElement>('#muted');
const said = document.querySelector<HTMLElement>('#said');
const credits = document.querySelector<HTMLDialogElement>('#credits');
const keys = document.querySelector<HTMLDialogElement>('#keys');
const crashed = document.querySelector<HTMLDialogElement>('#crash');
const loading = document.querySelector<HTMLElement>('#loading');
const loadingLine = loading?.querySelector('p');
const loadingBar = loading?.querySelector('progress');
if (
  !canvas ||
  !title ||
  !models ||
  !menu ||
  !panel ||
  !question ||
  !howTo ||
  !camera ||
  !hint ||
  !muted ||
  !said ||
  !credits ||
  !keys ||
  !crashed ||
  !loading ||
  !loadingLine ||
  !loadingBar
) {
  throw new Error(
    'The page is missing its canvas, its title, its models, its menu, a dialog or its loading message',
  );
}
const store = sealable(createStore());
const settings = createPageSettings(store);
// Before all that can fail. Without it the player would only see a black page, or a still one.
const crash = createCrash({
  seal: store.seal,
  show: attachCrashScreen(crashed, loading),
  version: version(),
  href: () => location.href,
  userAgent: navigator.userAgent,
});
crash.listen(window, location.origin);
ignoreHeldKeys(window);

/** Resolves once the browser has shown a frame that was drawn after this call. */
function frameShown(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        resolve();
      });
    });
  });
}

type Bar = {
  readonly root: HTMLElement;
  readonly line: HTMLElement;
  readonly progress: HTMLProgressElement;
};

/** Writes each step of a loading into the bar, or nothing where the page is not to `tell` of it. */
function loadingOn(bar: Bar, tell: boolean): (line: string, share: number) => void {
  return (line, share) => {
    if (!tell) return;
    bar.line.textContent = line;
    bar.progress.value = share;
    bar.progress.style.setProperty('--lit', String(litOf(share)));
    bar.progress.hidden = false;
  };
}

/** The model browser. It plays nothing and saves nothing, so it has no halt and no menu. */
async function browse(
  root: HTMLElement,
  view: HTMLCanvasElement,
  bar: Bar,
  options: Options,
  asked: ModelsState,
): Promise<void> {
  try {
    const loaded = createLoading(loadingOn(bar, !options.paused));
    loaded.at('game');
    // Fetched only now: the title needs neither the engine nor the physics.
    const { openModels } = await import('./page/models');
    const stage = await openModels(root, view, options, asked, loaded.at);
    crash.follow({ stop: stage.stop, tick: stage.tick, run: () => null });
    await stage.begun;
    loaded.done();
  } catch (error) {
    crash.failed(error);
    throw error;
  } finally {
    bar.root.hidden = true;
  }
}

/** Starts the game of these options, and takes up its saved run where there is one to take up. */
async function play(
  view: HTMLCanvasElement,
  dialogs: {
    readonly menu: HTMLDialogElement;
    readonly panel: HTMLDialogElement;
    readonly question: HTMLDialogElement;
    readonly howTo: HTMLDialogElement;
    readonly camera: HTMLDialogElement;
    readonly hint: HTMLElement;
    /** The sign that the sound is off. */
    readonly muted: HTMLElement;
    /** What is written here is read out by a screen reader. */
    readonly said: HTMLElement;
  },
  bar: Bar,
  asked: Options,
): Promise<void> {
  let halt: HaltMenu | undefined;
  /** A game that moves only as it is told to, or is measured, says no more than that it loads. */
  const told = !(asked.paused || asked.shot || asked.bench);
  const show = loadingOn(bar, told);
  try {
    crash.playing(asked);
    const resume = hasSavedRun(store) ? await import('./page/resume') : undefined;
    const ask = async (line: string): Promise<boolean> =>
      (await import('./page/saved-run')).askGiveUp(dialogs.question, line);
    const opening = (await resume?.openingOf(asked, store, ask)) ?? null;
    // Another run is saved and is to be kept, or a refused one: nothing is given up.
    if (opening === 'title') {
      location.replace(titleAddress(location));
      return;
    }
    const taken = opening ?? undefined;
    // The dice of the run are those of its file, whatever the address says by now.
    const options = taken ? { ...asked, seed: taken.file.seed } : asked;
    // The address says whether there is a run to take up.
    if (asked.resume !== (taken !== undefined)) {
      history.replaceState(history.state, '', withResume(location.href, taken !== undefined));
    }
    // Nothing of what is run again is seen: the halt keeps it from being heard.
    document.body.toggleAttribute('data-taking-up', taken !== undefined);
    const loaded = createLoading(show, taken?.file.ticks);
    loaded.at('game');
    // Fetched only now: the title needs neither the engine nor the physics. The menu comes first,
    // so that a halt while the rest loads makes the game begin halted.
    const { attachHaltMenu } = await import('./page/halt-menu');
    halt = attachHaltMenu(dialogs.menu, options, {
      panel: dialogs.panel,
      howTo: dialogs.howTo,
      camera: dialogs.camera,
      hint: dialogs.hint,
      settings,
      store,
      taken,
    });
    crash.follow(halt);
    const [{ boot }, { attachZoom }] = await Promise.all([import('./boot'), import('./page/zoom')]);
    const game = await boot(view, options, halt.halted, loaded.at);
    game.apply(options);
    halt.connect(game);
    // A game that is measured, or drawn as it is told, keeps the camera where it is, and says
    // nothing over its picture.
    if (told) {
      attachZoom(window, options.zoom, { settings, halted: halt.halted, apply: game.apply });
      game.whenMuted((off) => {
        // A sign that only comes and goes is not read out. Nor is the sound of the start.
        if (off || !dialogs.muted.hidden)
          dialogs.said.textContent = off ? 'Sound is off' : 'Sound is on';
        dialogs.muted.hidden = !off;
      });
    }
    await game.begun;
    // A page that has failed on the way runs nothing again and leaves its screen standing.
    if (resume && taken && !crash.hasFailed()) {
      const progress = (line: string, share: number): void => {
        loaded.catchUp(share, line);
      };
      const stopped = crash.hasFailed;
      if (!(await resume.takeUp(game.duel, taken, { store, progress, stopped }))) {
        if (!crash.hasFailed()) location.replace(titleAddress(location));
        return;
      }
      halt.takenUp();
      await frameShown();
      document.body.removeAttribute('data-taking-up');
    }
    loaded.done();
  } catch (error) {
    crash.failed(error);
    throw error;
  } finally {
    // Paused, the first frame is still to come, so the message is in no picture of the canvas.
    bar.root.hidden = true;
  }
}

if (showsTitle(location.search)) {
  canvas.hidden = true;
  // Fetched only with a save: it takes the dungeon and the rules to read one.
  const saved = await savedRunOfTitle(
    () => hasSavedRun(store),
    async () => {
      const { attachSavedRun } = await import('./page/saved-run');
      return attachSavedRun(title, question, store, location.hash === CRASHED);
    },
    (error) => {
      // A title must not stay that would start without asking.
      title.hidden = true;
      crash.failed(error);
      console.error(error);
    },
  );
  loading.hidden = true;
  if (saved) {
    showTitle(title, {
      settings: attachSettings(panel, settings, undefined, async () =>
        (await import('./page/keys-panel')).attachKeys(keys, settings),
      ),
      saved,
      runs: async (from) =>
        (await import('./page/runs')).attachRuns(document.body, { ...from, store }),
      howTo: async () => {
        const { attachHowTo } = await import('./page/how-to-panel');
        // What is stored by then: the keys may have been changed since the title came.
        return attachHowTo(howTo, () => bindingsOf(settings.read().keys));
      },
      credits: async () => (await import('./page/credits-panel')).attachCredits(credits),
    });
  }
  // A title that the browser has kept, and shows again, may say what is no longer so.
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) location.reload();
  });
} else {
  const { screen, devicePixelRatio: scale } = window;
  const options = readOptions(location.search, {
    settings: settings.read(),
    screen: { width: screen.width * scale, height: screen.height * scale },
  });
  const bar = { root: loading, line: loadingLine, progress: loadingBar };
  if (options.models) await browse(models, canvas, bar, options, options.models);
  else
    await play(canvas, { menu, panel, question, howTo, camera, hint, muted, said }, bar, options);
}
