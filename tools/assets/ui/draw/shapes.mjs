// Plain outlines in a box of 64, shared by the pictures of "Ossuary".
export const turn = (deg, x, y, shapes, scale = 1) =>
  `<g transform="translate(${x} ${y}) rotate(${deg}) scale(${scale})">${shapes}</g>`;
export const path = (d, more = '') => `<path d="${d}" ${more}/>`;
/** A blade that points up, its guard at 0,0. */
export const blade = (long = 34, wide = 4) =>
  path(`M${-wide} 0V${-long + 7}L0 ${-long}L${wide} ${-long + 7}V0Z`);
export const hilt = (wide = 11) =>
  `<rect x="${-wide}" y="0" width="${wide * 2}" height="5" rx="1.2"/><rect x="-2.5" y="4" width="5" height="11"/><circle cx="0" cy="17" r="4.2"/>`;
export const fuller = (long = 34) => path(`M-.8 -2V${-long + 10}H.8V-2Z`);
/** The Warrior's shield: a coffin. Its middle is at 0,0. */
export const coffin = (k = 1) =>
  path(`M${-11 * k} ${-26 * k}H${11 * k}L${19 * k} ${-12 * k}L${9.5 * k} ${27 * k}H${-9.5 * k}L${-19 * k} ${-12 * k}Z`);
export const crescent = (r, from, to, thick, cx = 32, cy = 32) => {
  const p = (a, q) => `${(cx + q * Math.cos((a * Math.PI) / 180)).toFixed(2)} ${(cy + q * Math.sin((a * Math.PI) / 180)).toFixed(2)}`;
  const steps = 18;
  const outer = [];
  const inner = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const a = from + (to - from) * t;
    outer.push(p(a, r));
    inner.unshift(p(a, r - thick * Math.sin(Math.PI * Math.min(1, t * 1.02)) ** 0.8));
  }
  return path(`M${[...outer, ...inner].join('L')}Z`);
};
export const femur = (long = 40, w = 3.4, knob = 5) => {
  const y = long / 2;
  return `<rect x="${-w}" y="${-y}" width="${w * 2}" height="${long}"/><circle cx="${-w * 1.05}" cy="${-y}" r="${knob}"/><circle cx="${w * 1.25}" cy="${-y - 1}" r="${knob * 0.86}"/><circle cx="${-w * 1.1}" cy="${y}" r="${knob * 0.9}"/><circle cx="${w * 1.1}" cy="${y}" r="${knob}"/>`;
};
