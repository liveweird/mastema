// The checks that the guards of what is stored are made of. No validator goes into the bundle, so
// the shape of a schema is checked by hand (read.ts, record.ts).

import { isKeptLevel } from '../level';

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

/**
 * An object with all the keys of `checks`, any of those of `may`, and no other, each as its check
 * wants it.
 */
export const shaped =
  (checks: Readonly<Record<string, Check>>, may: Readonly<Record<string, Check>> = {}): Check =>
  (value) =>
    isObject(value) &&
    Object.keys(checks).every((key) => Object.hasOwn(value, key)) &&
    Object.entries(value).every(([key, one]) => {
      const of = Object.hasOwn(checks, key) ? checks : may;
      return Object.hasOwn(of, key) && of[key]?.(one) === true;
    });

export const UINT32 = whole(0, 0xffff_ffff);

/** What a run may say of its level: nothing where it is Normal. */
export const LEVEL_OF_A_RUN: Readonly<Record<'level', Check>> = { level: isKeptLevel };

/** What a run may say its treasure was worth: nothing where it is from before treasure had one. */
export const WORTH_OF_A_RUN: Readonly<Record<'worth', Check>> = { worth: whole(0, 1_000_000) };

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
