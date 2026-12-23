// Angles and directions from plain arithmetic. Math.sin and Math.cos do not promise the same last
// bits in every JavaScript engine, and a run must replay bit for bit.

const RADIANS_PER_DEGREE = Math.PI / 180;

// The Taylor series. Up to 45 degrees either way they are within 1e-12 of the true values.
function sine(r: number): number {
  const s = r * r;
  return (
    r *
    (1 -
      (s / 6) * (1 - (s / 20) * (1 - (s / 42) * (1 - (s / 72) * (1 - (s / 110) * (1 - s / 156))))))
  );
}

function cosine(r: number): number {
  const s = r * r;
  return (
    1 - (s / 2) * (1 - (s / 12) * (1 - (s / 30) * (1 - (s / 56) * (1 - (s / 90) * (1 - s / 132)))))
  );
}

/** The cosine of an angle in degrees. */
export function cosDegrees(degrees: number): number {
  const quarter = Math.round(degrees / 90);
  const rest = (degrees - quarter * 90) * RADIANS_PER_DEGREE;
  const turns = ((quarter % 4) + 4) % 4;
  const value = turns % 2 === 0 ? cosine(rest) : sine(rest);
  // Adding 0 turns -0 into 0.
  return (turns === 1 || turns === 2 ? -value : value) + 0;
}

/** The sine of an angle in degrees. */
export function sinDegrees(degrees: number): number {
  return cosDegrees(degrees - 90);
}

/**
 * Writes the unit vector along `x`, `z` into `out`. Returns false, and leaves `out` as it was, when
 * there is no direction: both are 0, or one is not a finite number.
 */
export function unitOf(x: number, z: number, out: { x: number; z: number }): boolean {
  // Scaled by the longer part first, so that neither a huge vector nor a tiny one is lost in its
  // square.
  const longest = Math.max(Math.abs(x), Math.abs(z));
  if (!(longest > 0 && longest < Infinity)) return false;
  const byX = x / longest;
  const byZ = z / longest;
  const length = Math.sqrt(byX * byX + byZ * byZ);
  out.x = byX / length;
  out.z = byZ / length;
  return true;
}
