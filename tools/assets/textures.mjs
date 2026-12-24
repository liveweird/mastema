// Turns the source pictures into the WebP files the game loads.

import sharp from 'sharp';

// One thread, so that two builds cannot differ.
sharp.concurrency(1);

const SIZE = 1024;
const resized = (bytes) => sharp(bytes).resize(SIZE, SIZE, { kernel: 'lanczos3' }).removeAlpha();

/** Stone as it looks in a damp catacomb: darker and greyer than in the sun it was scanned in. */
export function colourMap(bytes, { brightness, saturation }) {
  return resized(bytes)
    .modulate({ brightness, saturation })
    .webp({ quality: 82, effort: 6, smartSubsample: true })
    .toBuffer();
}

/** A normal map keeps its two directions in colour, which ordinary WebP blurs: near lossless. */
export function normalMap(bytes) {
  return resized(bytes).webp({ nearLossless: true, quality: 40, effort: 6 }).toBuffer();
}

/** Occlusion in red, roughness in green, metal in blue, as the source packs them. */
export function armMap(bytes) {
  return resized(bytes).webp({ quality: 86, effort: 6, smartSubsample: true }).toBuffer();
}

/** KayKit's gradient atlas made grim: faded, darker and a little colder. */
export function grimAtlas(bytes) {
  return sharp(bytes)
    .removeAlpha()
    .modulate({ saturation: 0.38 })
    .linear([0.55, 0.56, 0.6], [0, 0, 0])
    .webp({ lossless: true, effort: 6 })
    .toBuffer();
}
