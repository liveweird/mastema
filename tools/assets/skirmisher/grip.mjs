// The two hand sockets run towards +Z in the rig’s bind pose. Work in the same
// half of the body as the arm, then reflect the knife hand across X.
// Centres measured in the original skin's inverse binds. The shield strap
// slopes down 0.01 across its 0.16 grip. The knife has a wider, wrapped hilt.
const AXIS = 0.88313;
const HANDLE_Y = 1.04926;
const RAD = Math.PI / 180;

export function grip({ loft, patch }, side, along, wrist) {
  const knife = side === '.r';
  const centre = knife ? -0.041 : 0;
  const height = knife ? HANDLE_Y : HANDLE_Y - 0.005;
  const radius = knife ? 0.05 : 0.039;
  const back = height + radius;
  const held = { ['handslot' + side]: 1 };
  const flex = (hand, slot) => ({
    ['wrist' + side]: 1 - (hand + slot),
    ['hand' + side]: hand,
    ['handslot' + side]: slot,
  });
  // The slot rolls within the hand during parries and throws. Spread the
  // twist across the palm, keeping the pads and nails locked to the handle.
  const knuckles = { ['hand' + side]: 0.09, ['handslot' + side]: 0.91 };
  const motion = knife
    ? [flex(0.12, 0.19), flex(0.15, 0.36), flex(0.09, 0.6), knuckles, knuckles]
    : [flex(0.12, 0.16), flex(0.12, 0.31), flex(0.17, 0.48), knuckles, knuckles];

  // Continue the last ring of the forearm under the wrap. Flatten the
  // palm against the handle and fan the metacarpals out from the wrist.
  loft(
    'palm',
    16,
    [
      [0.77, 1.109, centre * 0.16, 0.047, 0.059],
      [0.819, back + 0.015, centre * 0.49, 0.042, 0.077],
      [0.875, back + 0.025, centre * 0.85, 0.031, 0.093],
      [0.919, back + 0.017, centre, 0.032, 0.095],
      [0.94, back, centre, 0, 0],
    ],
    {
      ...along,
      weights: (point, row) => (row === 0 ? along.weights(point) : motion[row - 1]),
      firstRing: wrist.slice(0, -1),
      soft: 0.68,
      shape: ([x, y, z], row, sin, cos) => {
        if (row === 5) return along.shape([x, y, z]);
        const dorsal = Math.max(0, -sin);
        const ridge = Math.cos(4 * Math.asin(cos)) ** 2;
        const relief = ((0.017 * ridge - 0.007) * dorsal * row) / 4;
        return along.shape([x - (0.018 * cos * cos * row) / 4, y + relief - 0.008 * cos * cos, z]);
      },
    },
  );

  // Each finger has its own reach and pad width. The little finger
  // falls farther back, leaving the pommel clear.
  for (const [offset, width, reach] of [
    [-0.068, 0.0215, 207],
    [-0.025, 0.024, 220],
    [0.022, 0.025, 231],
    [0.068, 0.023, 209],
  ]) {
    const z = centre + offset * (knife ? 1 : 0.92);
    const lift = knife ? 0 : -(0.01 / 0.16) * z;
    const r = radius + width;
    const bend = (degrees, distance, size, drift = 0) => [
      degrees,
      distance,
      z + drift,
      size * width,
    ];
    digit(
      [
        bend(4, r, 0),
        bend(26, r + 0.003, 1.14),
        bend(61, r + 0.002, 0.95),
        bend(98, r + 0.003, 1.08),
        bend(139, r + 0.001, 0.91, -0.002),
        bend(reach - 41, r + 0.002, 0.97, -0.004),
        bend(reach - 11, r - 0.001, 0.75, -0.006),
        bend(reach + 4, r - 0.008, 0, -0.006),
      ],
      height + lift,
      1,
    );
  }
  // Oppose the thumb across the first two curled fingers.
  const r = radius + 0.031;
  digit(
    [
      [-32, r - 0.016, centre + 0.025, 0],
      [-49, r, centre + 0.042, 0.037],
      [-76, r + 0.005, centre + 0.06, 0.036],
      [-104, r + 0.005, centre + 0.068, 0.031],
      [-129, r + 0.026, centre + 0.057, 0.031],
      [-149, r + 0.038, centre + 0.032, 0.026],
      [-166, r + 0.037, centre + 0.009, 0.021],
      [-178, r + 0.027, centre - 0.005, 0],
    ],
    height,
    -1,
  );

  // Sweep a hexagonal cross section around the grip. Each row gives the
  // angle from the back of the hand, radius, position along the grip and
  // thickness of the pad. The thumb curls in the opposite direction.
  function digit(path, y, sign) {
    const point = (angle, distance, z) =>
      along.shape([
        AXIS + Math.sin(angle * RAD) * distance,
        y + Math.cos(angle * RAD) * distance,
        z,
      ]);
    const options = { weights: held, flip: sign === 1 ? along.flip : !along.flip, loop: true };
    const rings = path.map(([angle, distance, z, size]) =>
      Array.from({ length: 7 }, (_, i) => {
        const a = ((i % 6) / 6 - 0.5) * Math.PI * 2;
        return point(angle, distance + size * Math.cos(a), z + size * Math.sin(a));
      }),
    );
    patch('palm', rings, { ...options, soft: 0.78 });
    // A raised horn plate tapers over the pad. The tip hooks inward and
    // the thumb nail turns across the index finger.
    const [angle, distance, z, size] = path[6];
    const claw = (a, lift, width) =>
      [
        [0, -0.55],
        [-1, 0],
        [0, 0.54],
        [1, 0],
        [0, -0.55],
      ].map(([across, up]) =>
        point(
          angle + sign * a,
          distance + size * (lift + up * width),
          z + across * width * size + (sign === -1 ? -0.00087 * a : 0),
        ),
      );
    patch(
      'claw',
      [claw(-23, 0.62, 0), claw(-9, 0.87, 0.93), claw(9, 0.92, 0.68), claw(32, -0.46, 0)],
      { ...options, soft: 0.52 },
    );
  }
}
