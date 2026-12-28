// The checks that the guards of what is stored are made of. No validator goes into the bundle, so
// the shape of a schema is checked by hand (read.ts, record.ts).

export type Check = (value: unknown) => boolean;

export const isObject = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export const whole =
  (least: number, most: number): Check =>
  (value) =>
    typeof value === 'number' && Number.isInteger(value) && value >= least && value <= most;

export const text: Check = (value) => typeof value === 'string' && value !== '';

export const listOf =
  (item: Check): Check =>
  (value) =>
    Array.isArray(value) && value.every(item);

/** An object with these keys and no other, each as its check wants it. */
export const shaped =
  (checks: Readonly<Record<string, Check>>): Check =>
  (value) =>
    isObject(value) &&
    Object.keys(value).length === Object.keys(checks).length &&
    Object.entries(checks).every(([key, check]) => Object.hasOwn(value, key) && check(value[key]));

export const UINT32 = whole(0, 0xffff_ffff);

const TIME = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$/;

/** An ISO 8601 time in UTC. */
export const time: Check = (value) => typeof value === 'string' && TIME.test(value);

/** The value of a text, or `null` where there is none or it is no JSON. */
export function parsed(json: string | null): unknown {
  try {
    return JSON.parse(json ?? '');
  } catch {
    return null;
  }
}
