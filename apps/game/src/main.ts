import { boot } from './boot';
import { readOptions } from './options';

const canvas = document.querySelector<HTMLCanvasElement>('#view');
const loading = document.querySelector<HTMLElement>('#loading');
const failure = document.querySelector<HTMLElement>('#failure');
if (!canvas || !loading || !failure) {
  throw new Error('The page is missing its canvas, its loading message or its failure message');
}

try {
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
