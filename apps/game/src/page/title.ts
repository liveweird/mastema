// The title: what an address that names no option shows, in the elements of index.html. A run and
// practice each start on a page of their own, so that Back leads here again. What it decides is in
// start.ts and gpu.ts.
import { drawSeed } from '../restart';
import { find } from './find';
import { gpuComplaint } from './gpu';
import type { SettingsPanel } from './settings';
import { practiceAddress, startAddress } from './start';
import { version } from './version';

const NO_DUNGEON = 'A dungeon is a whole number from 0 to 4294967295.';

/** Shows the title, which `root` holds, hidden. */
export function showTitle(root: HTMLElement, settings: SettingsPanel): void {
  const form = find(root, 'form', HTMLFormElement);
  const dungeon = find(root, 'input[name="dungeon"]', HTMLInputElement);
  const complaint = find(root, '[data-no-dungeon]', HTMLElement);
  const enter = find(root, 'button[type="submit"]', HTMLButtonElement);
  const practice = find(root, 'button[data-practice]', HTMLButtonElement);
  const chosen = (): string => find(root, 'input[name="class"]:checked', HTMLInputElement).value;
  const complain = (text: string): void => {
    complaint.textContent = text;
    dungeon.setAttribute('aria-invalid', String(text !== ''));
  };

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const address = startAddress(dungeon.value, chosen(), drawSeed);
    if (address === null) {
      complain(NO_DUNGEON);
      dungeon.focus();
      return;
    }
    location.assign(address);
  });
  dungeon.addEventListener('input', () => {
    complain('');
  });
  practice.addEventListener('click', () => {
    location.assign(practiceAddress(chosen()));
  });
  const chooses = find(root, 'button[data-settings]', HTMLButtonElement);
  chooses.addEventListener('click', () => {
    settings.open(chooses);
  });
  find(root, '[data-version]', HTMLElement).textContent = version();
  root.hidden = false;

  void gpuComplaint(navigator.gpu).then((needs) => {
    if (needs === null) return;
    find(root, '[data-no-gpu]', HTMLElement).textContent = needs;
    enter.disabled = true;
    practice.disabled = true;
  });
}
