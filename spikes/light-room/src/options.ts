/** Test variants, chosen in the URL, e.g. `?flames=8&fog=0&seconds=10`. */
export interface Options {
  readonly flames: number;
  readonly glows: number;
  /** Splits the shadow atlas into n x n lights; 0 lets the engine choose from the light count. */
  readonly shadowSplit: number;
  readonly fog: boolean;
  readonly ssao: boolean;
  readonly width: number;
  readonly height: number;
  readonly seconds: number;
}

export function readOptions(query: string): Options {
  const params = new URLSearchParams(query);
  const number = (key: string, fallback: number): number => {
    const value = Number(params.get(key) ?? fallback);
    return Number.isFinite(value) ? value : fallback;
  };
  return {
    flames: number('flames', 8),
    glows: number('glows', 18),
    shadowSplit: number('split', 0),
    fog: number('fog', 1) !== 0,
    ssao: number('ssao', 1) !== 0,
    width: number('width', 2560),
    height: number('height', 1440),
    seconds: number('seconds', 10),
  };
}
