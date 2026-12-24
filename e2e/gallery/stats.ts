// The numbers of a picture of the gallery, and the page that shows them all. No browser here, so
// that a unit test can hold them.

/** The pixels of a picture: red, green and blue of each, row by row. */
export interface Picture {
  readonly data: Uint8Array;
  readonly width: number;
  readonly height: number;
}

/** A place of a shot on the picture, as shares of its width and height from its top left corner. */
export interface Spot {
  readonly name: string;
  readonly x: number;
  readonly y: number;
}

export interface PlaceStats {
  readonly name: string;
  /** From 0 to 255; `null` for a place outside the picture. */
  readonly brightness: number | null;
  /** In degrees, red at 0; `null` for grey, for black and outside the picture. */
  readonly hue: number | null;
}

export interface Stats {
  /** The share of pixels darker than 6 of 255. */
  readonly dark: number;
  /** The share of pixels brighter than 128 of 255. */
  readonly bright: number;
  /** The mean saturation, from 0 to 1, of the pixels that are not darker than 6. */
  readonly saturation: number;
  readonly places: readonly PlaceStats[];
}

export interface GalleryShot extends Stats {
  readonly name: string;
  readonly room: string;
  readonly seed: number;
  readonly tick: number;
  readonly off: readonly string[];
}

/** The checklist's bounds (docs/milestones/m2.md, slice 10). */
const DARK = 6;
const BRIGHT = 128;
/** The side of the square that a place is read from, in pixels. */
const SIDE = 8;

const brightnessOf = (red: number, green: number, blue: number): number =>
  0.2126 * red + 0.7152 * green + 0.0722 * blue;

const saturationOf = (red: number, green: number, blue: number): number => {
  const most = Math.max(red, green, blue);
  return most === 0 ? 0 : (most - Math.min(red, green, blue)) / most;
};

/** The hue in degrees, or `null` where there is no colour to speak of. */
function hueOf(red: number, green: number, blue: number): number | null {
  const most = Math.max(red, green, blue);
  const span = most - Math.min(red, green, blue);
  if (span < 1 || brightnessOf(red, green, blue) < DARK) return null;
  const sixth =
    most === red
      ? ((green - blue) / span + 6) % 6
      : most === green
        ? (blue - red) / span + 2
        : (red - green) / span + 4;
  return Math.round(sixth * 60) % 360;
}

const round = (value: number, digits: number): number => Number(value.toFixed(digits));

function placeStats({ data, width, height }: Picture, { name, x, y }: Spot): PlaceStats {
  if (!(x >= 0 && x <= 1 && y >= 0 && y <= 1)) return { name, brightness: null, hue: null };
  const from = (share: number, size: number): number =>
    Math.min(size - 1, Math.max(0, Math.round(share * size - SIDE / 2)));
  const left = from(x, width);
  const top = from(y, height);
  const sum = [0, 0, 0];
  let count = 0;
  for (let row = top; row < Math.min(height, top + SIDE); row++) {
    for (let column = left; column < Math.min(width, left + SIDE); column++) {
      const at = (row * width + column) * 3;
      for (let i = 0; i < 3; i++) sum[i] = (sum[i] ?? 0) + (data[at + i] ?? 0);
      count++;
    }
  }
  const [red = 0, green = 0, blue = 0] = sum.map((total) => total / count);
  return {
    name,
    brightness: round(brightnessOf(red, green, blue), 1),
    hue: hueOf(red, green, blue),
  };
}

export function statsOf(picture: Picture, places: readonly Spot[]): Stats {
  const { data, width, height } = picture;
  const pixels = width * height;
  let dark = 0;
  let bright = 0;
  let saturation = 0;
  for (let at = 0; at < pixels * 3; at += 3) {
    const red = data[at] ?? 0;
    const green = data[at + 1] ?? 0;
    const blue = data[at + 2] ?? 0;
    const brightness = brightnessOf(red, green, blue);
    // A hair below, for the weights do not add up to 1 in binary fractions.
    if (brightness < DARK - 1e-9) dark++;
    else saturation += saturationOf(red, green, blue);
    if (brightness > BRIGHT + 1e-9) bright++;
  }
  return {
    dark: round(dark / pixels, 4),
    bright: round(bright / pixels, 4),
    saturation: dark === pixels ? 0 : round(saturation / (pixels - dark), 4),
    places: places.map((spot) => placeStats(picture, spot)),
  };
}

const escaped = (text: string): string =>
  text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

const percent = (share: number): string => `${(share * 100).toFixed(1)} %`;

function sectionOf(shot: GalleryShot): string {
  const { name, room, seed, tick, off, dark, bright, saturation, places } = shot;
  const rows = places.map(
    ({ name: place, brightness, hue }) =>
      `<tr><td>${escaped(place)}</td><td>${brightness === null ? '-' : String(brightness)}</td>` +
      `<td>${hue === null ? '-' : `${String(hue)}°`}</td></tr>`,
  );
  const left = off.length > 0 ? `, off: ${off.join(', ')}` : '';
  return `<section>
<h2>${escaped(name)}</h2>
<p>Room ${escaped(room)}, seed ${String(seed)}, tick ${String(tick)}${escaped(left)}. Open it with <code>?shot=${escaped(name)}</code>.</p>
<img src="${escaped(name)}.png" alt="The shot ${escaped(name)}">
<p>Darker than 6: ${percent(dark)}. Brighter than 128: ${percent(bright)}. Mean saturation of what is not darker than 6: ${saturation.toFixed(2)}.</p>
<table>
<tr><th>Place</th><th>Brightness</th><th>Hue</th></tr>
${rows.join('\n')}
</table>
</section>`;
}

export function pageOf(shots: readonly GalleryShot[]): string {
  return `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<title>Mastema gallery</title>
<style>
body { margin: 2rem auto; max-width: 1280px; background: #141210; color: #cbbd9f; font-family: Georgia, serif; }
img { width: 100%; background: #000; }
table { border-collapse: collapse; }
td, th { padding: 0.1rem 1rem 0.1rem 0; text-align: left; }
</style>
<h1>Mastema gallery</h1>
${shots.map(sectionOf).join('\n')}
</html>
`;
}
