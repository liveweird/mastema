// The sparks of a flint as they are drawn: a burst at the light for each strike, by the ticks.
import { secondsToTicks, type Sim, type SimEvent } from '@mastema/sim';
import { describe, expect, it } from 'vitest';

import { entry, FEEL } from '../src/content';
import type { DuelListener } from '../src/duel';
import { createFlintSparks } from '../src/scene/flint-sparks';

const NUMBERS = entry(FEEL, 'standard').flint;
const LIFE = secondsToTicks(NUMBERS.life);
const AT = { x: 2, y: 1.7, z: -1 };
const STRUCK = 31;

function drawn() {
  let listener: DuelListener = {};
  const sparks = createFlintSparks(
    {
      listen: (to) => {
        listener = to;
      },
    },
    NUMBERS,
  );
  const tell = (tick: number, ...events: SimEvent[]): void => {
    listener.ticked?.({ tick, events } as unknown as Sim, []);
  };
  /** The heights of the specks that are added for the light in this place. */
  const at = (tick: number, light = 2): number[] => {
    const heights: number[] = [];
    const view = {
      begin: () => undefined,
      end: () => undefined,
      add: (_x: number, y: number) => heights.push(y),
    };
    sparks.add(view, light, AT, tick, 1);
    return heights;
  };
  const strike = (): void => {
    tell(STRUCK, { kind: 'sparked', character: 0, light: 2, at: { x: 0, y: 0, z: 0 } });
  };
  return { sparks, at, strike, listener: () => listener };
}

describe('the sparks of a flint', () => {
  it('fly at the light that was struck, and no other, until their time is over', () => {
    const { at, strike, sparks } = drawn();
    expect(at(STRUCK)).toEqual([]);

    strike();

    const heights = at(STRUCK + 2);
    expect(heights.length).toBe(sparks.specks);
    expect(Math.max(...heights)).toBeLessThanOrEqual(AT.y + NUMBERS.reach);
    expect(at(STRUCK + 2, 1)).toEqual([]);
    expect(at(STRUCK + LIFE)).toEqual([]);
  });

  it.each(['restarted', 'takenUp'] as const)('are gone once the run is %s', (what) => {
    const { at, strike, listener } = drawn();
    strike();

    listener()[what]?.({} as Sim);

    expect(at(STRUCK + 2)).toEqual([]);
  });
});
