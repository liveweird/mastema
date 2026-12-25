import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { type BudgetLight, createShadowBudget, FADE_TICKS } from '../src/render/shadow-budget';

const HERE = { x: 0, y: 0, z: 0 };
/** The id of the player's character. */
const ME = 0;

interface Lamp {
  lit: boolean;
  carriedBy: number | null;
  position: { x: number; y: number; z: number };
  source: { castsShadows: boolean };
}

/** A lit light this far along x. */
const lamp = (x: number, more: Partial<Lamp> = {}): Lamp => ({
  lit: true,
  carriedBy: null,
  position: { x, y: 0, z: 0 },
  source: { castsShadows: true },
  ...more,
});

function budgetOf(lights: readonly BudgetLight[], most = 8, swapMargin = 1.5) {
  const budget = createShadowBudget({ lights: most, swapMargin });
  const run = (ticks = 1): void => {
    for (let i = 0; i < ticks; i++) budget.step(lights, HERE, ME);
  };
  const strengths = (): number[] => lights.map((_, index) => budget.strengthOf(index));
  run();
  return { budget, run, strengths };
}

const row = (count: number): Lamp[] => Array.from({ length: count }, (_, i) => lamp(i + 1));

describe('the budget of shadows', () => {
  it('leaves every shadow whole while there are no more lights than it allows', () => {
    const lights = row(8);
    const { run, strengths } = budgetOf(lights);
    for (let tick = 0; tick < 60; tick++) {
      // Whatever moves.
      for (const [i, light] of lights.entries()) light.position.x = Math.abs(((tick * i) % 17) - 8);
      run();
      expect(strengths()).toEqual(Array(8).fill(1));
    }
  });

  it('lets the 8 nearest cast, whole from the first tick', () => {
    const lights = row(11).reverse();
    expect(budgetOf(lights).strengths()).toEqual([0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1]);
  });

  it('lets the torch of the player cast always, wherever it is counted to be', () => {
    const mine = lamp(50, { carriedBy: ME });
    const lights = [...row(9), mine];
    const { run, strengths } = budgetOf(lights);
    expect(strengths().at(-1)).toBe(1);
    run(60);
    expect(strengths().at(-1)).toBe(1);
  });

  describe('keeps a place for the torch that began in the hand of the player', () => {
    /** His torch, far off, after nine lights nearer than it. */
    const held = () => {
      const mine = lamp(50, { carriedBy: ME });
      const lights = [...row(9), mine];
      return { mine, lights, ...budgetOf(lights) };
    };

    it('when it lies where he let it fall', () => {
      const { mine, run, strengths } = held();
      mine.carriedBy = null;
      run(60);
      expect(strengths().at(-1)).toBe(1);
      expect(strengths().filter((strength) => strength > 0)).toHaveLength(8);
    });

    it('when another has picked it up', () => {
      const { mine, run, strengths } = held();
      mine.carriedBy = ME + 1;
      run(60);
      expect(strengths().at(-1)).toBe(1);
    });

    it('for as long as it burns, and again when it is lit anew', () => {
      const { mine, run, strengths } = held();
      mine.carriedBy = null;
      mine.lit = false;
      run();
      // Its place is free on that very tick, and the next one begins to come.
      expect(strengths().at(-1)).toBe(0);
      expect(strengths().filter((strength) => strength > 0)).toHaveLength(8);
      run(60);

      mine.lit = true;
      run();

      expect(strengths().at(-1)).toBe(1);
      expect(strengths().filter((strength) => strength > 0)).toHaveLength(8);
    });

    it('but not for one that began elsewhere and only lies there', () => {
      const lights = [...row(8), lamp(50)];
      expect(budgetOf(lights).strengths().at(-1)).toBe(0);
    });

    it('and takes the torch of the next fight anew', () => {
      const { mine, lights, budget, strengths } = held();
      // In the next fight it starts on the floor, and the first lamp is in his hand.
      mine.carriedBy = null;
      const first = lights[8];
      if (first) first.carriedBy = ME;
      budget.restart();
      budget.step(lights, HERE, ME);

      expect(strengths().at(-1)).toBe(0);
      expect(strengths()[8]).toBe(1);
    });
  });

  it('frees the place of a light that goes out on that tick', () => {
    const lights = row(9);
    const { run, strengths } = budgetOf(lights);
    expect(strengths()[8]).toBe(0);

    const [first] = lights;
    if (first) first.lit = false;
    run();

    expect(strengths()[0]).toBe(0);
    expect(strengths()[8]).toBeGreaterThan(0);
  });

  it('ranks a torch that another carries as any other', () => {
    const lights = [...row(8), lamp(50, { carriedBy: ME + 1 })];
    expect(budgetOf(lights).strengths().at(-1)).toBe(0);
  });

  it('gives no shadow to a light that is out or that casts none', () => {
    const lights = [
      lamp(1, { lit: false }),
      lamp(2, { source: { castsShadows: false } }),
      lamp(3),
      lamp(4),
    ];
    expect(budgetOf(lights, 1).strengths()).toEqual([0, 0, 1, 0]);
  });

  it('changes nothing for a light 1 m nearer, and swaps for one 2 m nearer', () => {
    const far = lamp(10);
    const comer = lamp(12);
    const { run, strengths } = budgetOf([lamp(1), far, comer], 2);
    comer.position.x = 9;
    run(60);
    expect(strengths()).toEqual([1, 1, 0]);
    comer.position.x = 8;
    run(2 * FADE_TICKS);
    expect(strengths()).toEqual([1, 0, 1]);
  });

  it('takes one shadow away before it gives the other, a step on every tick', () => {
    const comer = lamp(20);
    const { run, strengths } = budgetOf([lamp(10), comer], 1);
    comer.position.x = 1;
    const seen: number[][] = [];
    for (let tick = 0; tick < 2 * FADE_TICKS; tick++) {
      run();
      seen.push(strengths());
    }
    const steps = Array.from({ length: FADE_TICKS }, (_, i) => (i + 1) / FADE_TICKS);
    expect(seen.map(([first = NaN]) => first).slice(0, FADE_TICKS)).toEqual(
      steps.map((share) => 1 - share).map((value) => expect.closeTo(value, 9) as number),
    );
    // The second begins on the tick on which the first is gone.
    expect(seen[FADE_TICKS - 2]?.[1]).toBe(0);
    expect(seen[FADE_TICKS - 1]).toEqual([0, 1 / FADE_TICKS]);
    expect(seen.at(-1)?.[1]).toBe(1);
  });

  it('gives a light that is lit now its whole shadow at once, if there is room', () => {
    const late = lamp(3, { lit: false });
    const { run, strengths } = budgetOf([lamp(1), late], 2);
    late.lit = true;
    run();
    expect(strengths()).toEqual([1, 1]);
  });

  it('gives it at once even when another has to go for it', () => {
    const late = lamp(3, { lit: false });
    const { run, strengths } = budgetOf([lamp(1), lamp(9), late], 2);
    late.lit = true;
    run();
    expect(strengths()).toEqual([1, 0, 1]);
  });

  it.each([
    ['goes away', { position: { x: 20, y: 0, z: 0 } }],
    ['goes out', { lit: false }],
  ])('turns back halfway without a jump when the light that came %s', (_, change) => {
    const comer = lamp(20);
    const { run, strengths } = budgetOf([lamp(5), comer], 1);
    let before = strengths();
    const watch = (ticks: number): void => {
      for (let tick = 0; tick < ticks; tick++) {
        run();
        const now = strengths();
        for (const [i, strength] of now.entries()) {
          expect(Math.abs(strength - (before[i] ?? NaN))).toBeLessThanOrEqual(
            1 / FADE_TICKS + 1e-9,
          );
        }
        before = now;
      }
    };
    comer.position.x = 1;
    watch(FADE_TICKS / 2);
    expect(before).toEqual([0.5, 0]);
    Object.assign(comer, change);
    watch(1);
    expect(before[0]).toBeCloseTo(0.5 + 1 / FADE_TICKS, 9);
    watch(FADE_TICKS / 2 - 1);
    expect(before).toEqual([1, 0]);
  });

  it('begins again after a restart', () => {
    const lights = [lamp(1), lamp(9)];
    const { budget, run, strengths } = budgetOf(lights, 1);
    const [first, second] = lights;
    if (!first || !second) throw new Error('There are two');
    first.position.x = 9;
    second.position.x = 1;
    budget.restart();
    run();
    expect(strengths()).toEqual([0, 1]);
  });

  it('never has more than it allows cast at once, a fade included, and ends with the nearest', async () => {
    const lamps = fc.array(fc.record({ x: fc.integer({ min: -20, max: 20 }), lit: fc.boolean() }), {
      minLength: 12,
      maxLength: 12,
    });
    await fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 8 }),
        fc.array(lamps, { minLength: 1, maxLength: 8 }),
        (most, moves) => {
          const lights = row(12);
          const { run, strengths } = budgetOf(lights, most);
          for (const move of moves) {
            for (const [i, { x, lit }] of move.entries())
              Object.assign(lights[i] ?? {}, lamp(x, { lit }));
            for (let tick = 0; tick < 7; tick++) {
              run();
              const casting = strengths().filter((strength) => strength > 0).length;
              if (casting > most) expect(casting).toBeLessThanOrEqual(most);
            }
          }
          // At rest nobody without a shadow is nearer by more than the margin.
          run(3 * FADE_TICKS);
          const now = strengths();
          const away = (cast: boolean): number[] =>
            lights
              .filter(({ lit }, i) => lit && now[i] === (cast ? 1 : 0))
              .map(({ position }) => Math.abs(position.x));
          expect(away(true)).toHaveLength(Math.min(most, lights.filter(({ lit }) => lit).length));
          if (most > 0)
            expect(Math.max(0, ...away(true))).toBeLessThanOrEqual(
              Math.min(99, ...away(false)) + 1.5,
            );
        },
      ),
    );
  });
});
