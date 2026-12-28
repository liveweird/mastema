import { readOptions } from './options';
import type { HaltMenu } from './page/halt-menu';
import { showsTitle } from './page/start';
import { showTitle } from './page/title';

const canvas = document.querySelector<HTMLCanvasElement>('#view');
const title = document.querySelector<HTMLElement>('#title');
const menu = document.querySelector<HTMLDialogElement>('#halt');
const loading = document.querySelector<HTMLElement>('#loading');
const failure = document.querySelector<HTMLElement>('#failure');
if (!canvas || !title || !menu || !loading || !failure) {
  throw new Error(
    'The page is missing its canvas, its title, its menu, its loading message or its failure message',
  );
}

if (showsTitle(location.search)) {
  canvas.hidden = true;
  loading.hidden = true;
  showTitle(title);
} else {
  const options = readOptions(location.search);
  let halt: HaltMenu | undefined;
  try {
    // Fetched only now: the title needs neither the engine nor the physics. The menu comes first,
    // so that a halt while the rest loads makes the game begin halted.
    const { attachHaltMenu } = await import('./page/halt-menu');
    halt = attachHaltMenu(menu, options);
    const { boot } = await import('./boot');
    const game = await boot(canvas, options, halt.halted);
    halt.connect(game);
    await game.begun;
  } catch (error) {
    // The menu would lie over the message.
    halt?.drop();
    // Without this the player would only see a black page.
    failure.textContent = error instanceof Error ? error.message : String(error);
    failure.hidden = false;
    throw error;
  } finally {
    // Paused, the first frame is still to come, so the message is in no picture of the canvas.
    loading.hidden = true;
  }
}
