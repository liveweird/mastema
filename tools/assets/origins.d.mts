export interface Origin {
  readonly home: string;
  readonly author: string;
  readonly version: string;
  readonly licence: string;
}
export interface SourceSet extends Origin {
  readonly name: string;
  readonly files: Readonly<
    Record<string, { readonly url: string; readonly sha256: string; readonly bytes: number }>
  >;
}
export const SCULPTS: Readonly<
  Record<string, { readonly home: string; readonly art: string; readonly ours?: string }>
>;
export function sourceOf(path: string, sets: readonly SourceSet[]): Origin;
