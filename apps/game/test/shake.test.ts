import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { entry, FEEL } from '../src/content';
import { createShake } from '../src/feel/shake';

const NUMBERS = entry(FEEL, 'standard').shake;
const FADE_TICKS = NUMBERS.fade * 60;

const length = ({ x, z }: { x: number; z: number }): number => Math.sqrt(x * x + z * z);
const at = (shake: ReturnType<typeof createShake>, time: number) =>
  shake.offset(time, { x: 9, z: 9 });

describe('the shake', () => {
  it('is nothing without trauma, never beyond its limit, and the same for the same tick', async () => {
    const trauma = fc.integer({ min: 0, max: 100 });
    const tick = fc.integer({ min: 0, max: 100_000 });
    const after = fc.integer({ min: 0, max: 6000 });
    await fc.assert(
      fc.property(trauma, trauma, tick, after, (first, second, start, hundredths) => {
        const time = start + hundredths / 100;
        const make = () => {
          const shake = createShake(NUMBERS);
          shake.add(first / 100, start);
          shake.add(second / 100, start);
          return shake;
        };
        const offset = at(make(), time);

        expect(length(offset)).toBeLessThanOrEqual(NUMBERS.maxOffset + 1e-9);
        expect(at(make(), time)).toEqual(offset);
        if (first === 0 && second === 0) expect(offset).toEqual({ x: 0, z: 0 });
      }),
    );
    expect(at(createShake(NUMBERS), 123)).toEqual({ x: 0, z: 0 });
  });

  it('takes a changed number at once', () => {
    const numbers = { ...NUMBERS };
    const shake = createShake(numbers);
    shake.add(1, 0);

    numbers.maxOffset = 2;
    const far = length(at(shake, 0));
    numbers.fade = 0.05;

    expect(far).toBeCloseTo(2, 9);
    expect(at(shake, 10)).toEqual({ x: 0, z: 0 });
  });

  it('moves by the share that the player has chosen, asked at each use', () => {
    let share = 0.5;
    const shake = createShake(NUMBERS, () => share);
    shake.add(1, 0);

    expect(length(at(shake, 0))).toBeCloseTo(NUMBERS.maxOffset / 2, 9);
    share = 1;
    expect(length(at(shake, 0))).toBeCloseTo(NUMBERS.maxOffset, 9);
    share = 0;
    expect(length(at(shake, 0))).toBe(0);
    // The trauma is the same: only how far it moves the camera is chosen.
    expect(shake.trauma(0)).toBe(1);
  });

  it('moves by trauma squared', () => {
    const shake = createShake(NUMBERS);
    shake.add(0.5, 600);

    expect(length(at(shake, 600))).toBeCloseTo(NUMBERS.maxOffset / 4, 9);
  });

  it('adds up, to no more than 1', () => {
    const shake = createShake(NUMBERS);
    shake.add(0.5, 60);
    shake.add(0.2, 60);
    expect(shake.trauma(60)).toBeCloseTo(0.7, 9);

    shake.add(1, 60);
    expect(shake.trauma(60)).toBe(1);
    expect(length(at(shake, 60))).toBeCloseTo(NUMBERS.maxOffset, 9);
  });

  it('fades from full to nothing in the time content gives', () => {
    const shake = createShake(NUMBERS);
    shake.add(1, 100);

    expect(shake.trauma(100 + FADE_TICKS / 2)).toBeCloseTo(0.5, 9);
    expect(shake.trauma(100 + FADE_TICKS)).toBe(0);
    expect(at(shake, 100 + FADE_TICKS)).toEqual({ x: 0, z: 0 });
  });

  it('adds to what is left of an earlier one', () => {
    const shake = createShake(NUMBERS);
    shake.add(1, 0);
    shake.add(0.25, FADE_TICKS / 2);

    expect(shake.trauma(FADE_TICKS / 2)).toBeCloseTo(0.75, 9);
  });

  it('changes its direction from tick to tick', () => {
    const shake = createShake(NUMBERS);
    shake.add(1, 0);
    const offsets = [0, 2, 4, 6].map((tick) => at(shake, tick));

    for (const [i, offset] of offsets.slice(1).entries()) {
      expect(offset).not.toEqual(offsets[i]);
    }
  });

  it('is gone once cleared', () => {
    const shake = createShake(NUMBERS);
    shake.add(1, 0);
    shake.clear();

    expect(at(shake, 0)).toEqual({ x: 0, z: 0 });
  });
});
