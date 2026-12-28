// The settings, the dialog of index.html, over the title or over the halt's menu. What is changed is
// stored at once (store/settings.ts).
import type { Settings } from '@mastema/contracts';

import type { PageSettings } from '../store/settings';
import { fetchedOnce } from './fetched';
import { find } from './find';
import type { Live } from './game';
import type { KeysPanel } from './keys-panel';

export interface SettingsPanel {
  /** Opens it over what is there. `opener` has the focus again once it is closed. */
  readonly open: (opener: HTMLElement) => void;
  readonly close: () => void;
  /** Whether it is open, and so the keys are its own. */
  readonly shown: () => boolean;
}

/** The value of a resolution in the list: empty for the one that the game chooses. */
const valueOf = (size: Settings['resolution']): string =>
  size === null ? '' : `${String(size.width)}x${String(size.height)}`;

function sizeOf(value: string): Settings['resolution'] {
  const [width, height] = value.split('x').map(Number);
  return width && height ? { width, height } : null;
}

/**
 * `run` is given where a run is on the page: it is told of each change, and the player is told what
 * waits for the next page. `keys` makes the panel of the keys, which is offered only with it: a page
 * keeps the keys that it began with, so they are changed on the title.
 */
export function attachSettings(
  dialog: HTMLDialogElement,
  settings: PageSettings,
  run?: (changed: Live) => void,
  keys?: () => Promise<KeysPanel>,
): SettingsPanel {
  const field = (name: string): HTMLInputElement =>
    find(dialog, `input[name="${name}"]`, HTMLInputElement);
  const list = (name: string): HTMLSelectElement =>
    find(dialog, `select[name="${name}"]`, HTMLSelectElement);
  const loudness = field('loudness');
  const shake = field('shake');
  const readout = field('readout');
  const resolution = list('resolution');
  const quality = list('quality');
  const notKept = find(dialog, '[data-not-kept]', HTMLElement);
  find(dialog, '[data-next-page]', HTMLElement).hidden = run === undefined;
  let opener: HTMLElement | undefined;

  const showPercent = (slider: HTMLInputElement): void => {
    const output = find(dialog, `output[for="${slider.id}"]`, HTMLOutputElement);
    output.value = `${slider.value} %`;
  };
  const change = (changed: Partial<Settings>): void => {
    notKept.hidden = settings.change(changed);
    run?.(changed);
  };
  const listen = (of: HTMLElement, changed: () => Partial<Settings>): void => {
    of.addEventListener('input', () => {
      change(changed());
    });
  };

  listen(loudness, () => {
    showPercent(loudness);
    return { loudness: Number(loudness.value) };
  });
  listen(shake, () => {
    showPercent(shake);
    return { shake: Number(shake.value) };
  });
  listen(resolution, () => ({ resolution: sizeOf(resolution.value) }));
  listen(quality, () => ({ quality: quality.value as Settings['quality'] }));
  listen(readout, () => ({ readout: readout.checked }));
  const binds = find(dialog, 'button[data-keys]', HTMLButtonElement);
  binds.hidden = keys === undefined;
  if (keys) {
    const panel = fetchedOnce(keys);
    binds.addEventListener('click', () => {
      void panel().then((made) => {
        // The settings may have been closed while it was fetched.
        if (dialog.open) made.open(binds);
      });
    });
  }
  find(dialog, '[data-close]', HTMLButtonElement).addEventListener('click', () => {
    dialog.close();
  });
  dialog.addEventListener('close', () => {
    opener?.focus();
  });

  return {
    open: (from) => {
      const now = settings.read();
      loudness.value = String(now.loudness);
      shake.value = String(now.shake);
      showPercent(loudness);
      showPercent(shake);
      resolution.value = valueOf(now.resolution);
      quality.value = now.quality;
      readout.checked = now.readout;
      opener = from;
      dialog.showModal();
    },
    close: () => {
      dialog.close();
    },
    shown: () => dialog.open,
  };
}
