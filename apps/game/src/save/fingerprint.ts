// What a run was made from, as one number: content that has changed since gives another.
import type { Setup } from '@mastema/sim';

// FNV-1a, over bytes.
const OFFSET = 0x811c9dc5;
const PRIME = 0x01000193;

/** A whole number of 32 bits that stands for the JSON of a setup. */
export function fingerprintOf(setup: Setup): number {
  const json = JSON.stringify(setup);
  let hash = OFFSET;
  for (let i = 0; i < json.length; i++) {
    const code = json.charCodeAt(i);
    hash = Math.imul(hash ^ (code & 0xff), PRIME);
    hash = Math.imul(hash ^ (code >>> 8), PRIME);
  }
  return hash >>> 0;
}
