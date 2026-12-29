import { blend } from './mesh.mjs';

// Each section goes from the underside of the heel around the inside of the
// foot, across the instep and back under the sole. Carry the ankle's 16 edges
// through the turn. The four raised points on top lead into the toe joints.
export function foot({ patch, smoothRing }, side, half, ankle) {
  const point = (x, y, z) => half.shape([0.171 + x, y, z]);
  const loop = (points) => [...points, points[0]];
  const skin = {
    loop: true,
    flip: !half.flip,
    soft: 0.7,
    weights: ([, , z]) => blend(z, 'foot' + side, [0.109, 0.044, 'toes' + side]),
  };
  // Move the sole forward faster than the top of the foot around the heel.
  // Lift the arch on the big toe side, leaving the outer edge nearly flat.
  function section(width, bottom, top, heel, instep, arch, ridge) {
    return loop(
      Array.from({ length: 16 }, (_, i) => {
        const angle = ((i - 8) * Math.PI) / 8;
        const lateral = Math.sin(angle);
        const up = (1 + Math.cos(angle)) / 2;
        const inner = Math.max(0, -lateral);
        const lift = arch * inner * (1 - up);
        const tendon = i % 2 === 1 ? ridge * up ** 2 : 0;
        return point(
          width * lateral + 0.3 * lift,
          bottom + (top - bottom) * up + lift + tendon,
          heel + (instep - heel) * up,
        );
      }),
    );
  }
  // Alternate a valley between digits with a long knuckle over each pad.
  // The ball tapers back towards the little toe, on both top and bottom.
  const ball = [
    [0.011, 0.014, 0.135],
    [-0.014, 0.011, 0.139],
    [-0.041, 0.014, 0.137],
    [-0.07, 0.012, 0.137],
    [-0.098, 0.036, 0.132],
    [-0.07, 0.071, 0.135],
    [-0.041, 0.06, 0.13],
    [-0.014, 0.072, 0.138],
    [0.011, 0.058, 0.128],
    [0.035, 0.066, 0.132],
    [0.057, 0.051, 0.123],
    [0.076, 0.057, 0.119],
    [0.095, 0.033, 0.113],
    [0.076, 0.012, 0.121],
    [0.057, 0.014, 0.127],
    [0.035, 0.012, 0.134],
  ].map(([x, y, z]) => point(x, y, z));
  smoothRing(ankle);
  smoothRing(ball);
  patch(
    'foot',
    [
      ankle,
      section(0.059, 0.04, 0.09, -0.084, 0.069, 0.003, 0.002),
      section(0.06, 0.014, 0.081, -0.059, 0.086, 0.014, 0.007),
      section(0.067, 0.02, 0.072, 0.011, 0.098, 0.025, 0.012),
      section(0.085, 0.013, 0.063, 0.081, 0.108, 0.006, 0.015),
      loop(ball),
    ],
    skin,
  );

  // The three vertical edges between the toes belong to both neighbours.
  // At each outer edge a single point replaces the two sides of the web.
  const toes = [
    // Root vertices, centre at the tip, reach, pad radius.
    [[4, 5, 6, 2, 3], -0.081, 0.211, 0.026],
    [[6, 7, 8, 0, 1, 2], -0.022, 0.214, 0.023],
    [[8, 9, 10, 14, 15, 0], 0.034, 0.2, 0.021],
    [[10, 11, 12, 13, 14], 0.085, 0.181, 0.018],
  ];
  for (const [i, [root, x, reach, size]] of toes.entries()) {
    const start = ball[root[1]];
    const base = Math.abs(start[0]) - 0.171;
    const axis = (t) => base + (x - base) * t;
    const outline = [
      [-0.93, 0.6],
      [0, 1],
      [0.93, 0.6],
      [0.92, -0.63],
      [0, -1],
      [-0.92, -0.63],
    ];
    if (i === 0) {
      outline[0] = [-1, 0.13];
      outline.pop();
    } else if (i === 3) {
      outline.splice(2, 2, [1, 0.13]);
    }
    function pad(t, radius, bottom, height) {
      const z = start[2] + t * (reach - start[2]);
      return loop(
        outline.map(([across, up]) =>
          point(axis(t) + across * size * radius, bottom + (1 + up) * size * height, z),
        ),
      );
    }
    patch(
      'toe',
      [
        loop(root.map((index) => ball[index])),
        pad(0.29, 0.84, 0.017, 0.96),
        pad(0.56, 0.96, 0.012, 1.11),
        pad(0.86, 0.75, 0.013, 0.81),
        pad(1, 0, 0.024, 0),
      ],
      skin,
    );

    // Seat the dark root inside the last knuckle. The ridge over the nail
    // flattens and curves down into a narrow, slightly inward-facing point.
    function nail(t, height, radius) {
      const z = reach + t * size;
      const centre = x - size * 0.14 * t;
      return loop(
        [
          [0, 0.68],
          [1, 0],
          [0, -0.64],
          [-1, 0],
        ].map(([across, up]) =>
          point(centre + across * size * radius, 0.012 + size * (height + up * radius), z),
        ),
      );
    }
    patch(
      'talon',
      [
        nail(-1.22, 1.28, 0),
        nail(-0.72, 1.6, 0.6),
        nail(0.09, 1.46, 0.54),
        nail(0.69, 0.98, 0.32),
        nail(0.99, 0.025, 0),
      ],
      { ...skin, soft: 0.49 },
    );
  }
}
