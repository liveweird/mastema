// Chance for what is only drawn: the same numbers always give the same answer. The simulation has its
// own generator, and nothing drawn may take a number from it.

/** A number from 0 to below 1 that three whole numbers stand for. */
export function chance(a: number, b: number, c: number): number {
  let bits =
    Math.imul(a + 1, 0x9e37_79b1) ^ Math.imul(b + 1, 0x85eb_ca77) ^ Math.imul(c + 1, 0xc2b2_ae3d);
  bits = Math.imul(bits ^ (bits >>> 15), 0x2c1b_3c6d);
  bits = Math.imul(bits ^ (bits >>> 12), 0x297a_2d39);
  return ((bits ^ (bits >>> 15)) >>> 0) / 0x1_0000_0000;
}
