// The sockets set the orientation of the held objects. +Y follows the
// length of the knife. +Z points out of the face of the off-hand buckler.

/** Sections of the blade, from the guard to the tip. Chips interrupt the cutting edge. */
const BLADE = [
  // Height, cutting edge X, spine X, bevel width, half thickness.
  [0.105, -0.07, 0.058, 0.034, 0.024],
  [0.18, -0.106, 0.07, 0.044, 0.029],
  [0.325, -0.114, 0.075, 0.042, 0.026],
  [0.35, -0.09, 0.078, 0.018, 0.025],
  [0.379, -0.118, 0.079, 0.047, 0.025],
  [0.493, -0.122, 0.089, 0.049, 0.024],
  [0.522, -0.103, 0.09, 0.031, 0.023],
  [0.548, -0.122, 0.09, 0.051, 0.023],
  [0.623, -0.104, 0.101, 0.05, 0.021],
  [0.707, -0.067, 0.113, 0.049, 0.017],
  [0.789, -0.008, 0.138, 0.045, 0.014],
  [0.868, 0.082, 0.155, 0.034, 0.01],
  [0.94, 0.175, 0.175, 0, 0],
];

export function knifeOf({ loft, patch }) {
  for (const sign of [-1, 1]) {
    const bevel = ([y, edge, , width, half]) => [edge + width, y, sign * half * 0.93];
    patch(
      'edge',
      BLADE.map((section) => [[section[1], section[0], 0], bevel(section)]),
      { flip: sign < 0, soft: 0.18 },
    );
    patch(
      'iron',
      BLADE.map((section) => {
        const [y, , spine, width, half] = section;
        return [
          bevel(section),
          [spine - width * 0.24, y, sign * half],
          [spine, y, sign * half * 0.61],
        ];
      }),
      { flip: sign < 0, soft: 0.29 },
    );
  }
  patch(
    'iron',
    BLADE.map(([y, , x, , half]) => [
      [x, y, half * 0.61],
      [x, y, -half * 0.61],
    ]),
    { soft: 0.15 },
  );

  // Riveted pommel, leather core and a strip wound around the grip.
  loft('leather', 9, [
    [0, -0.2, 0, 0, 0],
    [0, -0.178, 0, 0.048, 0.046],
    [0, -0.124, 0, 0.04, 0.039],
    [0, -0.032, 0, 0.039, 0.038],
    [0, 0.066, 0, 0.043, 0.041],
    [0, 0.106, 0, 0, 0],
  ]);
  const turns = 2;
  const sectors = 9;
  const strip = (rise, bulge) =>
    Array.from({ length: turns * sectors + 1 }, (_, step) => {
      const along = step / (turns * sectors);
      const angle = (step * (2 * Math.PI)) / sectors;
      const waist = 0.045 - 0.006 * Math.sin(Math.PI * along);
      return [
        (waist + bulge) * Math.sin(angle),
        -0.161 + along * 0.241 + rise,
        (waist * 0.96 + bulge) * Math.cos(angle),
      ];
    });
  patch('wrap', [strip(-0.023, 0), strip(-0.005, 0.003), strip(0.023, 0)]);
  loft(
    'iron',
    9,
    [
      [-0.008, -0.22, 0, 0, 0],
      [-0.008, -0.219, 0, 0.043, 0.036],
      [-0.007, -0.202, 0, 0.069, 0.058],
      [-0.002, -0.174, 0, 0.06, 0.052],
      [0, -0.17, 0, 0.043, 0.039],
    ],
    { soft: 0.28 },
  );
  loft(
    'brass',
    9,
    [
      [0, 0.049, 0, 0.044, 0.041],
      [0, 0.054, 0, 0.059, 0.053],
      [0, 0.071, 0, 0.068, 0.056],
      [0, 0.076, 0, 0.064, 0.055],
    ],
    { soft: 0.31 },
  );
  loft(
    'iron',
    10,
    [
      [-0.004, 0.066, 0, 0.059, 0.05],
      [-0.004, 0.073, 0, 0.098, 0.062],
      [-0.008, 0.09, 0, 0.13, 0.061],
      [-0.009, 0.109, 0, 0.12, 0.05],
      [-0.007, 0.128, 0, 0.071, 0.037],
      [-0.005, 0.131, 0, 0.058, 0.024],
    ],
    { soft: 0.23 },
  );
}

const CENTRE = 0.018;
const OUTWARD = { across: [1, 0, 0], front: [0, -1, 0] };

/** A thin plank core under a hammered rim, with the grip centred on the socket. */
export function bucklerOf({ loft, patch }) {
  const ring = (material, sides, profile, soft = 0.38, x = 0, y = CENTRE) =>
    loft(
      material,
      sides,
      profile.map(([z, radius, depthRadius = radius]) => [x, y, z, radius, depthRadius]),
      { ...OUTWARD, soft },
    );

  const radius = 0.335;
  const boards = (z) =>
    Array.from({ length: 3 }, (_, row) => {
      const v = row - 1;
      return Array.from({ length: 13 }, (_, column) => {
        const a = (column / 12) * Math.PI;
        const x = -radius * Math.cos(a);
        const y = CENTRE + v * radius * Math.sin(a);
        const bow = 0.016 * (1 - (x * x + (y - CENTRE) * (y - CENTRE)) / (radius * radius));
        return [x, y, z + bow];
      });
    });
  patch('wood', boards(0.149));
  patch('wood', boards(0.108), { flip: true });

  const shapeRim = ([x, y, z], _row, sin, cos) => {
    const hammer = 1 + 0.015 * (sin + 2 * cos * sin) * (cos + sin);
    return [x * hammer, CENTRE + (y - CENTRE) * hammer, z + 0.005 * (sin - cos * sin)];
  };
  const rim = (material, profile) =>
    loft(
      material,
      16,
      profile.map(([z, r]) => [0, CENTRE, z, r, r]),
      { ...OUTWARD, soft: 0.29, shape: shapeRim },
    );
  rim('iron', [
    [0.106, 0.304],
    [0.096, 0.323],
    [0.104, 0.35],
    [0.152, 0.354],
  ]);
  rim('edge', [
    [0.152, 0.354],
    [0.168, 0.339],
  ]);
  rim('iron', [
    [0.168, 0.339],
    [0.165, 0.313],
    [0.156, 0.301],
  ]);
  // Raised iron boss. A sharp collar catches just enough light to read at distance.
  ring('iron', 10, [
    [0.157, 0.15],
    [0.177, 0.147],
    [0.188, 0.124],
    [0.222, 0.106],
    [0.257, 0.065],
    [0.263, 0.038],
    [0.265, 0],
  ]);
  ring('edge', 10, [
    [0.177, 0.135],
    [0.187, 0.136],
    [0.195, 0.117],
    [0.19, 0.112],
  ]);

  for (let i = 0; i < 8; i++) {
    const a = (i / 8 + 0.035) * Math.PI * 2;
    const x = 0.322 * Math.cos(a);
    const y = CENTRE + 0.322 * Math.sin(a);
    ring(
      'brass',
      4,
      [
        [0.161, 0.017],
        [0.179, 0.012],
        [0.181, 0],
      ],
      0.26,
      x,
      y,
    );
  }
  loft('leather', 8, [
    [0, -0.157, 0.117, 0.052, 0.014],
    [0, -0.127, 0.094, 0.052, 0.026],
    [0, -0.1, 0.014, 0.041, 0.04],
    [0, -0.08, 0, 0.039, 0.038],
    [0, 0.08, -0.01, 0.038, 0.036],
    [0, 0.105, 0.014, 0.041, 0.038],
    [0, 0.133, 0.093, 0.052, 0.025],
    [0, 0.165, 0.113, 0.051, 0.014],
  ]);
  for (const y of [-0.145, 0.148]) {
    ring(
      'iron',
      6,
      [
        [0.084, 0],
        [0.085, 0.021],
        [0.099, 0.021],
        [0.108, 0.014],
      ],
      0.3,
      0,
      y,
    );
  }
}
