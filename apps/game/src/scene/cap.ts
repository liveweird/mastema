// The cap of a mushroom: a dome with a rim, and gills under it. No engine here.

/** A shape as lists of numbers: three for each point, and how strongly it glows there, from 0 to 1. */
export interface CapGeometry {
  readonly positions: number[];
  readonly normals: number[];
  readonly glows: number[];
  readonly indices: number[];
}

const AROUND = 20;

/**
 * The outline from the stalk under the cap to its top: how far out, how high, and how strongly it
 * glows. The light sits in the gills and shines through the rim, and the top stays dim, or the cap
 * would look like a flat disc from above.
 */
const OUTLINE = [
  { out: 0.12, up: 0.02, glow: 0.7 },
  { out: 0.46, up: -0.16, glow: 1 },
  { out: 0.5, up: -0.1, glow: 1 },
  { out: 0.485, up: 0.02, glow: 0.6 },
  { out: 0.42, up: 0.17, glow: 0.3 },
  { out: 0.31, up: 0.31, glow: 0.16 },
  { out: 0.16, up: 0.43, glow: 0.1 },
  { out: 0, up: 0.47, glow: 0.08 },
] as const;

/** How many of the rings lie under the cap. */
const UNDER = 2;

/** A cap that is 1 m wide, about its middle. */
export function capGeometry(): CapGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const glows: number[] = [];
  const indices: number[] = [];
  for (const [ring, { out, up, glow }] of OUTLINE.entries()) {
    // Square to the outline, away from the inside.
    const before = OUTLINE[Math.max(0, ring - 1)] ?? OUTLINE[0];
    const after = OUTLINE[ring + 1] ?? { out: -before.out, up: before.up };
    const length = Math.hypot(after.out - before.out, after.up - before.up);
    const outwards = (after.up - before.up) / length;
    const upwards = (before.out - after.out) / length;
    for (let i = 0; i <= AROUND; i++) {
      const angle = (2 * Math.PI * i) / AROUND;
      // The rim is not quite round.
      const wave = ring < UNDER + 2 ? 1 + 0.04 * Math.sin(3 * angle) : 1;
      positions.push(out * wave * Math.cos(angle), up, out * wave * Math.sin(angle));
      normals.push(outwards * Math.cos(angle), upwards, outwards * Math.sin(angle));
      glows.push(glow);
    }
  }
  const row = AROUND + 1;
  for (let ring = 0; ring < OUTLINE.length - 1; ring++) {
    for (let i = 0; i < AROUND; i++) {
      const a = ring * row + i;
      indices.push(a, a + row, a + 1, a + 1, a + row, a + row + 1);
    }
  }
  return { positions, normals, glows, indices };
}
