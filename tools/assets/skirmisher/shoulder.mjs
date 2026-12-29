// The mesh and the arm texture follow the same path on the chest grid.
export const CHEST_SIDES = 28;
export const CHEST_STEPS = 25;
export const RIM_EDGES = 32;

export function inArmhole(row, col) {
  const i = Math.min(col, CHEST_SIDES - 1 - col);
  return row >= 13 && row < 21 && i >= 3 && i < 11;
}

// Start halfway up the back edge and walk over the clavicle, down the
// chest and under the arm. Fractional steps sample between mesh vertices.
export function rimPoint(step) {
  if (step <= 4) return [17 + step, 3];
  if (step <= 12) return [21, 3 + step - 4];
  if (step <= 20) return [21 - (step - 12), 11];
  if (step <= 28) return [13, 11 - (step - 20)];
  return [13 + step - 28, 3];
}
