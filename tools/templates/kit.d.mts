import type { Template } from '@mastema/contracts';

/** The template of a description of rooms.mjs, of which anything may be wrong. */
export function templateOf(
  description: Readonly<Record<string, unknown>>,
  kind: { readonly cell: number; readonly storey: number },
  pieces: Readonly<Record<string, unknown>>,
): Template;
