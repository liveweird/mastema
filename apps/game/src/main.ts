import { boot } from './boot';
import { readOptions } from './options';

const canvas = document.querySelector<HTMLCanvasElement>('#view');
const failure = document.querySelector<HTMLElement>('#failure');
if (!canvas || !failure) throw new Error('The page is missing its canvas or its failure message');

try {
  await boot(canvas, readOptions(location.search));
} catch (error) {
  // Without this the player would only see a black page.
  failure.textContent = error instanceof Error ? error.message : String(error);
  failure.hidden = false;
  throw error;
}
