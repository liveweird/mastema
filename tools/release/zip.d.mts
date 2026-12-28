export interface ZipEntry {
  readonly name: string;
  readonly data: Buffer;
}

export function zipOf(entries: readonly ZipEntry[], date: Date): Buffer;
export function unzip(zip: Buffer): ZipEntry[];
