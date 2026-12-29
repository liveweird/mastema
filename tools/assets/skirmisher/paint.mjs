// The skirmisher's colour, height and packed surface maps share one UV atlas.
import sharp from 'sharp';
import { CHEST_SIDES, CHEST_STEPS, RIM_EDGES, rimPoint } from './shoulder.mjs';

const SIZE = 1024;
const GUTTER = 9;
/** Each rectangle owns its gutter, filled by extending the paint at its edge. */
const TILES = {
  skull: { rect: [0, 0, 320, 256], rgb: [72, 75, 58], rough: 0.86, kind: 'skin' },
  skin: { rect: [320, 0, 320, 256], rgb: [71, 74, 59], rough: 0.91, kind: 'skin' },
  muscle: { rect: [640, 0, 384, 256], rgb: [75, 81, 61], rough: 0.89, kind: 'skin' },
  legs: { rect: [0, 256, 320, 256], rgb: [72, 76, 60], rough: 0.92, kind: 'skin' },
  foot: { rect: [320, 256, 256, 256], rgb: [72, 76, 60], rough: 0.92, kind: 'skin' },
  ear: { rect: [576, 256, 192, 256], rgb: [58, 38, 36], rough: 0.8, kind: 'flesh' },
  bone: { rect: [768, 256, 128, 256], rgb: [83, 73, 51], rough: 0.84, kind: 'bone' },
  lip: { rect: [896, 256, 128, 256], rgb: [65, 50, 44], rough: 0.87, kind: 'flesh' },
  leather: { rect: [0, 512, 256, 256], rgb: [38, 27, 22], rough: 0.89, kind: 'leather' },
  rag: { rect: [256, 512, 320, 256], rgb: [42, 33, 30], rough: 0.97, kind: 'cloth' },
  wrap: { rect: [576, 512, 256, 256], rgb: [39, 30, 26], rough: 0.93, kind: 'wrap' },
  socket: { rect: [832, 512, 96, 256], rgb: [13, 10, 9], rough: 0.9, kind: 'flesh' },
  eye: { rect: [928, 512, 96, 256], rgb: [94, 68, 34], rough: 0.55, kind: 'eye' },
  iron: { rect: [0, 768, 320, 256], rgb: [73, 72, 69], rough: 0.79, metal: 0.24, kind: 'iron' },
  edge: {
    rect: [320, 768, 192, 256],
    rgb: [149, 145, 131],
    rough: 0.58,
    metal: 0.26,
    kind: 'iron',
  },
  wood: { rect: [512, 768, 320, 256], rgb: [43, 32, 25], rough: 0.94, kind: 'wood' },
  brass: { rect: [832, 768, 192, 256], rgb: [80, 61, 34], rough: 0.73, metal: 0.22, kind: 'iron' },
};

const clamp = (value, low = 0, high = 1) => Math.min(high, Math.max(low, value));
const curve = (x) => x * x * (3 - 2 * x);
const mix = (a, b, x) => a + (b - a) * x;

/** Maps a UV chart to the interior texel centres, with v growing down the texture. */
export function uv(name, u, v) {
  // Thin skin over the knuckles and the horn tips share existing hide and
  // bone grain. Their vertex colours control the staining in the creases.
  if (name === 'palm') name = 'skin';
  if (name === 'claw' || name === 'talon') name = 'bone';
  if (name === 'foot') v = 0.33 + 0.67 * v;
  if (name === 'toe') {
    name = 'foot';
    v *= 0.33;
  }
  if (!Object.hasOwn(TILES, name)) throw new Error(`No skirmisher texture region '${name}'`);
  const [x, y, width, height] = TILES[name].rect;
  return [
    (x + GUTTER + 0.5 + u * (width - 2 * GUTTER - 1)) / SIZE,
    (y + GUTTER + 0.5 + v * (height - 2 * GUTTER - 1)) / SIZE,
  ];
}

const mod = (x, period) => ((x % period) + period) % period;

/** A lattice of pigments. The horizontal axis repeats around the body. */
function grain(x, y, seed, period) {
  let bits = Math.imul(mod(x, period) + seed * 31, 0x55bb8293) ^ Math.imul(y, 0x1548a3c5);
  bits = Math.imul(bits ^ (bits >>> 16), 0x2c1b3c6d);
  return ((bits ^ (bits >>> 14)) >>> 0) / 0x100000000 - 0.5;
}

function noise(u, v, across, down, seed) {
  const x = u * across;
  const y = v * down;
  const i = Math.floor(x);
  const j = Math.floor(y);
  const fx = curve(x - i);
  const fy = curve(y - j);
  const a = mix(grain(i, j, seed, across), grain(i + 1, j, seed, across), fx);
  const b = mix(grain(i, j + 1, seed, across), grain(i + 1, j + 1, seed, across), fx);
  return mix(a, b, fy);
}

const pulse = (x, width) => curve(clamp(1 - Math.abs(x) / width));
const fraction = (x) => x - Math.floor(x);
const repeat = (x) => Math.abs(fraction(x + 0.5) - 0.5);
const ridge = (x, width) => pulse(repeat(x), width);

/** A few broken, oblique scars with a thin dark crease and a healed pale margin. */
function scar(u, v, x, y, length, slope) {
  const t = u - x;
  const margin = v - y - slope * t;
  const fade = pulse(t, length);
  return (pulse(margin - 0.006, 0.014) - 1.15 * pulse(margin + 0.002, 0.005)) * fade;
}

// The arm chart runs from wrist to shoulder. A long pale ridge borders
// each hollow. The fibres of the deltoid meet in a point above the elbow.
function armRelief(u, v) {
  const fibre = (centre, width) => {
    const gap = u - centre;
    return 0.52 * pulse(gap - width, width) - pulse(gap, width);
  };
  const cap = pulse(v - 0.804, 0.163);
  const fan = (v - 0.692) * 0.47;
  const bend = pulse(v - 0.472, 0.134);
  const cord = pulse(v - 0.322, 0.261);
  const turn = clamp((0.59 - v) / 0.43);
  const sinews = pulse(v - 0.207, 0.155);
  return (
    cap *
      (fibre(0.35 + fan, 0.037) +
        0.75 * fibre(0.294 - fan, 0.041) +
        0.61 * fibre(0.38 + 2.2 * fan, 0.034)) +
    bend * (0.72 * fibre(0.474 + 0.38 * (0.47 - v), 0.041) + 0.49 * fibre(0.185, 0.053)) +
    sinews *
      (0.82 * fibre(0.384 - 0.31 * (v - 0.18), 0.024) +
        0.73 * fibre(0.505 + 0.21 * (v - 0.18), 0.018)) +
    cord *
      (0.85 * fibre(0.354 + 0.082 * turn, 0.04 - 0.017 * turn) +
        0.81 * fibre(0.186 + 0.105 * turn, 0.031) +
        0.68 * fibre(0.637 - 0.084 * turn, 0.034))
  );
}

// The patella lies just above the middle of the leg chart. The paired
// grooves converge there and open out again towards the sides of the shin.
function legRelief(u, v) {
  const front = Math.abs(u - 0.5);
  const rear = Math.min(u, 1 - u);
  const quad = pulse(v - 0.278, 0.187);
  const shin = pulse(v - 0.576, 0.207);
  const calf = pulse(v - 0.621, 0.153);
  const cap = pulse(v - 0.48, 0.074) * pulse(front, 0.095);
  const thighLine = front - (0.046 + (0.43 - v) * (u < 0.5 ? 0.14 : 0.31));
  const shinLine = u - 0.526 - 0.21 * (0.615 - v);
  return (
    0.75 * cap +
    quad * (0.56 * pulse(thighLine + 0.033, 0.037) - pulse(thighLine, 0.026)) +
    shin * (0.82 * pulse(shinLine - 0.028, 0.026) - 0.76 * pulse(shinLine, 0.022)) +
    calf * (0.75 * pulse(rear - 0.078, 0.041) - pulse(rear, 0.05))
  );
}

function flesh(name, u, v, seed, mottling, pores) {
  const broad = noise(u, v, 7, 5, seed);
  const fine = noise(u, v, 53, 45, seed + 2);
  const creases = noise(u, v, 18, 8, seed + 3);
  const front = pulse(u - 0.5, 0.27);
  if (name === 'foot') {
    // Narrow strands fan from the ankle across the four metatarsals.
    // Flatten the grain where the toe charts meet the ball of the foot.
    const strands = Math.cos((u - 0.5) * 16 * Math.PI);
    const tendon = -strands * pulse(u - 0.5, 0.33) * pulse(v - 0.56, 0.23);
    const knuckle = pulse(v - 0.14, 0.12) * Math.cos((u - 0.18) * 2 * Math.PI);
    const grain = clamp(Math.abs(v - 0.33) * 11) * clamp((1 - v) * 6);
    const pad = curve(clamp((0.93 - v) / 0.58));
    return {
      value:
        -6 + 4 * pad + 23 * tendon + 12 * knuckle + grain * (23 * mottling + 18 * broad + 8 * fine),
      height:
        grain * (0.36 * fine + 0.25 * creases + 0.17 * pores) + 1.25 * tendon + 0.72 * knuckle,
      stain: 4 * pad,
      finish: 0.025 * pad,
      occlusion: 0.93,
    };
  }
  const tone = name === 'skull' ? 8 * (0.52 - v) : 14 * (0.57 - v);
  const wrist = name === 'muscle' ? curve(clamp((0.44 - v) / 0.31)) : 0;
  const creased = name === 'lip' || name === 'ear' || name === 'socket';
  let scarred = 0;
  if (name === 'skull') {
    // The full skull wraps from nape to nape. An old cut crosses one brow.
    scarred = scar(u, v, 0.59, 0.265, 0.047, -2.35) + 0.58 * scar(u, v, 0.612, 0.272, 0.031, -2.14);
  } else if (name === 'skin') {
    scarred = scar(u, v, 0.35, 0.44, 0.102, 0.68) + 0.65 * scar(u, v, 0.32, 0.476, 0.079, 0.64);
  }
  const cords = pulse(creases + 0.03 * broad, 0.073) * front;
  const grain = noise(u + 0.026 * broad, v, 28, 4, seed + 17);
  const sinew = name === 'muscle' || name === 'legs' ? grain : 0;
  const relief = name === 'muscle' ? armRelief(u, v) : name === 'legs' ? legRelief(u, v) : 0;
  const chapped = creased ? 0.55 : 1;
  return {
    value:
      chapped *
        (55 * mottling +
          36 * broad +
          10 * fine +
          21 * sinew +
          26 * relief +
          17 * scarred +
          5 * cords +
          3 * pores) +
      tone -
      27 * wrist,
    stain: 3 * broad - 4 * front * pulse(v - 0.8, 0.43),
    height:
      0.65 * fine +
      1.15 * creases +
      0.85 * sinew +
      0.19 * pores +
      0.55 * cords +
      0.9 * scarred +
      1.35 * relief,
    occlusion: (creased ? 0.81 : 0.93) + 0.1 * creases - 0.14 * Math.max(0, -scarred),
    finish: -0.05 * broad + 0.05 * fine,
  };
}

function hide(name, u, v, seed, mottling, pores) {
  const weave = noise(u, v, 68, 96, seed + 4);
  const slope = 0.17 * noise(u, v, 5, 8, seed);
  const isSling = name === 'leather';
  const folds = isSling ? 0 : ridge(v * 7 + slope + 0.17 * Math.sin(u * 6.283), 0.2);
  const welt = isSling ? pulse(Math.min(u, 1 - u), 0.091) : 0;
  const seam = isSling ? pulse(Math.min(u, 1 - u) - 0.079, 0.022) : 0;
  const thread = seam * ridge(v * 22 + 0.03 * slope, 0.26);
  const tears = name === 'rag' ? pulse(1 - v, 0.17) : 0;
  return {
    value: 20 * mottling + 14 * weave + 5 * pores + 13 * welt + 27 * thread - 6 * folds + 9 * tears,
    stain: 2 * mottling + 2 * welt,
    height: 0.65 * weave + 0.9 * welt + 0.72 * thread - 1.1 * folds + 0.17 * pores,
    occlusion: 0.97 - 0.11 * folds - 0.07 * (seam - thread),
    finish: -0.13 * welt + 0.06 * weave + 0.02 * pores,
  };
}

function forge(name, u, v, seed, mottling, pores) {
  const scale = noise(u, v, 21, 19, seed + 3);
  const grind = noise(u + v * 0.23, v, 87, 7, seed + 7);
  const pits = curve(clamp((-scale - 0.13) / 0.26)) * (0.5 + pores);
  const patina = name === 'edge' ? 2 : 12;
  return {
    value: 21 * mottling + 21 * scale + 8 * grind - 23 * pits + 4 * pores,
    stain: 2 * scale + patina * pits,
    height: 0.85 * scale + 0.65 * grind - 1.5 * pits + 0.28 * pores,
    occlusion: 0.98 - 0.14 * pits,
    finish: 0.12 * pits + 0.09 * scale + 0.08 * mottling,
    oxidation: 0.15 * pits,
  };
}

function wood(u, v, seed, mottling, pores) {
  const bend = 0.037 * noise(u, v, 4, 6, seed + 3);
  const fibres = noise(u + bend, v, 67, 5, seed + 12);
  const joints = ridge(u * 5 + bend, 0.031);
  const splinters = pulse(fibres + 0.22, 0.063) * (0.5 + pores);
  return {
    value: 21 * mottling + 21 * fibres - 23 * joints + 7 * splinters + 5 * pores,
    stain: 6 * fibres,
    height: 1.38 * fibres - 1.8 * joints + 0.8 * splinters + 0.28 * pores,
    occlusion: 0.98 - 0.22 * joints,
    finish: 0.05 * fibres,
  };
}

function small(kind, u, v, seed, mottling, pores) {
  if (kind === 'eye') {
    const fleck = noise(u, v, 28, 16, seed);
    return {
      value: 35 * mottling + 20 * fleck + 9 * pores,
      stain: 8 * fleck,
      height: 0.15 * fleck,
      occlusion: 1,
      finish: 0.12 * fleck,
    };
  }
  const growth = noise(u, v, 37, 6, seed + 3);
  return {
    value: 15 * mottling + 17 * growth + 5 * pores + 20 * (0.5 - v),
    stain: 5 * growth,
    height: 0.8 * growth + 0.15 * pores,
    occlusion: 0.99,
    finish: 0.07 * growth,
  };
}

function paintAt(name, kind, u, v, seed) {
  const mottling = noise(u, v, 12, 12, seed);
  const pores = noise(u, v, 100, 103, seed + 6);
  switch (kind) {
    case 'skin':
    case 'flesh':
      return flesh(name, u, v, seed, mottling, pores);
    case 'leather':
    case 'cloth':
    case 'wrap':
      return hide(name, u, v, seed, mottling, pores);
    case 'iron':
      return forge(name, u, v, seed, mottling, pores);
    case 'wood':
      return wood(u, v, seed, mottling, pores);
    default:
      return small(kind, u, v, seed, mottling, pores);
  }
}

const skinSeed = Object.keys(TILES).indexOf('skin') + 1;
function shoulderPaint(u, v, tone) {
  const [row, col] = rimPoint(u * RIM_EDGES);
  const chest = paintAt(
    'skin',
    TILES.skin.kind,
    col / CHEST_SIDES,
    1 - row / CHEST_STEPS,
    skinSeed,
  );
  const fade = curve(clamp((v - 0.85) / 0.15));
  tone.value = mix(tone.value, chest.value, fade);
  tone.stain = mix(tone.stain, chest.stain, fade);
  tone.occlusion = mix(tone.occlusion, chest.occlusion, fade);
  tone.finish = mix(tone.finish, chest.finish, fade);
  tone.height *= 1 - fade;
  return fade;
}

function paintTile(name, tile, seed, colour, normal, arm) {
  const [left, top, width, height] = tile.rect;
  const first = GUTTER;
  const lastX = width - GUTTER - 1;
  const lastY = height - GUTTER - 1;
  const heights = new Float32Array(width * height);
  for (let y = first; y <= lastY; y++) {
    for (let x = first; x <= lastX; x++) {
      const u = (x - first) / (lastX - first);
      const v = (y - first) / (lastY - first);
      const tone = paintAt(name, tile.kind, u, v, seed);
      if (name === 'legs' && v > 0.94) {
        const fade = curve((v - 0.94) / 0.06);
        tone.value = mix(tone.value, -6, fade);
        tone.stain *= 1 - fade;
        tone.height *= 1 - fade;
        tone.occlusion = mix(tone.occlusion, 0.93, fade);
        tone.finish *= 1 - fade;
      }
      const i = 3 * ((top + y) * SIZE + left + x);
      const fade = name === 'muscle' && v > 0.85 ? shoulderPaint(u, v, tone) : 0;
      heights[y * width + x] = tone.height;
      const [r, g, b] = fade ? tile.rgb.map((c, k) => mix(c, TILES.skin.rgb[k], fade)) : tile.rgb;
      colour[i] = Math.round(clamp(r + tone.value + tone.stain, 0, 255));
      colour[i + 1] = Math.round(clamp(g + tone.value - 0.16 * tone.stain, 0, 255));
      colour[i + 2] = Math.round(clamp(b + tone.value - 0.62 * tone.stain, 0, 255));
      arm[i] = Math.round(clamp(tone.occlusion) * 255);
      arm[i + 1] = Math.round(clamp(mix(tile.rough, TILES.skin.rough, fade) + tone.finish) * 255);
      arm[i + 2] = Math.round(clamp((tile.metal ?? 0) - (tone.oxidation ?? 0)) * 255);
    }
  }
  const periodic = ['skin', 'flesh', 'bone', 'wrap'].includes(tile.kind);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const centerX = clamp(x, first, lastX);
      const centerY = clamp(y, first, lastY);
      const center = 3 * ((top + centerY) * SIZE + left + centerX);
      const i = 3 * ((top + y) * SIZE + left + x);
      if (i !== center) {
        colour.copyWithin(i, center, center + 3);
        arm.copyWithin(i, center, center + 3);
      }
      const before = centerX > first ? centerX - 1 : periodic ? lastX - 1 : first;
      const after = centerX < lastX ? centerX + 1 : periodic ? first + 1 : lastX;
      const above = Math.max(first, centerY - 1);
      const below = Math.min(lastY, centerY + 1);
      const dx = (heights[centerY * width + before] - heights[centerY * width + after]) * 0.5;
      // The texture's row index grows down. Tangent-space Y in OpenGL points up.
      const dy = (heights[below * width + centerX] - heights[above * width + centerX]) * 0.5;
      const length = Math.hypot(dx, dy, 1);
      normal[i] = Math.round(127.5 + (127.5 * dx) / length);
      normal[i + 1] = Math.round(127.5 + (127.5 * dy) / length);
      normal[i + 2] = Math.round(127.5 + 127.5 / length);
    }
  }
}

/** Original opaque colour, OpenGL normal and occlusion/roughness/metallic maps. */
export async function paint() {
  const maps = Array.from({ length: 3 }, () => new Uint8Array(SIZE * SIZE * 3));
  Object.entries(TILES).forEach(([name, tile], i) => paintTile(name, tile, i + 1, ...maps));
  const png = (bytes) =>
    sharp(bytes, { raw: { width: SIZE, height: SIZE, channels: 3 } })
      .png()
      .toBuffer();
  const [colour, normal, arm] = await Promise.all(maps.map(png));
  return { colour, normal, arm };
}
