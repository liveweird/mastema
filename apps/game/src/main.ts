import { readOptions } from './options';
import { showsTitle } from './page/start';
import { showTitle } from './page/title';

const canvas = document.querySelector<HTMLCanvasElement>('#view');
const title = document.querySelector<HTMLElement>('#title');
const loading = document.querySelector<HTMLElement>('#loading');
const failure = document.querySelector<HTMLElement>('#failure');
if (!canvas || !title || !loading || !failure) {
  throw new Error(
    'The page is missing its canvas, its title, its loading message or its failure message',
  );
}

if (showsTitle(location.search)) {
  canvas.hidden = true;
  loading.hidden = true;
  showTitle(title);
} else {
  try {
    // Fetched only now: the title needs neither the engine nor the physics.
    const { boot } = await import('./boot');
    await boot(canvas, readOptions(location.search));
  } catch (error) {
    // Without this the player would only see a black page.
    failure.textContent = error instanceof Error ? error.message : String(error);
    failure.hidden = false;
    throw error;
  } finally {
    // Paused, the first frame is still to come, so the message is in no picture of the canvas.
    loading.hidden = true;
  }
}
