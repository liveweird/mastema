// The pictures that the HUD puts on by name, of those in assets/ui/: a picture that is not drawn yet
// is not here, and comes in by `make assets` alone. No DOM, so that tests run it in Node.
/// <reference types="vite/client" />

const UI = '../../../../assets/ui/';

/** Where each is served, by its path from here. Each of these goes into the build. */
const SERVED = import.meta.glob<string>(
  ['../../../../assets/ui/icon/**/*.{svg,webp}', '../../../../assets/ui/sign/mouse-*.svg'],
  {
    eager: true,
    import: 'default',
    query: '?url',
  },
);

const BY_NAME: ReadonlyMap<string, string> = new Map(
  Object.entries(SERVED).map(([path, url]) => [path.slice(UI.length, path.lastIndexOf('.')), url]),
);

/** The address of a picture by its path under `ui/` without its ending, as `icon/skill/cleave`. */
export const pictureOf = (name: string): string | undefined => BY_NAME.get(name);

/** The signs that stand for the buttons of a mouse, by what is printed for them (`labelOf`). */
const SIGNS: ReadonlyMap<string, string> = new Map([
  ['LMB', 'sign/mouse-left'],
  ['MMB', 'sign/mouse-middle'],
  ['RMB', 'sign/mouse-right'],
]);

/** The picture of the sign for a key, or `null` for one that is written. */
export const signOf = (label: string): string | null => SIGNS.get(label) ?? null;
