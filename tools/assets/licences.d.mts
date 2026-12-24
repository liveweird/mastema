import type { Origin, SourceSet } from './origins.mjs';

export function licences(
  files: readonly { readonly path: string; readonly bytes: Uint8Array; readonly source: Origin }[],
  sets: readonly SourceSet[],
): string;
