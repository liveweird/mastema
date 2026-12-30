// How far a loading page says it is (`src/page/loading.ts`).
import { describe, expect, it } from 'vitest';

import { createLoading, litOf, STEPS, type Step } from '../src/page/loading';

const ORDER = Object.keys(STEPS) as Step[];

/** A loading, and what it has shown. */
function loading(ticks?: number) {
  const shares: number[] = [];
  const lines: string[] = [];
  const made = createLoading((line, share) => {
    lines.push(line);
    shares.push(share);
  }, ticks);
  return { ...made, shares, lines };
}

const rises = (shares: readonly number[]): boolean =>
  shares.every((share, index) => share >= (shares[index - 1] ?? 0) && share <= 1);

describe('the bar of a loading', () => {
  it('goes through the steps in their order, each with its line, and ends at 1', () => {
    const { at, done, shares, lines } = loading();

    for (const step of ORDER) at(step);
    done();

    expect(shares[0]).toBe(0);
    expect(rises(shares)).toBe(true);
    expect(shares.at(-1)).toBe(1);
    expect(new Set(lines).size).toBe(ORDER.length);
    expect(shares.at(-2)).toBeLessThan(1);
  });

  it('goes on within a step, never as far as the next one before it begins', () => {
    const { at, shares } = loading();

    at('shaders');
    at('shaders', 0.5);
    at('shaders', 1);
    at('frames');

    const [begun = 0, half = 0, full = 0, next = 0] = shares;
    expect(half).toBeCloseTo((begun + full) / 2);
    expect(half).toBeGreaterThan(begun);
    expect(next).toBeCloseTo(full);
  });

  it('never runs backwards, whatever it is told', () => {
    const { at, shares } = loading();

    at('shaders', 0.8);
    at('room');
    at('shaders', 0.2);
    at('frames', 7);
    at('device', -1);

    expect(rises(shares)).toBe(true);
  });

  it('leaves a part of the bar to a saved run that is run again, as long as its run', () => {
    const last = (ticks: number): number => {
      const { at, shares } = loading(ticks);
      at('frames', 1);
      return shares.at(-1) ?? 0;
    };

    expect(last(0)).toBeCloseTo(1);
    expect(last(3600)).toBeLessThan(last(0));
    expect(last(36_000)).toBeLessThan(last(3600));
  });

  it('says with the catch-up how far it is, from where the steps have left it', () => {
    const { at, catchUp, done, shares, lines } = loading(36_000);
    at('frames', 1);
    const from = shares.at(-1) ?? 0;

    catchUp(0, 'Taking up your run, 0 %');
    catchUp(0.5, 'Taking up your run, 50 %');
    catchUp(1, 'Taking up your run, 100 %');
    done();

    expect(shares.slice(1, 4)).toEqual([from, expect.closeTo((from + 1) / 2), 1]);
    expect(lines.slice(1, 4)).toEqual([
      'Taking up your run, 0 %',
      'Taking up your run, 50 %',
      'Taking up your run, 100 %',
    ]);
    expect(rises(shares)).toBe(true);
  });
});

describe('the panes of the bar', () => {
  it('are lit whole or not at all, thirty of them', () => {
    expect(litOf(0)).toBe(0);
    expect(litOf(1 / 31)).toBe(0);
    expect(litOf(0.5)).toBe(0.5);
    expect(litOf(0.533)).toBe(0.5);
    expect(litOf(29.9 / 30)).toBe(29 / 30);
    expect(litOf(1)).toBe(1);
  });

  it('light the one that a share just reaches, however it was reckoned', () => {
    // 0.1 + 0.2 and the like fall a hair short of a whole pane, or past it.
    for (let pane = 0; pane <= 30; pane++) {
      expect(litOf((pane / 300) * 10)).toBe(pane / 30);
    }
  });
});
