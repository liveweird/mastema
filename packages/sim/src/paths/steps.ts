// The steps from a cell of the grid to the eight about it.

/** Along x and along z. Bit `n` of a link stands for step `n`. */
export const ACROSS = [-1, 0, 1, -1, 1, -1, 0, 1] as const;
export const DOWN = [-1, -1, -1, 0, 0, 1, 1, 1] as const;

/** The steps along x or z that go forward, and the two across that do. */
export const STRAIGHT_STEPS = [4, 6] as const;
export const SLANTS = [
  { step: 7, one: 4, other: 6 },
  { step: 5, one: 3, other: 6 },
] as const;
export const FORWARD = [4, 5, 6, 7] as const;

/** The step that goes back. */
export const back = (step: number): number => 7 - step;
