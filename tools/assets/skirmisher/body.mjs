import { foot } from './foot.mjs';
import { grip } from './grip.mjs';
import { CHEST_SIDES, CHEST_STEPS, RIM_EDGES, inArmhole, rimPoint } from './shoulder.mjs';
import { blend } from './mesh.mjs';

const peak = (value, centre, radius) => Math.max(0, 1 - Math.abs(value - centre) / radius);

const back = ([, y]) =>
  blend(y, 'hips', [0.6, 0.083, 'spine'], [0.953, 0.13, 'chest'], [1.32, 0.126, 'head']);

// The outer shoulder and the strap over it follow the arm. Fade that
// motion towards the spine, preserving the neck's share of the bend.
function shoulderWeights(x, y, spine) {
  const arm = Math.max(0, Math.abs(x) - 0.165) * 1.95 * peak(y, 1.203, 0.235);
  if (arm === 0) return spine;
  for (const joint of Object.keys(spine)) spine[joint] *= 1 - arm;
  spine[x < 0 ? 'upperarm.r' : 'upperarm.l'] = arm;
  return spine;
}

// Width and depth at each level, with the amount of relief on the front and back.
// The front relief lifts the ribs and pectorals around a shallow groove at the sternum.
// The back relief lifts the trapezius where it meets the neck.
const torso = [
  // Centre height, centre depth, width, depth, rib relief, rise at the back.
  [0.333, 0, 0, 0, 0, 0],
  [0.38, -0.019, 0.174, 0.118, 0, 0],
  [0.462, -0.013, 0.231, 0.151, 0, 0],
  [0.524, -0.009, 0.216, 0.147, 0, 0],
  [0.591, 0.001, 0.189, 0.132, 0, 0],
  [0.657, 0, 0.168, 0.117, 0.024, 0],
  [0.713, -0.01, 0.174, 0.124, 0.016, 0],
  [0.753, -0.013, 0.186, 0.133, 0.034, 0],
  [0.778, -0.013, 0.195, 0.138, 0.011, 0],
  [0.81, -0.018, 0.203, 0.145, 0.037, 0],
  [0.833, -0.019, 0.216, 0.152, 0.012, 0.005],
  [0.866, -0.025, 0.224, 0.161, 0.039, 0.01],
  [0.896, -0.028, 0.24, 0.172, 0.014, 0.02],
  [0.93, -0.028, 0.247, 0.177, 0.031, 0.032],
  [0.977, -0.024, 0.27, 0.19, 0.053, 0.045],
  [1.029, -0.027, 0.286, 0.195, 0.038, 0.055],
  [1.09, -0.032, 0.293, 0.189, 0.013, 0.074],
  [1.124, -0.039, 0.294, 0.178, 0.015, 0.092],
  [1.145, -0.043, 0.291, 0.178, 0.031, 0.105],
  [1.163, -0.04, 0.284, 0.18, 0.016, 0.113],
  [1.198, -0.033, 0.259, 0.179, 0.023, 0.126],
  [1.254, -0.042, 0.215, 0.171, 0.026, 0.164],
  [1.304, -0.04, 0.171, 0.155, 0.024, 0.142],
  [1.359, 0.022, 0.141, 0.151, 0.014, 0.117],
  [1.414, 0.066, 0.119, 0.127, 0, 0.051],
  [1.474, 0.102, 0, 0, 0, 0],
];

function shoulderRim(rows, left) {
  return Array.from({ length: RIM_EDGES }, (_, i) => {
    const [row, col] = rimPoint(i);
    return rows[row][left ? CHEST_SIDES - col : col];
  });
}

function torsoOf(loft) {
  if (torso.length !== CHEST_STEPS + 1) throw new Error('Chest grid and shoulder paint disagree');
  return loft(
    'skin',
    CHEST_SIDES,
    torso.map(([y, z, width, depth]) => [0, y, z, width, depth]),
    {
      omit: inArmhole,
      mirrorU: true,
      // The rise of the hump mustn't lift the shoulder onto the head joint.
      weights: ([x, y, z], row) => {
        const spine = back([x, Math.min(y, torso[row][0] + Math.max(0, z) * 0.16), z]);
        return shoulderWeights(x, y, spine);
      },
      shape: ([x, y, z], row, sine, cosine) => {
        const [, , width, , relief, rise] = torso[row];
        // The end rings collapse to a point. Relief would split their tips.
        if (width === 0) return [x, y, z];
        const side = Math.abs(sine);
        const front = Math.max(0, cosine);
        const rear = Math.max(0, -cosine);
        // Fan out from a sunken breastbone. The lower edge of the chest
        // folds over the ribs, which narrow towards the waist.
        const pec = peak(y, 0.984, 0.109);
        const ribs = peak(y, 0.833, 0.15);
        const breastbone = Math.min(1, side * 3.4);
        const flank = peak(side, 0.76, 0.38);
        const sternum = peak(side, 0, 0.35);
        const neck = peak(y, 1.257, 0.184);
        const clavicle = peak(y, 1.145, 0.048);
        const slant = side * front * Math.max(0, 0.176 - Math.abs(y - 0.914) * 0.45);
        const notch = 0.012 * sternum * (pec + clavicle);
        const pectoral = relief * breastbone * (0.82 - 0.17 * pec + ribs * (0.87 * flank - 0.39));
        const tendon = peak(side, 0.21 + 0.24 * neck, 0.25) * neck * 0.064;
        const collar = clavicle * (0.014 + 0.034 * side) * breastbone;
        const traps = rise * rear * (1 - 0.53 * side);
        const hollow = 0.024 * peak(y, 0.713, 0.119) * flank;
        const contour = 1 - 0.067 * peak(y, 0.7, 0.15) + 0.062 * ribs * flank * (relief / 0.039);
        // A triangular blade sweeps up and out from the ribs. The groove
        // down the middle separates the two ropes of muscle beside the spine.
        const mantle = peak(y, 1.24, 0.242);
        const ridge = peak(y, 1.198, 0.112);
        const outer = peak(side, 0.77, 0.42);
        const blade = mantle * outer;
        const lat = peak(y, 1.039, 0.256) * peak(side, 0.8, 0.42);
        const loin = peak(y, 0.929, 0.419) * peak(side, 0.235, 0.24);
        const span = rear * side * (0.119 * blade + 0.055 * lat);
        const arch = rear * (0.043 * blade + 0.021 * ridge * outer + 0.025 * lat + 0.021 * loin);
        const crest = rear * (0.021 * blade + 0.014 * ridge * side);
        return [
          x * contour + Math.sign(x) * span,
          y + slant + traps + crest + peak(y, 1.15, 0.166) * front * (0.168 * side - 0.072),
          z + front * (pectoral + tendon + collar - notch - hollow) - 0.46 * rise * rear - arch,
        ];
      },
      soft: ([x, y]) => 0.37 + 0.46 * peak(y, 1.135, 0.294) * Math.min(1, Math.abs(x) / 0.15),
    },
  );
}

export function bodyOf(mesh) {
  const chest = torsoOf(mesh.loft);
  for (const sign of [-1, 1]) {
    const side = sign === 1 ? '.l' : '.r';
    const mirror = ([x, y, z]) => [sign * x, y, z];
    const half = { flip: sign < 0, shape: mirror, weights: back };
    arm(mesh, side, half, shoulderRim(chest, sign === 1));
    leg(mesh, side, half);
  }
  hide(mesh);
}

// The front fold of the armpit carries the pectoral into the upper arm.
// The rear fold sits further back and rises onto the shoulder blade.
const deltoid = [
  [0.267, 1.158, -0.19],
  [0.269, 1.227, -0.199],
  [0.255, 1.292, -0.183],
  [0.252, 1.323, -0.11],
  [0.247, 1.338, -0.033],
  [0.234, 1.323, 0.052],
  [0.214, 1.296, 0.112],
  [0.215, 1.232, 0.137],
  [0.226, 1.174, 0.148],
  [0.228, 1.116, 0.164],
  [0.225, 1.064, 0.127],
  [0.248, 1.019, 0.077],
  [0.262, 0.995, -0.005],
  [0.264, 1.009, -0.071],
  [0.249, 1.036, -0.133],
  [0.251, 1.097, -0.162],
];

// Around the arm, 0 is the point of the elbow, 1/4 the outer ridge and
// 1/2 the inside of the bend. Stop the ridges under the wrist wrap.
function forearmRelief(x, u) {
  if (x <= 0.371 || x >= 0.74) return 0;
  const turn = Math.max(0, Math.min(1, (x - 0.394) / 0.29));
  const line = (centre, width) => peak(u, centre, width);
  const elbow = peak(x, 0.453, 0.067);
  const belly = peak(x, 0.494, 0.123);
  const tendon = peak(x, 0.636, 0.14);
  // A bony point behind the bend, a short hollow only in the crook.
  const hinge =
    elbow *
    (0.028 * peak(Math.min(u, 1 - u), 0, 0.165) +
      0.014 * line(0.17, 0.11) -
      0.01 * line(0.52, 0.082));
  // The brachioradialis starts above the elbow and sweeps across the forearm.
  // Leave a long channel where it meets the flexors on the thumb side.
  const bridge = line(0.241 + 0.136 * turn, 0.109 - 0.049 * turn);
  const flexors = line(0.589 - 0.09 * turn, 0.106 - 0.05 * turn);
  const groove = line(0.354 + 0.082 * turn, 0.059);
  const ulna = line(0.121 + 0.07 * turn, 0.088);
  const wrist = peak(x, 0.681, 0.038) * (0.009 * line(0.125, 0.092) + 0.005 * line(0.56, 0.132));
  return (
    hinge +
    wrist +
    (0.022 * belly + 0.016 * tendon) * bridge +
    (0.014 * belly + 0.012 * tendon) * flexors +
    0.012 * tendon * ulna -
    (0.002 * belly + 0.006 * tendon) * groove
  );
}

function arm({ loft, patch }, side, half, rim) {
  const weights = ([x]) =>
    blend(
      Math.abs(x),
      'chest',
      [0.216, 0.115, 'upperarm' + side],
      [0.455, 0.104, 'lowerarm' + side],
      [0.668, 0.069, 'wrist' + side],
      [0.775, 0.038, 'hand' + side],
    );
  const along = { ...half, weights, across: [0, -1, 0] };
  // Rings run from the clavicle to the palm. The shoulder cap sits high
  // on the outside of the arm. Its front edge slopes down across the biceps.
  const rings = [
    [0.269, 1.159, -0.003, 0.144, 0.144],
    [0.288, 1.145, 0.006, 0.137, 0.13],
    [0.302, 1.132, 0.006, 0.115, 0.11],
    [0.332, 1.113, 0.008, 0.092, 0.092],
    [0.365, 1.103, 0.012, 0.08, 0.082],
    [0.397, 1.101, 0.009, 0.074, 0.076],
    [0.427, 1.103, 0.003, 0.067, 0.067],
    [0.453, 1.106, -0.007, 0.069, 0.065],
    [0.48, 1.108, 0, 0.07, 0.066],
    [0.509, 1.111, 0.006, 0.073, 0.068],
    [0.55, 1.11, 0.009, 0.068, 0.063],
    [0.599, 1.106, 0.006, 0.058, 0.054],
    [0.643, 1.102, 0.002, 0.045, 0.042],
    [0.681, 1.105, -0.001, 0.038, 0.038],
    [0.709, 1.107, 0, 0.042, 0.043],
    [0.731, 1.107, 0, 0.044, 0.048],
  ];
  const armRows = loft('muscle', 16, rings, {
    ...along,
    rim,
    firstRing: deltoid.map(half.shape),
    weights: (p, row) => {
      if (row > 3) return weights(p);
      const share = [0.336, 0.523, 0.681, 0.821][row];
      return { chest: 1 - share, ['upperarm' + side]: share };
    },
    soft: ([x]) => {
      const alongArm = Math.abs(x);
      return (
        0.37 +
        0.51 * peak(alongArm, 0.251, 0.163) +
        0.36 * peak(alongArm, 0.486, 0.277) +
        0.15 * peak(alongArm, 0.656, 0.107)
      );
    },
    shape: ([x, y, z], _row, sine, cosine) => {
      // In the low guard the upper-front quadrant of a bind-pose ring
      // faces the viewer.
      const up = -sine;
      const front = cosine;
      const cap = peak(x, 0.253, 0.108);
      const insertion = peak(x, 0.315, 0.064);
      const outer = peak(up, 0.925, 0.32);
      const inner = peak(front, 0.925, 0.33);
      // A saddle between the front and lateral heads of the deltoid.
      // Carry its pointed insertion past the start of the biceps.
      const lateral = 0.017 * outer + 0.007 * Math.max(0, -front);
      const anterior = 0.016 * inner - 0.017 * Math.max(0, up * front * 2);
      const split = peak(up, 0.708, 0.25) * Math.max(0, front);
      const shoulder = cap * (lateral + anterior) + insertion * (0.019 * outer - 0.011 * inner);
      const biceps =
        peak(x, 0.369, 0.086) * (0.017 * inner + 0.014 * Math.max(0, -front) - 0.009 * split);
      const u = Math.atan2(sine, cosine) / (2 * Math.PI) + 0.5;
      const radius = shoulder + biceps + forearmRelief(x, u);
      return half.shape([
        x + insertion * (0.018 * up - 0.012 * front),
        y + up * radius,
        z + front * radius,
      ]);
    },
  });
  loft(
    'wrap',
    9,
    [
      [0.693, 1.107, 0, 0.035, 0.037],
      [0.698, 1.107, 0, 0.054, 0.056],
      [0.715, 1.107, 0, 0.054, 0.055],
      [0.719, 1.107, 0, 0.056, 0.057],
      [0.742, 1.107, 0, 0.059, 0.062],
      [0.747, 1.107, 0, 0.047, 0.049],
    ],
    { ...along, shape: ([x, y, z]) => half.shape([x + z * 0.105, y, z]) },
  );
  grip({ loft, patch }, side, along, armRows.at(-1));
}

// From the heel to the hip. The calf sits behind the shin and slightly
// outboard. Pull the back of the knee forward to leave room for the bend.
const legProfile = [
  [0.171, 0.085, -0.009, 0.056, 0.068],
  [0.171, 0.101, -0.014, 0.054, 0.059],
  [0.171, 0.117, -0.015, 0.051, 0.055],
  [0.171, 0.145, -0.017, 0.053, 0.056],
  [0.173, 0.167, -0.018, 0.051, 0.055],
  [0.176, 0.187, -0.018, 0.057, 0.062],
  [0.18, 0.207, -0.017, 0.071, 0.073],
  [0.183, 0.229, -0.013, 0.073, 0.075],
  [0.181, 0.249, -0.004, 0.069, 0.069],
  [0.175, 0.269, 0.008, 0.065, 0.065],
  [0.172, 0.289, 0.018, 0.068, 0.069],
  [0.171, 0.306, 0.022, 0.072, 0.074],
  [0.17, 0.324, 0.018, 0.077, 0.084],
  [0.169, 0.346, 0.012, 0.09, 0.096],
  [0.168, 0.373, 0.007, 0.094, 0.106],
  [0.163, 0.409, 0, 0.104, 0.12],
  [0.149, 0.451, -0.009, 0.118, 0.137],
  [0.125, 0.5, -0.012, 0.12, 0.14],
  [0.097, 0.554, -0.006, 0.093, 0.102],
  [0.08, 0.594, 0, 0, 0],
];

function legRelief(y, sine, cosine) {
  const front = Math.max(0, cosine);
  const rear = Math.max(0, -cosine);
  const knee = peak(y, 0.285, 0.046);
  const thigh = peak(y, 0.364, 0.101);
  const shin = peak(y, 0.219, 0.087);
  const calf = peak(y, 0.212, 0.061);
  // The outside head runs higher than the teardrop on the inside. Carry
  // the centre tendon between them onto the triangular face of the patella.
  const quad =
    0.034 * thigh * peak(sine, 0.79, 0.48) + 0.03 * peak(y, 0.33, 0.057) * peak(sine, -0.67, 0.49);
  const cord = peak(sine, (y - 0.318) * 2.45, 0.42);
  const cap = peak(sine, 0, 0.47 + 0.28 * peak(y, 0.294, 0.029));
  const tendon = front * (0.032 * thigh * cord + 0.049 * knee * cap);
  // The two heads of the calf taper at different heights. A hollow
  // between the hamstrings opens into the split between those heads.
  const ham = peak(y, 0.36, 0.13) * peak(Math.abs(sine), 0.67, 0.45);
  const split = peak(sine, 0, 0.44);
  const inner = peak(y, 0.201, 0.054) * peak(sine, -0.47, 0.54);
  const outer = calf * peak(sine, 0.58, 0.56);
  const back =
    rear *
    (0.022 * ham +
      0.031 * inner +
      0.026 * outer -
      0.012 * knee * split +
      0.012 * peak(y, 0.18, 0.043) * split);
  // Sweep from the outside of the knee to the front of the ankle.
  const ridge = peak(sine, (y - 0.173) * 6.8, 0.44);
  const tibia = front * shin * (0.024 * ridge + 0.018 * peak(sine, -0.13, 0.36));
  const side = peak(Math.abs(sine), 0.92, 0.39);
  const joint = 0.01 * peak(y, 0.287, 0.032) * side;
  return quad * (1 - rear) + tendon + back + tibia + joint;
}

function leg({ loft, patch, smoothRing }, side, half) {
  // The front stretches over the kneecap. Start the fold lower behind
  // the knee and ease its ends into the hamstrings and the calf.
  const weights = ([, y, z]) => {
    const rear = Math.max(0, Math.min(1, (0.093 - z) / 0.105));
    const lower = 'lowerleg' + side;
    const upper = 'upperleg' + side;
    const shares = blend(
      y,
      'foot' + side,
      [0.157, 0.053, lower],
      [0.291 - 0.018 * rear, 0.078 - 0.03 * rear, upper],
      [0.538, 0.055, 'hips'],
    );
    if (!shares[lower] || !shares[upper]) return shares;
    const t = shares[upper];
    const thigh = t + rear * t * (1 - t) * (2 * t - 1);
    return { [lower]: 1 - thigh, [upper]: thigh };
  };
  const [ankle] = loft('legs', 16, legProfile, {
    ...half,
    weights,
    soft: ([, y]) => 0.52 + 0.26 * peak(y, 0.298, 0.162),
    shape: ([x, y, z], _row, sine, cosine) => {
      // The ankle bones sit at different heights on either side of the heel.
      const ankleBone = peak(y, sine < 0 ? 0.101 : 0.085, 0.025) * peak(Math.abs(sine), 1, 0.23);
      const achilles = peak(y, 0.107, 0.057) * Math.max(0, -cosine) ** 9;
      const relief = legRelief(y, sine, cosine) + 0.0065 * ankleBone + 0.007 * achilles;
      // The centre of the kneecap drops below its sides. Lift the
      // outer edge of the thigh with the line of the quadriceps.
      const dip = peak(y, 0.289, 0.074) * Math.max(0, cosine) ** 3;
      const sweep = peak(y, 0.342, 0.109) * sine;
      const fold = peak(y, 0.247, 0.047) * Math.max(0, -cosine);
      return half.shape([
        x + sine * relief,
        y + 0.008 * sweep - 0.008 * dip + 0.014 * cosine * peak(y, 0.085, 0.024),
        z + cosine * relief + 0.014 * fold,
      ]);
    },
  });
  // Three overlapping turns of linen leave the ankle bones exposed.
  loft(
    'wrap',
    9,
    [
      [0.171, 0.103, -0.014, 0.049, 0.054],
      [0.171, 0.106, -0.014, 0.069, 0.077],
      [0.171, 0.119, -0.015, 0.065, 0.071],
      [0.171, 0.123, -0.015, 0.071, 0.077],
      [0.171, 0.125, -0.015, 0.065, 0.071],
      [0.171, 0.138, -0.016, 0.064, 0.069],
      [0.171, 0.141, -0.017, 0.072, 0.076],
      [0.171, 0.143, -0.017, 0.064, 0.07],
      [0.173, 0.155, -0.018, 0.065, 0.069],
      [0.173, 0.159, -0.018, 0.071, 0.076],
      [0.173, 0.162, -0.018, 0.046, 0.051],
    ],
    {
      ...half,
      weights,
      shape: ([x, y, z], row, sine, cosine) =>
        half.shape([
          x,
          y + (row < 5 ? 0.005 : row < 8 ? -0.004 : 0.005) * sine + 0.003 * cosine,
          z,
        ]),
    },
  );
  foot({ patch, smoothRing }, side, half, ankle);
}

// A belt, a split skirt of hide, and a continuous baldric up the breast,
// over the shoulder and down the back. The hem follows the nearest thigh.
function hide({ loft, patch }) {
  const skirt = ([x, y]) => {
    const leg = 'upperleg' + (x < 0 ? '.r' : '.l');
    const reach = blend(y, leg, [0.48, 0.085, 'hips'])[leg] ?? 0;
    const share = reach * Math.min(1, Math.abs(x) / 0.142);
    return share === 0
      ? { hips: 1 }
      : share === 1
        ? { [leg]: 1 }
        : { [leg]: share, hips: 1 - share };
  };
  loft(
    'rag',
    24,
    [
      [0, 0.421, 0, 0.319, 0.241],
      [0, 0.47, 0, 0.304, 0.23],
      [0, 0.515, 0, 0.286, 0.187],
      [0, 0.595, 0, 0.203, 0.146],
    ],
    {
      weights: skirt,
      shape: ([x, y, z], i, s, c) => [
        x,
        y -
          (i === 0
            ? 0.045 * Math.pow(c, 6) + 0.047 * Math.pow(s, 6) + 0.017 * Math.sin(s * 26)
            : 0),
        z + (i === 0 ? 0.014 * Math.sin(s * 31) : 0),
      ],
    },
  );
  for (const sign of [-1, 1]) {
    const tails = [0.304, 0.353, 0.197, 0.279, 0.043, 0.206, 0.121, 0.312, 0.264, 0.384, 0.34];
    const rows = [0, 0.37, 0.73, 1].map((t) =>
      tails.map((h, i) => {
        const x = (i - 5) * 0.033 * (0.67 + 0.33 * t);
        return [
          x + 0.023 * (1 - t),
          h + (0.557 - h) * t,
          sign * (0.316 - 0.129 * t - 0.58 * x * x + 0.017 * Math.cos(i * 2.7)),
        ];
      }),
    );
    // Let the central piece hang between the knees as the stance opens.
    for (const flip of [true, false])
      patch('rag', rows, { weights: { hips: 1 }, flip, soft: 0.28 });
  }
  loft(
    'leather',
    16,
    [
      [0, 0.505, 0, 0.261, 0.162],
      [0, 0.518, 0, 0.265, 0.181],
      [0, 0.579, 0, 0.224, 0.165],
      [0, 0.593, 0, 0.217, 0.163],
      [0, 0.603, 0, 0.188, 0.139],
    ],
    { weights: back, shape: ([x, y, z]) => [x, y + 0.131 * x, z] },
  );
  const path = [
    [-0.234, 0.485, 0.127],
    [-0.182, 0.534, 0.168],
    [-0.104, 0.597, 0.153],
    [-0.05, 0.678, 0.134],
    [0.001, 0.766, 0.139],
    [0.047, 0.848, 0.173],
    [0.084, 0.928, 0.201],
    [0.112, 0.997, 0.215],
    [0.138, 1.072, 0.207],
    [0.169, 1.143, 0.211],
    [0.195, 1.208, 0.204],
    [0.212, 1.29, 0.142],
    [0.199, 1.37, -0.028],
    [0.191, 1.371, -0.17],
    [0.174, 1.312, -0.254],
    [0.15, 1.212, -0.293],
    [0.109, 1.084, -0.262],
    [0.063, 1, -0.246],
    [0.014, 0.913, -0.222],
    [-0.052, 0.811, -0.197],
    [-0.111, 0.722, -0.122],
    [-0.161, 0.638, -0.081],
    [-0.205, 0.564, -0.094],
    [-0.252, 0.512, -0.055],
    [-0.261, 0.485, 0.029],
    [-0.234, 0.485, 0.127],
  ];
  const strap = (width, lift) =>
    path.map(([x, y, z], i) => {
      // The inner edge rises over the ridge beside the neck.
      const step = i < 10 ? -0.48 : i === 13 ? -0.79 : i < 15 ? 0 : i < 22 ? -0.46 : 0;
      const out = i < 12 ? 1 : -1;
      return [-1, -0.81, 0.81, 1].map((s) => [
        x + width * s,
        y + step * width * s,
        z + out * (lift + (Math.abs(s) < 1 ? 0.008 : 0) - s * width * x * 2),
      ]);
    });
  const face = strap(0.041, 0.009),
    under = strap(0.04, -0.017);
  const tie = ([x, y, z]) => shoulderWeights(x, y, y > 1.17 ? { chest: 1 } : back([x, y, z]));
  patch('leather', face, { weights: tie });
  patch('leather', under, { weights: tie, flip: true });
  for (const i of [0, 3])
    patch(
      'wrap',
      face.map((r, j) => [r[i], under[j][i]]),
      { weights: tie, flip: i === 3 },
    );
  // The brass frame is raised above the strap's sloping surface.
  const rail = (u, v, w, h) =>
    loft(
      'brass',
      6,
      [
        [u, v - h, 0, 0, 0],
        [u, v - h, 0, w, 0.009],
        [u, v + h, 0, w, 0.009],
        [u, v + h, 0, 0, 0],
      ],
      {
        weights: back,
        shape: ([x, y, z]) => [
          0.068 + x + 0.43 * y,
          0.895 + y - 0.43 * x,
          0.224 + z + 0.256 * y - 0.23 * x,
        ],
      },
    );
  for (const s of [-1, 1]) {
    rail(s * 0.044, 0, 0.007, 0.062);
    rail(0, s * 0.055, 0.045, 0.007);
  }
  rail(0, 0.026, 0.004, 0.034);
}
