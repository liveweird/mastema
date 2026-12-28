import { type Options, readOptions } from './options';
import type { HaltMenu } from './page/halt-menu';
import { attachSettings } from './page/settings';
import { showsTitle, titleAddress } from './page/start';
import { showTitle } from './page/title';
import { savedRunOfTitle } from './page/title-saved';
import { withResume } from './restart';
import { hasSavedRun } from './save/stored';
import { createPageSettings } from './store/settings';
import { createStore } from './store/store';

const canvas = document.querySelector<HTMLCanvasElement>('#view');
const title = document.querySelector<HTMLElement>('#title');
const menu = document.querySelector<HTMLDialogElement>('#halt');
const panel = document.querySelector<HTMLDialogElement>('#settings');
const question = document.querySelector<HTMLDialogElement>('#give-up');
const loading = document.querySelector<HTMLElement>('#loading');
const failure = document.querySelector<HTMLElement>('#failure');
if (!canvas || !title || !menu || !panel || !question || !loading || !failure) {
  throw new Error(
    'The page is missing its canvas, its title, its menu, its settings, its question, its loading message or its failure message',
  );
}
const store = createStore();
const settings = createPageSettings(store);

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

/** Without this the player would only see a black page. */
function showFailure(text: HTMLElement, error: unknown): void {
  text.textContent = error instanceof Error ? error.message : String(error);
  text.hidden = false;
}

/** Starts the game of these options, and takes up its saved run where there is one to take up. */
async function play(
  view: HTMLCanvasElement,
  dialogs: {
    readonly menu: HTMLDialogElement;
    readonly panel: HTMLDialogElement;
    readonly question: HTMLDialogElement;
  },
  texts: { readonly loading: HTMLElement; readonly failure: HTMLElement },
  asked: Options,
): Promise<void> {
  let halt: HaltMenu | undefined;
  try {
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
    // Fetched only now: the title needs neither the engine nor the physics. The menu comes first,
    // so that a halt while the rest loads makes the game begin halted.
    const { attachHaltMenu } = await import('./page/halt-menu');
    halt = attachHaltMenu(dialogs.menu, options, {
      panel: dialogs.panel,
      settings,
      store,
      taken,
    });
    const { boot } = await import('./boot');
    const game = await boot(view, options, halt.halted);
    game.apply(options);
    halt.connect(game);
    await game.begun;
    if (resume && taken) {
      const progress = (text: string): void => {
        texts.loading.textContent = text;
      };
      if (!(await resume.takeUp(game.duel, taken, { store, progress }))) {
        location.replace(titleAddress(location));
        return;
      }
      halt.takenUp();
      await frameShown();
      document.body.removeAttribute('data-taking-up');
    }
  } catch (error) {
    // The menu would lie over the message.
    halt?.drop();
    showFailure(texts.failure, error);
    throw error;
  } finally {
    // Paused, the first frame is still to come, so the message is in no picture of the canvas.
    texts.loading.hidden = true;
  }
}

if (showsTitle(location.search)) {
  canvas.hidden = true;
  // Fetched only with a save: it takes the dungeon and the rules to read one.
  const saved = await savedRunOfTitle(
    () => hasSavedRun(store),
    async () => (await import('./page/saved-run')).attachSavedRun(title, question, store),
    (error) => {
      // A title must not stay that would start without asking.
      title.hidden = true;
      showFailure(failure, error);
      console.error(error);
    },
  );
  loading.hidden = true;
  if (saved) {
    showTitle(title, {
      settings: attachSettings(panel, settings),
      saved,
      runs: async (from) =>
        (await import('./page/runs')).attachRuns(document.body, { ...from, store }),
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
  await play(canvas, { menu, panel, question }, { loading, failure }, options);
}
