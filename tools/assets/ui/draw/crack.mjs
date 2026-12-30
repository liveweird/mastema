// The crack over a slot that has refused: a star of broken lines, light upon dark.
import { random } from './raster.mjs';

const chance = random(12);
const line = (x, y, a, long) => {
  let d = `M${x} ${y}`;
  for (let i = 0; i < 6; i++) {
    a += (chance() - 0.5) * 0.9;
    x += (Math.cos(a) * long) / 6;
    y += (Math.sin(a) * long) / 6;
    d += `L${x.toFixed(1)} ${y.toFixed(1)}`;
  }
  return d;
};
const star = (colour, width, x, y) => {
  const lines = [0.3, 1.3, 2.2, 3.1, 4, 4.9, 5.7].map(
    (a, i) =>
      `<path d="${line(52, 62, a, 60 + ((i * 17) % 34))}" fill="none" stroke="${colour}" stroke-width="${width}"/>`,
  );
  return `<g transform="translate(${x} ${y})">${lines.join('')}</g>`;
};

export const CRACK = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 160"><g stroke-linejoin="bevel" stroke-linecap="round">${star('#1a0205', 2.6, 1.2, 1.4)}${star('#ffe6dc', 1.5, 0, 0)}</g></svg>`;
