// The parts that the pictures share: outlines as SVG, and panes cut to them.

export const path = (d) => `<path d="${d}"/>`;
export const circle = (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r}"/>`;
/** A pane of glass. `tone`: how much light comes through. `lead`: how wide the lead round it is. */
export const pane = (of, shapes, tone, lead) => ({
  of,
  shapes: shapes.startsWith('<') ? shapes : path(shapes),
  tone,
  lead,
});
const moved = (transform, panes) =>
  panes.map((p) => ({ ...p, shapes: `<g transform="${transform}">${p.shapes}</g>` }));
/** The same panes turned, moved to x, y and scaled. */
export const at = (deg, x, y, scale, panes) =>
  moved(`translate(${x} ${y}) rotate(${deg}) scale(${scale})`, panes);
/** The same panes seen in a mirror, in a picture so wide. */
export const mirrored = (wide, panes) => moved(`translate(${wide} 0) scale(-1 1)`, panes);

/** The panes of an icon, from the bottom up. Its seed is its own, so it never changes with others. */
export const icon = (seed, ...panes) => ({ seed, panes });

/** A point at so many degrees from the right, clockwise. */
export const polar = (cx, cy, r, deg, digits = 2) => {
  const a = (deg * Math.PI) / 180;
  return `${(cx + r * Math.cos(a)).toFixed(digits)} ${(cy + r * Math.sin(a)).toFixed(digits)}`;
};
/** A piece of a ring round cx, cy. A radius may be a function of the angle. */
export const arc = (r0, r1, a0, a1, cx = 32, cy = 32) => {
  const steps = Math.max(2, Math.ceil(Math.abs(a1 - a0) / 8));
  const side = (r, from, to) =>
    Array.from({ length: steps + 1 }, (_, i) => {
      const a = from + ((to - from) * i) / steps;
      return polar(cx, cy, typeof r === 'function' ? r(a) : r, a);
    });
  return `M${[...side(r1, a0, a1), ...side(r0, a1, a0)].join('L')}Z`;
};
/** A whole ring of `n` panes. */
export const ring = (r0, r1, n, of, cx, cy) =>
  Array.from({ length: n }, (_, i) => {
    const shape = arc(r0, r1, (i * 360) / n - 90, ((i + 1) * 360) / n - 90, cx, cy);
    return pane(of[i % of.length], shape, 1 + ((i * 5) % 7) / 24);
  });
/** Splinters of light that fly off a blow. */
export const burst = (cx, cy, r0, r1, angles, colours) =>
  angles.map((a, i) => {
    const [from, tip, to] = [
      polar(cx, cy, r0, a - 13, 1),
      polar(cx, cy, r1, a, 1),
      polar(cx, cy, r0, a + 13, 1),
    ];
    return pane(colours[i % colours.length], `M${from}L${tip}L${to}Z`, 1.2);
  });

/** A band along a smooth line, for smoke, snakes and feathers. `through`: 'x y width, x y width'. */
export const ribbon = (through) => {
  const points = through.split(', ').map((point) => point.split(' ').map(Number));
  const at = (i) => points[Math.min(points.length - 1, Math.max(0, i))];
  const line = [];
  for (let i = 0; i < points.length - 1; i++)
    for (let k = i ? 1 : 0; k <= 6; k++) {
      const t = k / 6;
      const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
      line.push(
        b.map(
          (v, n) =>
            v +
            ((c[n] - a[n]) * t +
              (2 * a[n] - 5 * v + 4 * c[n] - d[n]) * t ** 2 +
              (3 * v - a[n] - 3 * c[n] + d[n]) * t ** 3) /
              2,
        ),
      );
    }
  const side = (sign) =>
    line.map(([x, y, w], i) => {
      const [p, q] = [line[Math.max(0, i - 1)], line[Math.min(line.length - 1, i + 1)]];
      const far = (sign * w) / 2 / Math.hypot(q[0] - p[0], q[1] - p[1]);
      return `${(x + (q[1] - p[1]) * far).toFixed(1)} ${(y - (q[0] - p[0]) * far).toFixed(1)}`;
    });
  return `M${[...side(1), ...side(-1).reverse()].join('L')}Z`;
};

/** A sword that points up, its guard at 0,0. */
export const sword = (long = 36) => [
  pane('white', `M-5 0V${-long + 8}L0 ${-long}V0Z`, 1.25),
  pane('pale', `M0 0V${-long}L5 ${-long + 8}V0Z`, 0.95),
  pane('gold', 'M-12 0H12V6.5H-12Z', 1.15),
  pane('ruby', 'M-3.5 6.5H3.5V15.5H-3.5Z', 1.2),
  pane('gold', circle(0, 18.5, 4.6), 1.2),
];
/** The Warrior's shield, its middle at 0,0. */
export const shield = (a = 'ruby', b = 'wine') => [
  pane(a, 'M0 -26H11L19 -12L15.2 4H0Z', 1.1),
  pane(b, 'M0 -26H-11L-19 -12L-15.2 4H0Z', 1.3),
  pane(b, 'M0 4H15.2L9.5 27H0Z', 1.3),
  pane(a, 'M0 4H-15.2L-9.5 27H0Z', 1.1),
];
/** The Rogue's dagger, broad and short. It points up, its guard at 0,0. */
export const dagger = (long = 34) => [
  pane('white', `M-5.5 0L-7 ${-long * 0.45}L0 ${-long}V0Z`, 1.25),
  pane('pale', `M0 0V${-long}L7 ${-long * 0.45}L5.5 0Z`, 0.95),
  pane('violet', 'M-3.5 5H3.5V17H-3.5Z', 1.7),
  pane('gold', 'M-12 -3L-9 5H9L12 -3L5 0H-5Z', 1.15),
  pane('gold', circle(0, 19, 4.4), 1.2),
];
/** The Warrior's axe. It stands upright, its edge to the right, its head at 0,0. */
export const axe = (haft = 43) => [
  pane('earth', 'M-4 -17H4V-9H-4Z', 1.5),
  pane('earth', `M-4 9H4L5.5 ${haft}H-4Z`, 1.5),
  pane('steel', 'M-8 -10H11L13 9H-8Z', 1.1),
  pane('white', 'M11 -10C18 -11 24 -14 29 -18C34 -5 33 13 25 26C22 17 18 11 13 9Z', 1.2),
];
