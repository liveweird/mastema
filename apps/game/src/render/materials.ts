import * as pc from 'playcanvas';

/** Deterministic noise, so every run draws the same stone. */
function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function canvasTexture(
  device: pc.GraphicsDevice,
  canvas: HTMLCanvasElement,
  srgb: boolean,
): pc.Texture {
  const texture = new pc.Texture(device, {
    width: canvas.width,
    height: canvas.height,
    format: srgb ? pc.PIXELFORMAT_SRGBA8 : pc.PIXELFORMAT_RGBA8,
    mipmaps: true,
    anisotropy: 8,
    addressU: pc.ADDRESS_REPEAT,
    addressV: pc.ADDRESS_REPEAT,
  });
  texture.setSource(canvas);
  return texture;
}

/** Rough stone with a matching normal map, both generated from one height field. */
export function stoneMaterial(
  device: pc.GraphicsDevice,
  tint: readonly [number, number, number],
  seed: number,
): pc.StandardMaterial {
  const size = 512;
  const random = seededRandom(seed);
  const height = new Float32Array(size * size);
  for (let octave = 3; octave <= 7; octave++) {
    const cells = 2 ** octave;
    const grid = Float32Array.from({ length: cells * cells }, random);
    const at = (x: number, y: number): number => grid[(y % cells) * cells + (x % cells)] ?? 0;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const gx = (x / size) * cells;
        const gy = (y / size) * cells;
        const x0 = Math.floor(gx);
        const y0 = Math.floor(gy);
        const fx = gx - x0;
        const fy = gy - y0;
        const top = at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx;
        const bottom = at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx;
        const index = y * size + x;
        height[index] = (height[index] ?? 0) + (top * (1 - fy) + bottom * fy) / 2 ** (octave - 2);
      }
    }
  }
  const colour = document.createElement('canvas');
  const normal = document.createElement('canvas');
  colour.width = colour.height = normal.width = normal.height = size;
  const colourContext = colour.getContext('2d');
  const normalContext = normal.getContext('2d');
  if (!colourContext || !normalContext) throw new Error('2D canvas is not available');
  const colourData = colourContext.createImageData(size, size);
  const normalData = normalContext.createImageData(size, size);
  const h = (x: number, y: number): number =>
    height[((y + size) % size) * size + ((x + size) % size)] ?? 0;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const shade = 90 + h(x, y) * 110;
      colourData.data.set([shade * tint[0], shade * tint[1], shade * tint[2], 255], i);
      const dx = (h(x - 1, y) - h(x + 1, y)) * 6;
      const dy = (h(x, y - 1) - h(x, y + 1)) * 6;
      const length = Math.hypot(dx, dy, 1);
      normalData.data.set(
        [(dx / length) * 127 + 128, (dy / length) * 127 + 128, (1 / length) * 127 + 128, 255],
        i,
      );
    }
  }
  colourContext.putImageData(colourData, 0, 0);
  normalContext.putImageData(normalData, 0, 0);

  const material = new pc.StandardMaterial();
  material.diffuseMap = canvasTexture(device, colour, true);
  material.normalMap = canvasTexture(device, normal, false);
  material.gloss = 0.35;
  material.useMetalness = true;
  material.metalness = 0;
  material.update();
  return material;
}

/** A surface of one colour, for small things. `metalness` is 0 for wood and near 1 for iron. */
export function plainMaterial(
  colour: pc.Color,
  metalness: number,
  gloss: number,
): pc.StandardMaterial {
  const material = new pc.StandardMaterial();
  material.diffuse = colour;
  material.useMetalness = true;
  material.metalness = metalness;
  material.gloss = gloss;
  material.update();
  return material;
}

export function glowMaterial(colour: pc.Color, intensity: number): pc.StandardMaterial {
  const material = new pc.StandardMaterial();
  material.diffuse = new pc.Color(0, 0, 0);
  material.emissive = colour;
  material.emissiveIntensity = intensity;
  material.update();
  return material;
}
