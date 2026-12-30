// The screen of a page that has failed, the dialog of index.html over all else. When it shows and
// what it says is crash.ts. It comes with the page, for after an error nothing more may be fetched.
import type { Fallen } from './crash';
import { download } from './download';
import { find } from './find';
import { CRASHED, titleAddress } from './start';

/** Returns what shows it. `covered` is hidden then: what would say that the page goes on. */
export function attachCrashScreen(
  dialog: HTMLDialogElement,
  covered: HTMLElement,
): (fallen: Fallen) => void {
  let report: Fallen['report'] | undefined;
  const button = (selector: string): HTMLButtonElement => find(dialog, selector, HTMLButtonElement);
  // The address says whether there is a saved run to take up.
  button('[data-reload]').addEventListener('click', () => {
    location.reload();
  });
  button('[data-title]').addEventListener('click', () => {
    const address = titleAddress(location) + CRASHED;
    // On the title itself a new fragment alone would load nothing.
    if (location.search === '') {
      history.replaceState(history.state, '', address);
      location.reload();
    } else location.assign(address);
  });
  button('[data-report]').addEventListener('click', () => {
    if (report) download('mastema-report.json', report());
  });
  // Nothing leads back to a page that has failed.
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault();
  });
  dialog.addEventListener('close', () => {
    dialog.showModal();
  });

  return (fallen) => {
    ({ report } = fallen);
    find(dialog, '[data-message]', HTMLElement).textContent = fallen.message;
    find(dialog, '[data-where]', HTMLElement).textContent = fallen.where;
    covered.hidden = true;
    // A font that has not come is not asked for now.
    dialog.toggleAttribute(
      'data-own-font',
      [...document.fonts].some(
        ({ family, status }) => family === 'Texturina' && status === 'loaded',
      ),
    );
    dialog.showModal();
  };
}
