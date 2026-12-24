export interface Source {
  readonly url: string;
  readonly sha256: string;
  readonly bytes: number;
}
export function sha256(bytes: Uint8Array): string;
export function verify(bytes: Uint8Array, source: Source): void;
export function download(
  source: Source,
  options?: { readonly get?: typeof fetch; readonly timeout?: number },
): Promise<Buffer>;
export function fetchSource(
  source: Source,
  cache: string,
  get?: (source: Source) => Promise<Buffer>,
): Promise<Buffer>;
