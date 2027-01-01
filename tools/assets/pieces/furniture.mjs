// What stands on the floor of a catacomb: sarcophagi, the brazier, the bier, a reliquary, a flask,
// the phials, the flask of oil and the axe.

import { limb, skeleton } from './bones.mjs';
import { Mesh, place, random } from './mesh.mjs';
import { block } from './masonry.mjs';
import { ALL_FACES, ellipsoid, extrude, lathe, stone, tube } from './shapes.mjs';

/**
 * A stone whose longer side may run along z. It is built along x and turned, so that it lies along
 * the courses of its texture.
 */
export function slab(mesh, next, min, max, options = {}) {
  const size = [0, 1, 2].map((axis) => max[axis] - min[axis]);
  // Nobody sees the underside.
  options = { faces: ['+x', '-x', '+y', '+z', '-z'], ...options };
  const coarse = (length) => Math.max(1, Math.round(length / 0.6));
  const long = Math.max(size[0], size[2]);
  const short = Math.min(size[0], size[2]);
  options = { cells: [coarse(long), coarse(size[1]), coarse(short)], ...options };
  if (size[0] >= size[2]) {
    block(mesh, min, max, next, options);
    return;
  }
  const middle = [0, 1, 2].map((axis) => (min[axis] + max[axis]) / 2);
  const half = [size[2] / 2, size[1] / 2, size[0] / 2];
  block(mesh, middle.map((v, i) => v - half[i]), middle.map((v, i) => v + half[i]), next, {
    ...options,
    turn: { y: 90 },
  });
}

/** Stones of one long body, cut across z at `joints`. */
function row(mesh, next, x, y, joints, options) {
  for (let i = 0; i + 1 < joints.length; i++) {
    slab(mesh, next, [x[0], y[0], joints[i] + 0.003], [x[1], y[1], joints[i + 1] - 0.003], options);
  }
}

/** The coffin: a plinth, carved sides with pilasters and a cross at each end. It has no lid. */
function coffin(mesh, next) {
  for (const x of [[-0.5, 0], [0, 0.5]]) {
    // On the floor, so with its underside: the model reaches it.
    row(mesh, next, x, [0, 0.13], [-1.1, 0.04 + x[0] * 0.5, 1.1], { chip: 0.03, faces: ALL_FACES });
  }
  for (const side of [-1, 1]) {
    const wall = (from, to) => [Math.min(side * from, side * to), Math.max(side * from, side * to)];
    // The panel, then its frame.
    row(mesh, next, wall(0.3, 0.405), [0.12, 0.74], [-1.02, 0.1 * side, 1.02], { chip: 0.015 });
    row(mesh, next, wall(0.38, 0.45), [0.12, 0.22], [-1.04, 0, 1.04], { chip: 0.015 });
    row(mesh, next, wall(0.38, 0.45), [0.64, 0.74], [-1.04, -0.2, 1.04], { chip: 0.015 });
    for (const z of [-0.98, -0.34, 0.34, 0.98]) {
      slab(mesh, next, [wall(0.39, 0.47)[0], 0.2, z - 0.065], [wall(0.39, 0.47)[1], 0.66, z + 0.065]);
    }
    const end = (from, to) => [Math.min(side * from, side * to), Math.max(side * from, side * to)];
    const [near, far] = end(0.95, 1.05);
    slab(mesh, next, [-0.405, 0.12, near], [0.405, 0.74, far]);
    const [out0, out1] = end(1.03, 1.08);
    slab(mesh, next, [-0.055, 0.2, out0], [0.055, 0.67, out1], { bevel: 0.015, chip: 0.01 });
    slab(mesh, next, [-0.19, 0.46, out0], [0.19, 0.56, out1], { bevel: 0.015, chip: 0.01 });
  }
  stone(mesh, 'blocks', { min: [-0.3, 0.12, -0.96], max: [0.3, 0.2, 0.96], bevel: 0.002, cells: [1, 1, 1], uv: () => ({ u: 0.03, v: 0.43, su: 0.4, sv: 0.2 }) });
}

/** The lid, lying flat with its underside at y = 0, `wide` by `long`, with a raised cross. */
function lid(next, wide, long) {
  const mesh = new Mesh();
  const [x, z] = [wide / 2, long / 2];
  for (const side of [[-x, 0], [0, x]]) {
    row(mesh, next, side, [0, 0.1], [-z, -z / 3 + 0.05, z / 3 + 0.02, z], { chip: 0.03 });
  }
  slab(mesh, next, [-0.07, 0.09, -z * 0.72], [0.07, 0.135, z * 0.76], { bevel: 0.018 });
  slab(mesh, next, [-0.25, 0.092, -z * 0.5], [0.25, 0.14, -z * 0.36], { bevel: 0.018 });
  return mesh;
}

const sarcophagus = (seed, askew) => (mesh) => {
  const next = random(seed);
  coffin(mesh, next);
  if (askew) {
    skeleton(mesh, next, 0.2, true);
    place(mesh, lid(next, 0.86, 2.0), { y: 4.5 }, [0, 0.74, 0.1]);
  } else {
    place(mesh, lid(next, 0.98, 2.18), {}, [0, 0.74, 0]);
  }
};

/** The likeness of a dead knight, carved in stone, on his back with his head towards -z. */
function effigy(mesh, next, y) {
  const carved = (middle, radii, segments = 10, rings = 6) => {
    ellipsoid(mesh, 'dressed', middle, radii, segments, rings);
  };
  // The cushion under his head.
  slab(mesh, next, [-0.2, y - 0.02, -0.92], [0.2, y + 0.07, -0.66], { bevel: 0.035, chip: 0.01, material: 'dressed', even: true });
  carved([0, y + 0.13, -0.76], [0.085, 0.1, 0.115]);
  carved([0, y + 0.06, -0.36], [0.215, 0.13, 0.32]);
  carved([0, y + 0.05, 0.02], [0.18, 0.105, 0.26]);
  for (const side of [-1, 1]) {
    carved([side * 0.2, y + 0.075, -0.5], [0.075, 0.075, 0.09]);
    tube(mesh, 'dressed', [
      [side * 0.22, y + 0.07, -0.5],
      [side * 0.24, y + 0.075, -0.24],
      [side * 0.05, y + 0.18, -0.2],
    ], [0.055, 0.05, 0.035], 7);
    tube(mesh, 'dressed', [
      [side * 0.09, y + 0.05, 0.08],
      [side * 0.085, y + 0.075, 0.42],
      [side * 0.08, y + 0.05, 0.76],
    ], [0.095, 0.07, 0.05], 8);
    carved([side * 0.085, y + 0.09, 0.82], [0.045, 0.085, 0.05], 8, 5);
  }
  // His sword lies on him, with its hilt under his hands.
  slab(mesh, next, [-0.028, y + 0.13, -0.16], [0.028, y + 0.17, 0.62], { bevel: 0.01, chip: 0, material: 'dressed', even: true });
  slab(mesh, next, [-0.13, y + 0.15, -0.11], [0.13, y + 0.19, -0.065], { bevel: 0.01, chip: 0, material: 'dressed', even: true });
}

/** The tomb of someone who mattered: a coffin closed by one stone, and his likeness on it. */
function tomb(mesh) {
  const next = random(127);
  coffin(mesh, next);
  slab(mesh, next, [-0.49, 0.74, -1.09], [0.49, 0.85, 1.09], {
    bevel: 0.03,
    chip: 0.03,
    material: 'dressed',
    even: true,
  });
  effigy(mesh, next, 0.85);
}

/** The same tomb, robbed: the head end of its lid is gone, and he looks out. */
function tombOpen(mesh) {
  const next = random(139);
  coffin(mesh, next);
  skeleton(mesh, next, 0.2, true);
  const lid = new Mesh();
  slab(lid, next, [-0.46, 0, -0.62], [0.46, 0.105, 0.62], {
    bevel: 0.03,
    chip: 0.1,
    material: 'dressed',
    even: true,
  });
  slab(lid, next, [-0.055, 0.09, -0.6], [0.055, 0.14, 0.58], {
    bevel: 0.015,
    chip: 0.03,
    material: 'dressed',
    even: true,
  });
  place(mesh, lid, { y: -4 }, [0, 0.74, 0.42]);
}

/** An iron bowl of coals on three legs, on a stone. The flame is the game's to draw. */
function brazier(mesh) {
  const next = random(131);
  block(mesh, [-0.25, 0, -0.25], [0.25, 0.14, 0.25], next, { cells: [2, 1, 2] });
  for (let i = 0; i < 3; i++) {
    const angle = (i / 3) * 2 * Math.PI + 0.4;
    const at = (radius, y) => [radius * Math.cos(angle), y, radius * Math.sin(angle)];
    const path = [at(0.23, 0.13), at(0.21, 0.19), at(0.13, 0.36), at(0.1, 0.55), at(0.16, 0.72), at(0.3, 0.85)];
    tube(mesh, 'iron', path, [0.028, 0.024, 0.022, 0.022, 0.022, 0.02], 7);
    ellipsoid(mesh, 'iron', at(0.235, 0.145), [0.045, 0.02, 0.045], 7, 4);
  }
  lathe(mesh, 'iron', [[0.105, 0.52], [0.125, 0.54], [0.125, 0.57], [0.105, 0.59]], 16);
  const bowl = [
    [0, 0.76],
    [0.16, 0.775],
    [0.28, 0.84],
    [0.36, 0.95],
    [0.385, 1.04],
    [0.4, 1.05],
    [0.4, 1.09],
    [0.36, 1.09],
    [0.345, 1.02],
    [0.3, 0.945],
    [0.2, 0.875],
    [0, 0.85],
  ];
  lathe(mesh, 'iron', bowl, 18);
  for (let i = 0; i < 12; i++) {
    const angle = (i / 12) * 2 * Math.PI;
    ellipsoid(mesh, 'iron', [0.388 * Math.cos(angle), 1.015, 0.388 * Math.sin(angle)], [0.014, 0.014, 0.014], 6, 4);
  }
  for (let i = 0; i < 34; i++) {
    const out = Math.sqrt(next()) * 0.27;
    const angle = next() * 2 * Math.PI;
    const size = 0.05 + next() * 0.055;
    const y = 0.9 + out * 0.2 + next() * 0.05 * (1 - out * 2);
    const at = [out * Math.cos(angle), y, out * Math.sin(angle)];
    const radii = [size * (0.45 + next() * 0.35), size * (0.3 + next() * 0.25), size * 0.5];
    ellipsoid(mesh, 'coal', at, radii, 5, 3);
  }
}

/**
 * A square grate of iron bars on a hearthstone, full of coals. Its box is what shades the floor under
 * the flame. So it is as square as its box, and low, and that shade falls on the hearthstone.
 */
function fireBasket(mesh) {
  const next = random(157);
  slab(mesh, next, [-0.29, -0.03, -0.29], [0.29, 0.07, 0.29], { bevel: 0.03, chip: 0.05, material: 'worn' });
  const [half, low, high] = [0.18, 0.13, 0.36];
  const bar = (min, max) => {
    stone(mesh, 'iron', { min, max, bevel: 0.004, cells: [1, 1, 1] });
  };
  for (const x of [-half, half]) {
    for (const z of [-half, half]) {
      const lean = (next() - 0.5) * 0.02;
      tube(mesh, 'iron', [[x, 0.05, z], [x, 0.2, z], [x + lean, high + 0.03, z + lean]], [0.017, 0.015, 0.012], 5);
    }
  }
  for (const y of [low, 0.24, high - 0.02]) {
    for (const side of [-half, half]) {
      bar([-half, y - 0.011, side - 0.008], [half, y + 0.011, side + 0.008]);
      bar([side - 0.008, y - 0.011, -half], [side + 0.008, y + 0.011, half]);
    }
  }
  for (let i = 1; i < 6; i++) {
    const at = -half + (i / 6) * 2 * half + (next() - 0.5) * 0.012;
    for (const side of [-half, half]) {
      tube(mesh, 'iron', [[at, low, side], [at, 0.24, side], [at, high - 0.02, side]], 0.007, 4);
      tube(mesh, 'iron', [[side, low, at], [side, 0.24, at], [side, high - 0.02, at]], 0.007, 4);
    }
  }
  bar([-half, low - 0.012, -half], [half, low, half]);
  for (let i = 0; i < 46; i++) {
    const size = 0.05 + next() * 0.045;
    const within = () => (next() * 2 - 1) * (half - size * 0.7);
    const radii = [size * (0.6 + next() * 0.4), size * (0.4 + next() * 0.3), size * 0.65];
    ellipsoid(mesh, 'coal', [within(), 0.16 + next() * 0.17, within()], radii, 5, 3);
  }
}

/** A plank or post. */
function timber(mesh, next, min, max) {
  const u = next() * 2;
  stone(mesh, 'wood', {
    min,
    max,
    bevel: 0.012,
    rough: 0.006,
    chip: 0.02,
    seed: Math.floor(next() * 1e6),
    cells: [0, 1, 2].map((axis) => Math.max(1, Math.round((max[axis] - min[axis]) / 0.7))),
    uv: () => ({ u, v: u, su: 1, sv: 1 }),
  });
}

/** A wooden bier with iron bands, and whoever was left on it. */
function bier(mesh) {
  const next = random(149);
  for (const x of [-0.42, 0.42]) {
    for (const z of [-0.98, 0.98]) {
      // A little into the floor: its chipped foot stays within 5 cm of its box.
      timber(mesh, next, [x - 0.055, -0.01, z - 0.055], [x + 0.055, 0.72, z + 0.055]);
      stone(mesh, 'iron', { min: [x - 0.063, 0.57, z - 0.063], max: [x + 0.063, 0.63, z + 0.063], bevel: 0.006 });
    }
    timber(mesh, next, [x - 0.045, 0.56, -1.09], [x + 0.045, 0.66, 1.09]);
    timber(mesh, next, [x - 0.03, 0.22, -0.95], [x + 0.03, 0.28, 0.95]);
  }
  for (const z of [-0.98, 0.98]) timber(mesh, next, [-0.47, 0.56, z - 0.04], [0.47, 0.65, z + 0.04]);
  for (let i = 0; i < 5; i++) {
    const x = -0.45 + i * 0.182;
    const drop = next() * 0.012;
    timber(mesh, next, [x, 0.655 - drop, -1.05 + next() * 0.07], [x + 0.166, 0.705 - drop, 1.05 - next() * 0.07]);
  }
  skeleton(mesh, next, 0.7);
}

/**
 * Charred logs laid crosswise, a few planks on them, and what is left of the one who burns there. Its
 * boxes are what shades the floor under the flames, so it is low, and narrower the higher it gets.
 */
function pyreBed(mesh) {
  const next = random(163);
  const log = (from, to, thick) => {
    const middle = [0, 1, 2].map((i) => (from[i] + to[i]) / 2 + (i === 1 ? 0 : (next() - 0.5) * 0.04));
    tube(mesh, 'coal', [from, middle, to], [thick, thick * 1.05, thick * 0.9], 9);
  };
  for (const x of [-0.38, 0, 0.37]) log([x, 0.1, -1.02 - next() * 0.06], [x, 0.1, 1.08], 0.1);
  for (const z of [-0.74, -0.38, 0.0, 0.36, 0.7]) {
    const lean = (next() - 0.5) * 0.12;
    log([-0.36, 0.26, z - lean], [0.36, 0.26, z + lean], 0.075);
  }
  for (let i = 0; i < 4; i++) {
    const x = -0.35 + i * 0.178;
    timber(mesh, next, [x, 0.335, -0.86 + next() * 0.12], [x + 0.158, 0.37, 0.7 + next() * 0.1]);
  }
  skeleton(mesh, next, 0.37, true);
  for (const side of [-1, 1]) {
    limb(mesh, [side * 0.1, 0.41, 0.02], [side * 0.15, 0.4, 0.4], 0.02);
    limb(mesh, [side * 0.2, 0.41, -0.54], [side * 0.27, 0.4, -0.24], 0.016);
  }
}

/**
 * The casket of a saint's bones on a stone step: a little house of pale silver under a gabled roof,
 * with gilt along its edges, dark arches in its walls and a cross on its ridge. It is the treasure
 * of a side room, seen there by a torch alone, so it is paler than the floor and the stone about it.
 * The pale and the gilt are two places in the atlas of the props.
 */
function reliquary(mesh) {
  const next = random(167);
  const silver = [0.062, 0.38];
  const gilt = [0.938, 0.62];
  const plate = (colour, shape) => {
    const part = new Mesh();
    shape(part);
    for (const made of part.parts.values()) {
      mesh.add(
        'props',
        made.positions,
        made.normals,
        made.positions.map(() => colour),
        made.indices,
      );
    }
  };
  const box = (colour, min, max) => {
    plate(colour, (part) => stone(part, 'props', { min, max, bevel: 0.008, cells: [1, 1, 1] }));
  };
  slab(mesh, next, [-0.38, -0.01, -0.26], [0.38, 0.16, 0.26], {
    bevel: 0.025,
    chip: 0.02,
    material: 'dressed',
    even: true,
  });
  for (const x of [-0.27, 0.27]) {
    for (const z of [-0.12, 0.12]) box(gilt, [x - 0.04, 0.15, z - 0.04], [x + 0.04, 0.22, z + 0.04]);
  }
  box(gilt, [-0.325, 0.21, -0.175], [0.325, 0.245, 0.175]);
  box(silver, [-0.3, 0.24, -0.15], [0.3, 0.46, 0.15]);
  box(gilt, [-0.33, 0.455, -0.18], [0.33, 0.49, 0.18]);
  // Three arches in each long wall, and one in each end.
  const arch = [
    [-0.055, 0],
    [0.055, 0],
    [0.055, 0.09],
    [0, 0.15],
    [-0.055, 0.09],
  ];
  for (const x of [-0.18, 0, 0.18]) {
    for (const z of [-0.156, 0.144]) {
      const niche = arch.map(([u, v]) => [x + u, 0.27 + v]);
      extrude(mesh, 'coal', niche, z, z + 0.012);
    }
  }
  // The roof is built across x and turned, so that its ridge runs along x.
  const gable = [
    [-0.17, 0],
    [0.17, 0],
    [0, 0.17],
  ];
  plate(silver, (part) => {
    const roof = new Mesh();
    extrude(roof, 'props', gable, -0.315, 0.315);
    place(part, roof, { y: 90 }, [0, 0.485, 0]);
  });
  // Ribs up both slopes to the ridge, the ridge itself and a knob at each end of it.
  plate(gilt, (part) => {
    for (const x of [-0.31, -0.105, 0.105, 0.31]) {
      for (const side of [-1, 1]) {
        tube(part, 'props', [[x, 0.49, side * 0.172], [x, 0.66, 0]], 0.014, 5);
      }
    }
    tube(part, 'props', [[-0.33, 0.66, 0], [0.33, 0.66, 0]], 0.022, 6);
    for (const x of [-0.33, 0.33]) ellipsoid(part, 'props', [x, 0.675, 0], [0.036, 0.042, 0.036], 8, 5);
  });
  box(gilt, [-0.024, 0.65, -0.018], [0.024, 0.86, 0.018]);
  box(gilt, [-0.085, 0.755, -0.018], [0.085, 0.8, 0.018]);
}

/**
 * A healing potion on the floor: a round flask of red glass with a short neck, a lip and a cork,
 * about 0.4 m high. It is red and round where a reliquary is pale and square, so that nobody
 * takes it for treasure.
 */
function flask(mesh) {
  const glass = [
    [0, 0],
    [0.085, 0],
    [0.132, 0.04],
    [0.15, 0.105],
    [0.132, 0.172],
    [0.082, 0.22],
    [0.045, 0.244],
    [0.043, 0.302],
    [0.062, 0.31],
    [0.062, 0.33],
    [0, 0.33],
  ];
  // The atlas of the props has no plain red: the glass has a material of its own.
  lathe(mesh, 'flask-glass', glass, 16);
  // The cork.
  lathe(mesh, 'wood', [[0.038, 0.328], [0.048, 0.378], [0.034, 0.388], [0, 0.388]], 10);
}

/**
 * A flask of oil on the floor: a squat jug of dark clay with a wide belly, a short neck, a handle
 * and a plug, about 0.3 m high. It is broad and dull where the potion is round and red and an elixir
 * slim.
 */
function oilFlask(mesh) {
  const clay = [
    [0, 0],
    [0.12, 0],
    [0.165, 0.035],
    [0.17, 0.11],
    [0.135, 0.17],
    [0.06, 0.205],
    [0.05, 0.25],
    [0.072, 0.262],
    [0.072, 0.282],
    [0, 0.282],
  ];
  lathe(mesh, 'oil-clay', clay, 14);
  // From under the lip down to the belly.
  const handle = [
    [0.04, 0.24, 0],
    [0.135, 0.25, 0],
    [0.19, 0.2, 0],
    [0.15, 0.13, 0],
  ];
  tube(mesh, 'oil-clay', handle, [0.022, 0.022, 0.022, 0.022], 6);
  // The plug.
  lathe(mesh, 'wood', [[0.042, 0.28], [0.052, 0.315], [0.036, 0.325], [0, 0.325]], 9);
}

/**
 * How the axe lies to the camera: its haft falling to the floor at the lower right and its edge to
 * the left, so that the two make the outline of an axe. Flat, for a face that stands upright is
 * seen from above as a dark edge.
 */
const AXE_LIES = { x: 90, z: -12, y: 5 };

/**
 * An axe on the floor: a bearded head lying flat on a low chopping block and a thick haft of pale ash
 * running from it to the floor, about 1 m from end to end. The head is dark steel with a pale ground
 * edge, so that close beside a torch it keeps a form. A curved edge on a long haft is what neither
 * the flask, a phial nor a reliquary has.
 */
function axe(mesh) {
  lathe(mesh, 'wood', [[0, 0], [0.14, 0], [0.122, 0.17], [0, 0.17]], 9);
  const made = new Mesh();
  // Built about the eye, where the haft goes through the head: along x up the haft, along y to the
  // edge. The head is drawn larger than the haft would bear: it has to show from above.
  const big = (outline) => outline.map(([along, edge]) => [along * 1.4, edge * 1.4]);
  // Where the dark cheek ends and the ground edge begins, from the beard to the toe.
  const ground = [
    [0.13, 0.145],
    [0.075, 0.172],
    [0, 0.182],
    [-0.065, 0.168],
    [-0.105, 0.14],
  ];
  // Counter-clockwise: the poll behind the eye, the narrow neck and the flare to the edge.
  const cheek = [
    [-0.05, -0.095],
    [0.05, -0.095],
    [0.045, 0.04],
    [0.065, 0.095],
    ...ground,
    [-0.055, 0.085],
    [-0.045, 0.03],
  ];
  const edge = [
    [0.2, 0.185],
    [0.125, 0.25],
    [0.015, 0.278],
    [-0.085, 0.255],
    [-0.165, 0.185],
    ...ground.toReversed(),
  ];
  const collar = [
    [-0.058, -0.05],
    [0.058, -0.05],
    [0.058, 0.04],
    [-0.058, 0.04],
  ];
  extrude(made, 'dark-steel', big(cheek), -0.028, 0.028);
  extrude(made, 'steel', big(edge), -0.022, 0.022);
  extrude(made, 'dark-steel', big(collar), -0.048, 0.048);
  // It pokes out past the head, bows a little and ends in a knob.
  const haft = [
    [-0.13, 0, 0],
    [0.1, 0, 0],
    [0.37, -0.024, 0],
    [0.64, -0.024, 0],
    [0.76, 0.004, 0],
    [0.82, 0.02, 0],
  ];
  tube(made, 'ash', haft, [0.039, 0.044, 0.038, 0.038, 0.048, 0.055], 8);
  place(mesh, made, AXE_LIES, [-0.1, 0.22, -0.04]);
}

/**
 * An elixir on the floor: a slim phial with straight sides, a narrow neck, a lip and a cork, about
 * 0.42 m high and 0.16 m wide. All elixirs have this one shape, so that none is taken for the
 * round flask, and each a glass of its own.
 */
const phial = (material) => (mesh) => {
  const glass = [
    [0, 0],
    [0.066, 0],
    [0.08, 0.018],
    [0.08, 0.235],
    [0.066, 0.268],
    [0.03, 0.298],
    [0.03, 0.352],
    [0.05, 0.36],
    [0.05, 0.378],
    [0, 0.378],
  ];
  lathe(mesh, material, glass, 16);
  // The cork.
  lathe(mesh, 'wood', [[0.028, 0.376], [0.036, 0.41], [0.026, 0.42], [0, 0.42]], 10);
};

export const FURNITURE = [
  { id: 'sarcophagus-a', build: sarcophagus(111, false) },
  { id: 'sarcophagus-b', build: sarcophagus(113, true) },
  { id: 'tomb', build: tomb },
  { id: 'tomb-open', build: tombOpen },
  { id: 'brazier', build: brazier },
  { id: 'fire-basket', build: fireBasket },
  { id: 'pyre-bed', build: pyreBed },
  { id: 'bier', build: bier },
  { id: 'reliquary', build: reliquary },
  { id: 'flask', build: flask },
  { id: 'phial-swiftness', build: phial('phial-green') },
  { id: 'phial-owls-eyes', build: phial('phial-amber') },
  { id: 'phial-stoneskin', build: phial('phial-slate') },
  { id: 'axe', build: axe },
  { id: 'oil-flask', build: oilFlask },
];
